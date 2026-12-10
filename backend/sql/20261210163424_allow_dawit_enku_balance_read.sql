begin;

-- Dawit can read Enku's linked balances with his own verified web profile session.
create or replace function bank_profiles.enku_balances(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  balances jsonb;
begin
  if not coalesce((bank_profiles.session(p_token)->'profile'->>'username') in ('enku', 'dawit'), false) then
    return null;
  end if;

  select jsonb_agg(jsonb_build_object(
    'bank', latest.bank, 'currency', latest.currency, 'amount_minor', latest.amount_minor, 'observed_at', latest.observed_at
  ) order by latest.bank)
  into balances
  from bank_profiles.enku_balance_owner owner
  join bank_profiles.accounts account using (username)
  join public.mock_balance_latest latest using (owner_id)
  where owner.username = 'enku'
    and account.enabled
    and latest.bank in ('bank_of_abyssinia', 'dashen', 'cbe', 'amhara', 'abay', 'telebirr');

  return jsonb_build_object('balances', coalesce(balances, '[]'::jsonb));
end;
$$;

notify pgrst, 'reload schema';
commit;
