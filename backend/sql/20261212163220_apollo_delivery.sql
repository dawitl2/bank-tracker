-- Provision bank_profiles.apollo_writer with the bcrypt hash of the existing device token.
begin;
create table if not exists bank_profiles.apollo_writer (
  id boolean primary key default true check(id),
  secret_hash text not null
);
alter table bank_profiles.apollo_writer enable row level security;
revoke all on bank_profiles.apollo_writer from public,anon,authenticated;

create or replace function bank_profiles.apollo_delivery(p_key text,incoming jsonb,p_event jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from bank_profiles.apollo_writer where
    octet_length(p_key) between 1 and 72 and extensions.crypt(p_key,secret_hash)=secret_hash)
    then return false; end if;
  if incoming is not null then
    if (incoming->>'id') is distinct from '1' then return false; end if;
    insert into public.boa_sms_account_state as current (
    id, current_balance, latest_withdrawal_amount, latest_deposit_amount,
    balance_updated_at, withdrawal_updated_at, deposit_updated_at,
    last_sms_at, last_sender, last_message_hash, updated_at
  ) select id, current_balance, latest_withdrawal_amount, latest_deposit_amount,
    balance_updated_at, withdrawal_updated_at, deposit_updated_at,
    last_sms_at, last_sender, last_message_hash, updated_at
  from jsonb_populate_record(null::public.boa_sms_account_state, incoming)
  on conflict (id) do update set
    current_balance = case when excluded.balance_updated_at >= coalesce(current.balance_updated_at, '-infinity'::timestamptz) then excluded.current_balance else current.current_balance end,
    balance_updated_at = greatest(current.balance_updated_at, excluded.balance_updated_at),
    latest_withdrawal_amount = case when excluded.withdrawal_updated_at >= coalesce(current.withdrawal_updated_at, '-infinity'::timestamptz) then excluded.latest_withdrawal_amount else current.latest_withdrawal_amount end,
    withdrawal_updated_at = greatest(current.withdrawal_updated_at, excluded.withdrawal_updated_at),
    latest_deposit_amount = case when excluded.deposit_updated_at >= coalesce(current.deposit_updated_at, '-infinity'::timestamptz) then excluded.latest_deposit_amount else current.latest_deposit_amount end,
    deposit_updated_at = greatest(current.deposit_updated_at, excluded.deposit_updated_at),
    last_sms_at = greatest(current.last_sms_at, excluded.last_sms_at),
    last_sender = case when excluded.last_sms_at >= coalesce(current.last_sms_at, '-infinity'::timestamptz) then excluded.last_sender else current.last_sender end,
    last_message_hash = case when excluded.last_sms_at >= coalesce(current.last_sms_at, '-infinity'::timestamptz) then excluded.last_message_hash else current.last_message_hash end,
    updated_at = excluded.updated_at;
  end if;
  if p_event is not null then
    insert into public.boa_sms_events(sms_received_at,sender,message_hash,transaction_type,amount,balance_after,raw_reference)
      select sms_received_at,sender,message_hash,transaction_type,amount,balance_after,raw_reference
      from jsonb_populate_record(null::public.boa_sms_events,p_event)
      on conflict(message_hash) do nothing;
  end if;
  return true;
end $$;
create or replace function public.app_apollo_delivery(p_key text,incoming jsonb,p_event jsonb)
returns boolean language sql security invoker set search_path='' as $$
  select bank_profiles.apollo_delivery(p_key,incoming,p_event)
$$;
revoke all on function bank_profiles.apollo_delivery(text,jsonb,jsonb),public.app_apollo_delivery(text,jsonb,jsonb) from public;
grant execute on function bank_profiles.apollo_delivery(text,jsonb,jsonb),public.app_apollo_delivery(text,jsonb,jsonb) to anon,authenticated,service_role;
grant usage on schema bank_profiles to service_role;
notify pgrst,'reload schema';
commit;
