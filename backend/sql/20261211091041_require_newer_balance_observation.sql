begin;

-- Preserve the first accepted snapshot at any given observation time.
create or replace function public.submit_mock_balance(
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
    where excluded.observed_at > latest.observed_at;

  return 'accepted';
end;
$$;

commit;
