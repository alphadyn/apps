-- One-time administrator-approved bootstrap, run only in the target SQL editor.
-- This promotes the existing koadmin identity; it never creates a new password.
begin;
do $$
declare target uuid; alias text := 'sso-'||public.app_username_key('admin')||'@accounts.invalid';
begin
  perform pg_advisory_xact_lock(74719001);
  if exists(select 1 from public.app_accounts where is_admin and not disabled) then
    raise exception 'An SSO administrator already exists. Use the dashboard instead.';
  end if;
  select id into target from public.app_accounts
    where username_key=public.app_username_key('koadmin') and not disabled for update;
  if target is null then raise exception 'The approved koadmin identity was not found.'; end if;
  if exists(select 1 from public.app_accounts where username_key=public.app_username_key('admin')) then
    raise exception 'The username admin is already taken.';
  end if;
  update public.app_accounts set username='admin',is_admin=true where id=target;
  update auth.users set email=alias,raw_user_meta_data=coalesce(raw_user_meta_data,'{}')||'{"username":"admin"}'::jsonb,
    updated_at=now() where id=target;
  update auth.identities set identity_data=identity_data||jsonb_build_object('email',alias,'email_verified',true),
    updated_at=now() where user_id=target and provider='email';
  update public.folio_members set username='admin',email=alias where user_id=target;
  insert into public.app_admin_audit(actor_id,target_id,action,details)
    values(null,target,'bootstrap','{"previous_username":"koadmin","username":"admin"}');
end;
$$;
commit;
