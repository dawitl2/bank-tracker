begin;

-- Manual starting balances stay separate from receiver submissions.
create table bank_profiles.enku_manual_balance_observations (
  owner_id uuid not null references bank_profiles.enku_balance_owner(owner_id) on delete cascade,
  bank text not null check (bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'telebirr')),
  currency text not null check (currency = 'ETB'),
  amount_minor bigint not null check (amount_minor between 0 and 99999999999),
  observed_at timestamptz check (isfinite(observed_at) and observed_at >= '2000-01-01T00:00:00Z'),
  recorded_at timestamptz not null default now(),
  primary key (owner_id, bank)
);
alter table bank_profiles.enku_manual_balance_observations enable row level security;
revoke all on bank_profiles.enku_manual_balance_observations from public, anon, authenticated, service_role;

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
    where latest.bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'telebirr')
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
