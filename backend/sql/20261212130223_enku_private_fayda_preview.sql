begin;

-- Use the existing signed-in Enku Balance viewers. Neither the receiver
-- credential nor an anonymous Balance preview can read the personal details.
create function bank_profiles.enku_fayda_card(p_token text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  details jsonb;
begin
  perform set_config('response.headers', '[{"Cache-Control":"private, no-store"}]', true);
  if not coalesce((bank_profiles.session(p_token)->'profile'->>'username') in ('enku', 'dawit'), false)
     or not exists (select 1 from bank_profiles.accounts where username = 'enku' and enabled) then
    return null;
  end if;

  select decrypted_secret::jsonb into details
    from vault.decrypted_secrets where name = 'bank_track_enku_fayda_preview_v1';
  if details is null then return null; end if;

  return jsonb_build_object(
    'name', details->'name',
    'name_am', details->'name_am',
    'birth_date', details->'birth_date',
    'sex', details->'sex',
    'expiry_date', details->'expiry_date',
    'portrait', details->'portrait'
  );
end;
$$;

create function public.app_enku_fayda_card(p_token text)
returns jsonb
language sql security invoker set search_path = '' as $$
  select bank_profiles.enku_fayda_card(p_token);
$$;

revoke all on function bank_profiles.enku_fayda_card(text), public.app_enku_fayda_card(text)
  from public, anon, authenticated, service_role;
grant execute on function bank_profiles.enku_fayda_card(text), public.app_enku_fayda_card(text)
  to anon, authenticated;

notify pgrst, 'reload schema';
commit;
