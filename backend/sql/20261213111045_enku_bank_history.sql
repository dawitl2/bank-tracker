begin;

-- The five-field iPhone receiver already records each distinct observation.
-- Keep verified transfer amounts separate from differences between balances.
create table bank_profiles.enku_transaction_details (
  owner_id uuid not null references bank_profiles.enku_balance_owner(owner_id) on delete cascade,
  submission_id text collate "C" not null,
  signed_minor bigint not null check (signed_minor between -99999999999 and 99999999999 and signed_minor <> 0),
  fee_minor bigint check (fee_minor between 0 and 99999999999),
  manual boolean not null default false,
  primary key (owner_id, submission_id),
  foreign key (owner_id, submission_id) references public.mock_balance_submissions(owner_id, submission_id)
);
alter table bank_profiles.enku_transaction_details enable row level security;
revoke all on bank_profiles.enku_transaction_details from public, anon, authenticated, service_role;

create index if not exists balance_history_by_owner_bank
  on public.mock_balance_submissions(owner_id, bank, observed_at, submission_id);

create or replace function bank_profiles.enku_balances(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not coalesce((bank_profiles.session(p_token)->'profile'->>'username') in ('enku','dawit'), false) then
    return null;
  end if;

  with owner as (
    select link.owner_id
    from bank_profiles.enku_balance_owner link
    join bank_profiles.accounts account using (username)
    where link.username='enku' and account.enabled
  ), latest as (
    select l.bank, l.currency, l.amount_minor, l.observed_at, coalesce(d.manual, false) as manual
    from owner join public.mock_balance_latest l using (owner_id)
    left join bank_profiles.enku_transaction_details d using (owner_id, submission_id)
    where l.bank in ('bank_of_abyssinia','dashen','cbe','amhara','abay','hibret','tsehay','berhan','telebirr')
  ), snapshots as (
    select * from latest
    union all
    select m.bank, m.currency, m.amount_minor, m.observed_at, true
    from owner join bank_profiles.enku_manual_balance_observations m using (owner_id)
    where not exists (select 1 from latest where bank=m.bank)
  ), readings as (
    select s.bank, s.observed_at, s.amount_minor, s.submission_id,
      d.signed_minor, d.fee_minor, d.manual,
      s.amount_minor - lag(s.amount_minor) over
        (partition by s.bank order by s.observed_at, s.submission_id) as delta
    from owner join public.mock_balance_submissions s using (owner_id)
    join public.mock_balance_latest l on l.owner_id=s.owner_id and l.bank=s.bank
      and (s.observed_at < l.observed_at or s.submission_id=l.submission_id)
    left join bank_profiles.enku_transaction_details d on d.owner_id=s.owner_id and d.submission_id=s.submission_id
    where s.currency='ETB' and s.bank in (select bank from latest)
  ), movements as (
    select *, coalesce(signed_minor,delta) as movement from readings
    where signed_minor is not null or delta is distinct from 0
  )
  select jsonb_build_object(
    'balances', coalesce((select jsonb_agg(to_jsonb(snapshots) order by bank) from snapshots),'[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
      'id',md5(submission_id), 'bank',bank,'sms_received_at',observed_at,
      'balance_after',amount_minor/100.0, 'amount',abs(movement)/100.0,
      'transaction_type',case when movement > 0 then 'deposit' when movement < 0 then 'withdrawal' else 'balance' end,
      'net_change',signed_minor is null and delta is not null, 'fee',fee_minor/100.0,
      'manual',coalesce(manual,false)
    ) order by observed_at desc, submission_id desc)
    from movements),'[]')
  ) into result;
  return result;
end;
$$;

commit;
