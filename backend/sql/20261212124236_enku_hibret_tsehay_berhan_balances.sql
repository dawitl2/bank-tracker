begin;

alter table public.mock_balance_submissions
  drop constraint mock_balance_submissions_bank_check,
  add constraint mock_balance_submissions_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'hibret', 'tsehay', 'berhan', 'telebirr')) not valid;
alter table public.mock_balance_latest
  drop constraint mock_balance_latest_bank_check,
  add constraint mock_balance_latest_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'hibret', 'tsehay', 'berhan', 'telebirr')) not valid;
alter table bank_profiles.enku_manual_balance_observations
  drop constraint enku_manual_balance_observations_bank_check,
  add constraint enku_manual_balance_observations_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'hibret', 'tsehay', 'berhan', 'telebirr'));

create or replace function bank_profiles.submit_enku_bank_balance(
  p_owner uuid, p_bank text, p_currency text, p_amount bigint,
  p_observed_at timestamptz, p_submission_id text
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_bank is null or p_bank not in ('dashen', 'cbe', 'amhara', 'abay', 'hibret', 'tsehay', 'berhan', 'telebirr') or not exists (
    select 1 from bank_profiles.enku_balance_owner owner
    join bank_profiles.accounts account using (username)
    where owner.owner_id = p_owner and account.enabled
  ) then
    return 'unsupported_bank';
  end if;
  return public.submit_mock_balance(p_owner, p_bank, p_currency, p_amount, p_observed_at, p_submission_id);
end;
$$;

create or replace function bank_profiles.enku_balances(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  balances jsonb;
begin
  if not coalesce((bank_profiles.session(p_token)->'profile'->>'username') in ('enku', 'dawit'), false) then
    return null;
  end if;

  with owner as (
    select link.owner_id
    from bank_profiles.enku_balance_owner link
    join bank_profiles.accounts account using (username)
    where link.username = 'enku' and account.enabled
  ), live as (
    select latest.bank, latest.currency, latest.amount_minor, latest.observed_at, false as manual
    from owner
    join public.mock_balance_latest latest using (owner_id)
    where latest.bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'hibret', 'tsehay', 'berhan', 'telebirr')
  ), snapshots as (
    select bank, currency, amount_minor, observed_at, manual from live
    union all
    select start.bank, start.currency, start.amount_minor, start.observed_at, true
    from owner
    join bank_profiles.enku_manual_balance_observations start using (owner_id)
    where not exists (select 1 from live where live.bank = start.bank)
  )
  select jsonb_agg(to_jsonb(snapshots) order by bank) into balances from snapshots;

  return jsonb_build_object('balances', coalesce(balances, '[]'::jsonb));
end;
$$;

commit;
