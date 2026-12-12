-- Apply after profile_devices.sql. Provision the login separately with a bound hash.
begin;
create or replace function bank_profiles.device_profile(
  p_action text, p_token text default null, p_username text default null,
  p_password text default null, p_name text default null,
  p_email text default null, p_avatar text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb; account bank_profiles.accounts%rowtype;
begin
  if p_action = 'sign_in' then
    if coalesce(lower(trim(p_username)), '') not in ('dawit', 'enku', 'yiss') then
      return jsonb_build_object('error','incorrect');
    end if;
    result := bank_profiles.sign_in(p_username,p_password);
    if result ? 'error' then return result; end if;
    p_token := result->>'token';
    update bank_profiles.sessions set expires_at = 'infinity'
      where token_hash = encode(extensions.digest(p_token,'sha256'),'hex');
    result := result || bank_profiles.session(p_token);
  elsif p_action in ('session','update') then
    -- Lock this session so a simultaneous sign-out cannot race an edit.
    perform 1 from bank_profiles.sessions
      where p_token ~ '^[a-f0-9]{64}$'
        and token_hash = encode(extensions.digest(p_token,'sha256'),'hex')
        and expires_at > now() for update;
    if not found then return null; end if;
    result := bank_profiles.session(p_token);
    if result is null then return null; end if;
  else return null;
  end if;
  select * into account from bank_profiles.accounts
    where username = result->'profile'->>'username' and username in ('dawit', 'enku', 'yiss') and enabled for update;
  if not found then return null; end if;
  if p_action = 'update' then
    if p_name is null or length(trim(p_name)) not between 1 and 60
      or p_email is null or length(p_email) > 254
      or (p_email <> '' and p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
      or p_avatar is null or length(p_avatar) > 150000
      or (p_avatar <> account.avatar and p_avatar !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then
      return jsonb_build_object('error','invalid');
    end if;
    update bank_profiles.accounts set display_name = trim(p_name), email = trim(p_email), avatar = p_avatar
      where username = account.username returning * into account;
  end if;
  return result || jsonb_build_object(
    'persistent', coalesce((result->>'persistent')::boolean, result->>'expires_at' = 'infinity'),
    'expires_at', case when coalesce((result->>'persistent')::boolean, result->>'expires_at' = 'infinity')
      then null else result->>'expires_at' end,
    'profile', jsonb_build_object('username',account.username,'person_id',account.username,
      'name',account.display_name,'email',account.email,'avatar',account.avatar,
      'apollo_access',account.apollo_access,'interest_access',account.interest_access));
end $$;


create table if not exists bank_profiles.yiss_latest (
  bank text primary key check (bank in ('cbe','bank_of_abyssinia')),
  amount_minor bigint not null check (amount_minor between 0 and 99999999999),
  observed_at timestamptz not null
);
create table if not exists bank_profiles.yiss_events (
  id bigint generated always as identity primary key,
  bank text not null references bank_profiles.yiss_latest(bank),
  message_hash text unique not null check (message_hash ~ '^[a-f0-9]{64}$'),
  sms_received_at timestamptz not null,
  transaction_type text not null check (transaction_type in ('deposit','withdrawal','balance')),
  amount_minor bigint check (amount_minor between 0 and 99999999999),
  balance_minor bigint not null check (balance_minor between 0 and 99999999999),
  check ((transaction_type = 'balance') = (amount_minor is null))
);
create table if not exists bank_profiles.removed_sms (
  owner_name text not null,
  message_hash text not null,
  primary key(owner_name,message_hash)
);
alter table bank_profiles.yiss_latest enable row level security;
alter table bank_profiles.yiss_events enable row level security;
alter table bank_profiles.removed_sms enable row level security;
revoke all on bank_profiles.yiss_latest, bank_profiles.yiss_events, bank_profiles.removed_sms from public, anon, authenticated;

create or replace function bank_profiles.yiss_sync(p_token text,p_items jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare item record;
begin
  if (bank_profiles.session(p_token)->'profile'->>'username') is distinct from 'yiss'
    or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then return false; end if;
  for item in select * from jsonb_to_recordset(p_items) as x(
    bank text, message_hash text, observed_at timestamptz, kind text, amount_minor bigint, balance_minor bigint)
    order by observed_at
  loop
    if item.observed_at > now() + interval '10 minutes' or item.observed_at < '2000-01-01' then
      raise exception 'Invalid SMS time';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(item.message_hash,0));
    if exists (select from bank_profiles.removed_sms where owner_name='yiss' and message_hash=item.message_hash)
      or exists (select from bank_profiles.yiss_events where message_hash=item.message_hash) then continue; end if;
    insert into bank_profiles.yiss_latest as last(bank,amount_minor,observed_at)
      values(item.bank,item.balance_minor,item.observed_at)
      on conflict(bank) do update set amount_minor=excluded.amount_minor,observed_at=excluded.observed_at
      where excluded.observed_at > last.observed_at;
    insert into bank_profiles.yiss_events(bank,message_hash,sms_received_at,transaction_type,amount_minor,balance_minor)
      values(item.bank,item.message_hash,item.observed_at,item.kind,item.amount_minor,item.balance_minor);
  end loop;
  return true;
end $$;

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
    return jsonb_build_object('state',(select to_jsonb(s)-'last_sender'-'last_message_hash'
      from public.boa_sms_account_state s where id=1),
      'events',coalesce((select jsonb_agg(jsonb_build_object('id',id::text,'sms_received_at',sms_received_at,
      'transaction_type',transaction_type,'amount',amount,'balance_after',balance_after)
      order by sms_received_at desc,id desc) from public.boa_sms_events),'[]'),
      'latest',(select to_jsonb(e) from public.boa_sms_events e where amount>0
        order by sms_received_at desc,id desc limit 1));
  end if;
  return null;
end $$;

-- Serialise resends with deletion. Only a one-way identity remains after removal.
create or replace function bank_profiles.skip_removed_sms()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.message_hash,0));
  if exists (select from bank_profiles.removed_sms where owner_name='dawit'
    and message_hash=encode(extensions.digest(new.message_hash,'sha256'),'hex')) then return null; end if;
  return new;
end $$;
revoke all on function bank_profiles.skip_removed_sms() from public, anon, authenticated;
create or replace trigger skip_removed_sms before insert on public.boa_sms_events
  for each row execute function bank_profiles.skip_removed_sms();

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
  else return null;
  end if;
  get diagnostics removed = row_count;
  return removed;
end $$;

create or replace function public.app_yiss_sync(p_token text,p_items jsonb)
returns boolean language sql security invoker set search_path='' as $$select bank_profiles.yiss_sync(p_token,p_items)$$;
create or replace function public.app_bank_history(p_token text,p_owner text)
returns jsonb language sql security invoker set search_path='' as $$select bank_profiles.bank_history(p_token,p_owner)$$;
create or replace function public.app_remove_history(p_token text,p_owner text,p_bank text,p_ids bigint[])
returns integer language sql security invoker set search_path='' as $$select bank_profiles.remove_history(p_token,p_owner,p_bank,p_ids)$$;
revoke all on function bank_profiles.yiss_sync(text,jsonb),bank_profiles.bank_history(text,text),
  bank_profiles.remove_history(text,text,text,bigint[]),public.app_yiss_sync(text,jsonb),
  public.app_bank_history(text,text),public.app_remove_history(text,text,text,bigint[]) from public;
grant execute on function bank_profiles.yiss_sync(text,jsonb),bank_profiles.bank_history(text,text),
  bank_profiles.remove_history(text,text,text,bigint[]),public.app_yiss_sync(text,jsonb),
  public.app_bank_history(text,text),public.app_remove_history(text,text,text,bigint[]) to anon,authenticated;
notify pgrst,'reload schema';
commit;
