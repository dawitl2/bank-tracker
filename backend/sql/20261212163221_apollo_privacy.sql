-- Apply after the web app and Render use the session and delivery RPCs.
begin;
alter table public.boa_sms_account_state enable row level security;
alter table public.boa_sms_events enable row level security;
drop policy if exists "Allow public read for BOA SMS account state" on public.boa_sms_account_state;
drop policy if exists "Allow public read for BOA SMS events" on public.boa_sms_events;
drop policy if exists "Allow public writes for BOA SMS events" on public.boa_sms_events;
revoke all on public.boa_sms_account_state,public.boa_sms_events from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
