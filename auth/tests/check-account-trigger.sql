-- Run against an app-schema + auth/schema.sql installation. All test rows roll back.
begin;
do $$
declare
  delayed_id uuid := gen_random_uuid();
  immediate_id uuid := gen_random_uuid();
  legacy_id uuid := gen_random_uuid();
  delayed_name text := 'Trigger' || replace(delayed_id::text, '-', '');
  immediate_name text := 'Trigger' || replace(immediate_id::text, '-', '');
begin
  insert into auth.users(id, raw_app_meta_data, raw_user_meta_data)
    values (delayed_id, '{}'::jsonb, jsonb_build_object('username', delayed_name));
  if exists (select 1 from public.app_accounts where id = delayed_id) then
    raise exception 'An unmarked identity must not be enrolled';
  end if;
  update auth.users set raw_app_meta_data = '{"universal_account":true}'::jsonb
    where id = delayed_id;
  if not exists (select 1 from public.app_accounts where id = delayed_id and username = delayed_name) then
    raise exception 'Metadata persisted after insertion must enroll the account';
  end if;

  update public.app_accounts set display_name = 'Retained profile' where id = delayed_id;
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"provider":"email"}'::jsonb
    where id = delayed_id;
  if not exists (select 1 from public.app_accounts where id = delayed_id and display_name = 'Retained profile') then
    raise exception 'Later metadata updates must not reset an existing profile';
  end if;

  insert into auth.users(id, raw_app_meta_data, raw_user_meta_data)
    values (immediate_id, '{"universal_account":true}'::jsonb, jsonb_build_object('username', immediate_name));
  if not exists (select 1 from public.app_accounts where id = immediate_id and username = immediate_name) then
    raise exception 'Metadata present at insertion must enroll the account';
  end if;

  insert into auth.users(id, raw_app_meta_data, raw_user_meta_data)
    values (legacy_id, '{}'::jsonb, '{"username":"UnenrolledLegacy"}'::jsonb);
  update auth.users set raw_app_meta_data = '{"provider":"email"}'::jsonb where id = legacy_id;
  if exists (select 1 from public.app_accounts where id = legacy_id) then
    raise exception 'Legacy metadata updates must not silently enroll an account';
  end if;
end;
$$;
rollback;
select 'passed' as account_trigger_regression;
