-- Dawit's Dashen inbox has a write-only device credential and a separate balance snapshot.
begin;
create table if not exists bank_profiles.dashen_writer (
  id boolean primary key default true check (id),
  key_digest bytea not null
);
create table if not exists bank_profiles.dashen_latest (
  id boolean primary key default true check (id),
  updated_at timestamptz not null,
  balance_minor bigint not null
);
create table if not exists bank_profiles.dashen_events (
  id bigint generated always as identity primary key,
  message_hash text not null unique,
  sms_received_at timestamptz not null,
  transaction_type text not null check (transaction_type in ('deposit','withdrawal')),
  amount_minor bigint not null check (amount_minor > 0),
  balance_minor bigint not null
);
alter table bank_profiles.dashen_writer enable row level security;
alter table bank_profiles.dashen_latest enable row level security;
alter table bank_profiles.dashen_events enable row level security;
revoke all on bank_profiles.dashen_writer,bank_profiles.dashen_latest,bank_profiles.dashen_events
  from public,anon,authenticated;

create or replace function bank_profiles.dashen_delivery(p_key text,p_item jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  fingerprint text := p_item->>'message_hash';
  observed timestamptz;
  resulting bigint;
begin
  if not exists (select from bank_profiles.dashen_writer where key_digest=extensions.digest(p_key,'sha256'))
    then return false; end if;
  observed := (p_item->>'observed_at')::timestamptz;
  resulting := (p_item->>'balance_minor')::bigint;
  if fingerprint is null or fingerprint !~ '^[0-9a-f]{64}$' or observed is null
    or observed > now()+interval '5 minutes' or observed < '2000-01-01' then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(fingerprint,0));
  if exists (select from bank_profiles.removed_sms where owner_name='dashen' and message_hash=fingerprint)
    then return true; end if;
  insert into bank_profiles.dashen_events(message_hash,sms_received_at,transaction_type,amount_minor,balance_minor)
    values(fingerprint,observed,p_item->>'kind',(p_item->>'amount_minor')::bigint,resulting)
    on conflict(message_hash) do nothing;
  if found then
    insert into bank_profiles.dashen_latest(updated_at,balance_minor) values(observed,resulting)
      on conflict(id) do update set updated_at=excluded.updated_at,balance_minor=excluded.balance_minor
      where excluded.updated_at >= bank_profiles.dashen_latest.updated_at;
  end if;
  return true;
end $$;
create or replace function public.app_dashen_delivery(p_key text,p_item jsonb)
returns boolean language sql security invoker set search_path='' as $$select bank_profiles.dashen_delivery(p_key,p_item)$$;
revoke all on function public.app_dashen_delivery(text,jsonb),bank_profiles.dashen_delivery(text,jsonb) from public;
grant execute on function public.app_dashen_delivery(text,jsonb),bank_profiles.dashen_delivery(text,jsonb) to anon,authenticated;

create or replace function bank_profiles.bank_history(p_token text,p_owner text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare viewer text := bank_profiles.session(p_token)->'profile'->>'username';
begin
  if p_owner='yiss' and viewer in ('yiss','dawit') then
    return jsonb_build_object('balances',coalesce((select jsonb_agg(to_jsonb(b)||'{"currency":"ETB"}'::jsonb)
      from bank_profiles.yiss_latest b),'[]'), 'events',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id::text,'bank',bank,'sms_received_at',sms_received_at,'transaction_type',transaction_type,
      'amount',amount_minor/100.0,'balance_after',balance_minor/100.0) order by sms_received_at desc,id desc)
      from bank_profiles.yiss_events),'[]'));
  elsif p_owner='dawit' and viewer='dawit' then
    return jsonb_build_object('dashen',jsonb_build_object(
        'current_balance',(select balance_minor/100.0 from bank_profiles.dashen_latest),
        'updated_at',(select updated_at from bank_profiles.dashen_latest),
        'events',coalesce((select jsonb_agg(jsonb_build_object('id',id::text,'bank','dashen',
          'sms_received_at',sms_received_at,'transaction_type',transaction_type,
          'amount',amount_minor/100.0,'balance_after',balance_minor/100.0)
          order by sms_received_at desc,id desc) from bank_profiles.dashen_events),'[]')),
      'state',(select to_jsonb(s)-'last_sender'-'last_message_hash'
      from public.boa_sms_account_state s where id=1),
      'events',coalesce((select jsonb_agg(jsonb_build_object('id',id::text,'sms_received_at',sms_received_at,
      'transaction_type',transaction_type,'amount',amount,'balance_after',balance_after)
      order by sms_received_at desc,id desc) from public.boa_sms_events),'[]'),
      'latest',(select to_jsonb(e) from public.boa_sms_events e where amount>0
        order by sms_received_at desc,id desc limit 1));
  end if;
  return null;
end $$;

create or replace function bank_profiles.remove_history(p_token text,p_owner text,p_bank text,p_ids bigint[])
returns integer language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
  if p_owner is null or (bank_profiles.session(p_token)->'profile'->>'username') is distinct from p_owner then return null; end if;
  if p_owner='yiss' then
    perform pg_advisory_xact_lock(hashtextextended(message_hash,0)) from bank_profiles.yiss_events
      where bank=p_bank and id=any(p_ids) order by sms_received_at,id;
    with gone as (delete from bank_profiles.yiss_events where bank=p_bank and id=any(p_ids) returning message_hash)
    insert into bank_profiles.removed_sms select 'yiss',message_hash from gone;
  elsif p_owner='dawit' and p_bank='apollo' then
    perform pg_advisory_xact_lock(hashtextextended(message_hash,0)) from public.boa_sms_events
      where id=any(p_ids) order by id;
    with gone as (delete from public.boa_sms_events where id=any(p_ids) returning message_hash)
    insert into bank_profiles.removed_sms select 'dawit',encode(extensions.digest(message_hash,'sha256'),'hex') from gone;
  elsif p_owner='dawit' and p_bank='dashen' then
    perform pg_advisory_xact_lock(hashtextextended(message_hash,0)) from bank_profiles.dashen_events
      where id=any(p_ids) order by id;
    with gone as (delete from bank_profiles.dashen_events where id=any(p_ids) returning message_hash)
    insert into bank_profiles.removed_sms select 'dashen',message_hash from gone;
  else return null;
  end if;
  get diagnostics removed = row_count;
  return removed;
end $$;

notify pgrst,'reload schema';
commit;
