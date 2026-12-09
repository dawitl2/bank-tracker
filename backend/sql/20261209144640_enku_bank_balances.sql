begin;

-- Keep the write-token owner UUID separate from the web profile username.
-- Link them explicitly after verifying that the UUID belongs only to Enku.
create table bank_profiles.enku_balance_owner (
  username text primary key check (username = 'enku') references bank_profiles.accounts(username) on delete cascade,
  owner_id uuid not null unique
);
alter table bank_profiles.enku_balance_owner enable row level security;
revoke all on bank_profiles.enku_balance_owner from public, anon, authenticated, service_role;

-- Keep legacy demo rows and restrict future writes to the supported institutions.
alter table public.mock_balance_submissions
  drop constraint mock_balance_submissions_bank_check,
  add constraint mock_balance_submissions_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'abay', 'telebirr')) not valid;
alter table public.mock_balance_latest
  drop constraint mock_balance_latest_bank_check,
  add constraint mock_balance_latest_bank_check
    check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'abay', 'telebirr')) not valid;

create function bank_profiles.submit_enku_bank_balance(
  p_owner uuid, p_bank text, p_currency text, p_amount bigint,
  p_observed_at timestamptz, p_submission_id text
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_bank is null or p_bank not in ('dashen', 'cbe', 'abay', 'telebirr') or not exists (
    select 1 from bank_profiles.enku_balance_owner owner
    join bank_profiles.accounts account using (username)
    where owner.owner_id = p_owner and account.enabled
  ) then
    return 'unsupported_bank';
  end if;
  return public.submit_mock_balance(p_owner, p_bank, p_currency, p_amount, p_observed_at, p_submission_id);
end;
$$;

create function public.submit_enku_bank_balance(
  p_owner uuid, p_bank text, p_currency text, p_amount bigint,
  p_observed_at timestamptz, p_submission_id text
) returns text
language sql security invoker set search_path = '' as $$
  select bank_profiles.submit_enku_bank_balance(p_owner, p_bank, p_currency, p_amount, p_observed_at, p_submission_id);
$$;

create function bank_profiles.enku_balances(p_token text)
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
    and latest.bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'abay', 'telebirr');

  return jsonb_build_object('balances', coalesce(balances, '[]'::jsonb));
end;
$$;

create function public.app_enku_balances(p_token text)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select bank_profiles.enku_balances(p_token);
$$;

revoke all on function bank_profiles.submit_enku_bank_balance(uuid,text,text,bigint,timestamptz,text),
  public.submit_enku_bank_balance(uuid,text,text,bigint,timestamptz,text)
  from public, anon, authenticated, service_role;
grant usage on schema bank_profiles to service_role;
grant execute on function bank_profiles.submit_enku_bank_balance(uuid,text,text,bigint,timestamptz,text),
  public.submit_enku_bank_balance(uuid,text,text,bigint,timestamptz,text) to service_role;

revoke all on function bank_profiles.enku_balances(text), public.app_enku_balances(text)
  from public, anon, authenticated, service_role;
grant execute on function bank_profiles.enku_balances(text), public.app_enku_balances(text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
