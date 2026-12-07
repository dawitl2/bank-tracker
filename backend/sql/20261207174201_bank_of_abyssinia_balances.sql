begin;

-- Preserve older demo snapshots while rejecting new writes for those banks.
alter table public.mock_balance_submissions
  drop constraint mock_balance_submissions_bank_check,
  add constraint mock_balance_submissions_bank_check check (bank = 'bank_of_abyssinia') not valid;

alter table public.mock_balance_latest
  add constraint mock_balance_latest_bank_check check (bank = 'bank_of_abyssinia') not valid;

commit;
