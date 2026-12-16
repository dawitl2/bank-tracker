begin;

-- Use the same ledger as the iPhone receiver. The client supplies its starting
-- point for concurrency control, never the owner or the resulting balance.
create or replace function bank_profiles.add_enku_transaction(
  p_token text, p_bank text, p_signed_minor bigint, p_fee_minor bigint,
  p_observed_at timestamptz, p_expected_minor bigint, p_expected_at timestamptz
) returns text language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid;
  amount bigint;
  last_at timestamptz;
  ref text;
begin
  if not coalesce((bank_profiles.session(p_token)->'profile'->>'username') in ('enku','dawit'), false) then
    return 'denied';
  end if;
  if p_bank is null or p_bank not in ('bank_of_abyssinia','dashen','cbe','amhara','abay','hibret','tsehay','berhan','telebirr')
     or p_signed_minor is null or p_signed_minor = 0 or p_signed_minor not between -99999999999 and 99999999999
     or p_fee_minor is null or p_fee_minor not between 0 and 99999999999
     or p_observed_at is null or p_observed_at not between '2000-01-01T00:00:00Z' and clock_timestamp() then
    return 'invalid';
  end if;

  select o.owner_id into account_id from bank_profiles.enku_balance_owner o
    join bank_profiles.accounts a using(username)
    where o.username='enku' and a.enabled for update of o;
  if not found then return 'denied'; end if;

  select amount_minor, observed_at into amount, last_at from public.mock_balance_latest
    where owner_id=account_id and bank=p_bank for update;
  if not found then
    select amount_minor, observed_at into amount, last_at from bank_profiles.enku_manual_balance_observations
      where owner_id=account_id and bank=p_bank for update;
  end if;
  if (amount,last_at) is distinct from (p_expected_minor,p_expected_at) then return 'changed'; end if;
  if p_observed_at <= last_at then return 'older'; end if;
  amount := coalesce(amount,0) + p_signed_minor - p_fee_minor;
  if amount not between 0 and 99999999999 then return 'invalid'; end if;

  ref := 'manual-' || md5(p_bank || ':' || extract(epoch from p_observed_at)::text);
  if public.submit_mock_balance(account_id,p_bank,'ETB',amount,p_observed_at,ref) <> 'accepted' then
    return 'changed';
  end if;
  insert into bank_profiles.enku_transaction_details(owner_id,submission_id,signed_minor,fee_minor,manual)
    values (account_id,ref,p_signed_minor,nullif(p_fee_minor,0),true);
  return 'saved';
end;
$$;

create or replace function public.app_add_enku_transaction(
  p_token text, p_bank text, p_signed_minor bigint, p_fee_minor bigint,
  p_observed_at timestamptz, p_expected_minor bigint, p_expected_at timestamptz
) returns text language sql security invoker set search_path = '' as $$
  select bank_profiles.add_enku_transaction($1,$2,$3,$4,$5,$6,$7);
$$;

revoke all on function bank_profiles.add_enku_transaction(text,text,bigint,bigint,timestamptz,bigint,timestamptz),
  public.app_add_enku_transaction(text,text,bigint,bigint,timestamptz,bigint,timestamptz) from public,anon,authenticated;
grant execute on function bank_profiles.add_enku_transaction(text,text,bigint,bigint,timestamptz,bigint,timestamptz),
  public.app_add_enku_transaction(text,text,bigint,bigint,timestamptz,bigint,timestamptz) to anon,authenticated;
commit;
