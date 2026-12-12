-- Bind a bcrypt password hash as $1. Preserve existing credentials.
insert into bank_profiles.accounts(username,display_name,password_hash,avatar,apollo_access,interest_access)
values ('yiss','Yiss',$1,'',false,false) on conflict(username) do nothing;
