-- Run after profile_devices.sql, with the bcrypt password hash bound as $1.
insert into bank_profiles.accounts
  (username, display_name, password_hash, avatar, apollo_access, interest_access)
values ('enku', 'Enku Atnafu', $1, '', false, false)
on conflict (username) do nothing;
