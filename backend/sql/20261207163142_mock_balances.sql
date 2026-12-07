begin;

create table public.mock_balance_credentials (
  token_digest text primary key check (token_digest ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null,
  scope text not null check (scope in ('read', 'write')),
  revoked_at timestamptz
);

create table public.mock_balance_submissions (
  owner_id uuid not null,
  submission_id text collate "C" not null check (submission_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  bank text not null check (bank in ('demo_nile', 'demo_addis', 'demo_rift')),
  currency text not null check (currency = 'ETB'),
  amount_minor bigint not null check (amount_minor between 0 and 99999999999),
  observed_at timestamptz not null check (observed_at >= '2000-01-01T00:00:00Z' and isfinite(observed_at)),
  primary key (owner_id, submission_id)
);

create table public.mock_balance_latest (
  owner_id uuid not null,
  bank text not null,
  currency text not null,
  amount_minor bigint not null,
  observed_at timestamptz not null,
  submission_id text collate "C" not null,
  primary key (owner_id, bank),
  foreign key (owner_id, submission_id) references public.mock_balance_submissions (owner_id, submission_id)
);

alter table public.mock_balance_credentials enable row level security;
alter table public.mock_balance_submissions enable row level security;
alter table public.mock_balance_latest enable row level security;

revoke all on public.mock_balance_credentials, public.mock_balance_submissions, public.mock_balance_latest
  from public, anon, authenticated, service_role;
grant select on public.mock_balance_credentials to service_role;
grant select, insert on public.mock_balance_submissions to service_role;
grant select, insert, update on public.mock_balance_latest to service_role;

create function public.find_mock_balance_credential(p_digest text)
returns table (owner_id uuid, scope text)
language sql stable security invoker set search_path = '' as $$
  select credentials.owner_id, credentials.scope
  from public.mock_balance_credentials as credentials
  where credentials.token_digest = p_digest and credentials.revoked_at is null;
$$;

revoke all on function public.find_mock_balance_credential(text)
  from public, anon, authenticated, service_role;
grant execute on function public.find_mock_balance_credential(text) to service_role;

create function public.submit_mock_balance(
  p_owner uuid, p_bank text, p_currency text, p_amount bigint,
  p_observed_at timestamptz, p_submission_id text
) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  previous public.mock_balance_submissions%rowtype;
begin
  insert into public.mock_balance_submissions (owner_id, submission_id, bank, currency, amount_minor, observed_at)
  values (p_owner, p_submission_id, p_bank, p_currency, p_amount, p_observed_at)
  on conflict (owner_id, submission_id) do nothing;

  if not found then
    select * into strict previous from public.mock_balance_submissions
      where owner_id = p_owner and submission_id = p_submission_id;
    if (previous.bank, previous.currency, previous.amount_minor, previous.observed_at)
        is not distinct from (p_bank, p_currency, p_amount, p_observed_at) then
      return 'duplicate';
    end if;
    return 'conflict';
  end if;

  insert into public.mock_balance_latest as latest (owner_id, bank, currency, amount_minor, observed_at, submission_id)
  values (p_owner, p_bank, p_currency, p_amount, p_observed_at, p_submission_id)
  on conflict (owner_id, bank) do update
    set currency = excluded.currency, amount_minor = excluded.amount_minor,
        observed_at = excluded.observed_at, submission_id = excluded.submission_id
    where (excluded.observed_at, excluded.submission_id) > (latest.observed_at, latest.submission_id);

  return 'accepted';
end;
$$;

revoke all on function public.submit_mock_balance(uuid, text, text, bigint, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_mock_balance(uuid, text, text, bigint, timestamptz, text)
  to service_role;

commit;
