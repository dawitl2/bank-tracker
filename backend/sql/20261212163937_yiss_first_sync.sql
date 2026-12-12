-- Use the server-issued session time as the boundary for each opt-in.
begin;
create or replace function bank_profiles.yiss_start(p_token text)
returns bigint language sql stable security definer set search_path='' as $$
  select ceil(extract(epoch from s.created_at)*1000)::bigint
  from bank_profiles.sessions s join bank_profiles.accounts a using(username)
  where s.username='yiss' and a.enabled and s.expires_at>now() and p_token ~ '^[a-f0-9]{64}$'
    and s.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
$$;
create or replace function public.app_yiss_start(p_token text)
returns bigint language sql security invoker set search_path='' as $$select bank_profiles.yiss_start(p_token)$$;
revoke all on function bank_profiles.yiss_start(text),public.app_yiss_start(text) from public;
grant execute on function bank_profiles.yiss_start(text),public.app_yiss_start(text) to anon,authenticated;

create or replace function bank_profiles.yiss_sync(p_token text,p_items jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare item record; started bigint := bank_profiles.yiss_start(p_token);
begin
  if started is null
    or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then return false; end if;
  for item in select * from jsonb_to_recordset(p_items) as x(
    bank text, message_hash text, observed_at timestamptz, kind text, amount_minor bigint, balance_minor bigint)
    order by observed_at
  loop
    if item.observed_at > now() + interval '10 minutes' or item.observed_at < '2000-01-01' then
      raise exception 'Invalid SMS time';
    end if;
    -- An older reading may seed the card, never the history. Refuse old
    -- transaction payloads from a previous companion version.
    if extract(epoch from item.observed_at)*1000 < started then
      if item.kind='opening' and item.amount_minor is null and item.message_hash is null then
        insert into bank_profiles.yiss_latest(bank,amount_minor,observed_at)
          values(item.bank,item.balance_minor,item.observed_at)
          on conflict (bank) do nothing;
      end if;
      continue;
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


notify pgrst,'reload schema';
commit;
