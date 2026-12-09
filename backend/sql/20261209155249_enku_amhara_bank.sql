begin;

-- Extend Enku's snapshot catalogue without changing owner links or existing rows.
alter table public.mock_balance_submissions
  drop constraint mock_balance_submissions_bank_check,
  add constraint mock_balance_submissions_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'telebirr')) not valid;
alter table public.mock_balance_latest
  drop constraint mock_balance_latest_bank_check,
  add constraint mock_balance_latest_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'telebirr')) not valid;

create or replace function bank_profiles.submit_enku_bank_balance(
  p_owner uuid, p_bank text, p_currency text, p_amount bigint,
  p_observed_at timestamptz, p_submission_id text
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_bank is null or p_bank not in ('dashen', 'cbe', 'amhara', 'abay', 'telebirr') or not exists (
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
  if (bank_profiles.session(p_token)->'profile'->>'username') is distinct from 'enku' then
    return null;
  end if;

  select jsonb_agg(jsonb_build_object(
    'bank', latest.bank, 'currency', latest.currency, 'amount_minor', latest.amount_minor, 'observed_at', latest.observed_at
  ) order by latest.bank)
  into balances
  from bank_profiles.enku_balance_owner owner
  join public.mock_balance_latest latest using (owner_id)
  where owner.username = 'enku'
    and latest.bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'telebirr');

  return jsonb_build_object('balances', coalesce(balances, '[]'::jsonb));
end;
$$;

notify pgrst, 'reload schema';
commit;
