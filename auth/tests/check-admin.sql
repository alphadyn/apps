-- Apply app schemas and auth/admin.sql first. Every test row/change rolls back.
begin;
do $$
declare delayed_id uuid:=gen_random_uuid(); legacy_id uuid:=gen_random_uuid();
  trigger_username text:='Trigger'||replace(delayed_id::text,'-','');
begin
  insert into auth.users(id,raw_app_meta_data,raw_user_meta_data)
    values(delayed_id,'{}',jsonb_build_object('username',trigger_username));
  if exists(select 1 from public.app_accounts where id=delayed_id) then
    raise exception 'An unmarked identity must not be enrolled';
  end if;
  update auth.users set raw_app_meta_data='{"universal_account":true}' where id=delayed_id;
  if not exists(select 1 from public.app_accounts a where a.id=delayed_id and a.username=trigger_username) then
    raise exception 'Delayed metadata must enroll the account';
  end if;
  update public.app_accounts set display_name='Retained profile' where id=delayed_id;
  update auth.users set raw_app_meta_data=raw_app_meta_data||'{"provider":"email"}' where id=delayed_id;
  if not exists(select 1 from public.app_accounts where id=delayed_id and display_name='Retained profile') then
    raise exception 'Metadata updates must preserve profiles';
  end if;
  insert into auth.users(id,raw_app_meta_data,raw_user_meta_data)
    values(legacy_id,'{}','{"username":"UnenrolledLegacy"}');
  update auth.users set raw_app_meta_data='{"provider":"email"}' where id=legacy_id;
  if exists(select 1 from public.app_accounts where id=legacy_id) then
    raise exception 'Legacy metadata must not silently enroll an account';
  end if;
end;
$$;
do $$
declare admin_id uuid:=gen_random_uuid(); user_id uuid:=gen_random_uuid(); denied boolean:=false;
begin
  insert into auth.users(id,raw_app_meta_data,raw_user_meta_data)
    values(admin_id,'{"universal_account":true}',jsonb_build_object('username','AdminTest'||replace(admin_id::text,'-',''))),
      (user_id,'{"universal_account":true}',jsonb_build_object('username','UserTest'||replace(user_id::text,'-','')));
  update public.app_accounts set is_admin=true where id=admin_id;
  perform set_config('app.test_admin',admin_id::text,true);
  perform set_config('app.test_user',user_id::text,true);
  begin
    perform public.app_admin_manage(user_id,admin_id,'update','{"is_admin":true}');
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Ordinary account gained administration'; end if;
  -- Existing administrators in a populated installation are temporarily excluded.
  update public.app_accounts set is_admin=false where id<>admin_id;
  denied:=false;
  begin
    perform public.app_admin_manage(admin_id,admin_id,'update','{"disabled":true}');
  exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Last enabled administrator was disabled'; end if;
  denied:=false;
  begin
    perform public.app_admin_manage(admin_id,admin_id,'update','{"is_admin":false}');
  exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Last enabled administrator was demoted'; end if;
  denied:=false;
  begin perform public.app_admin_manage(admin_id,admin_id,'delete');
  exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Administrator deleted their own identity'; end if;
  perform public.app_admin_manage(admin_id,user_id,'update','{"permissions":{"people":false,"folio":false,"pulse":false,"experiences":false,"weight-tracker":false}}');
  perform set_config('request.jwt.claim.sub',user_id::text,true);
  if public.app_can_access('people') or public.app_can_access('folio') or public.app_can_access('pulse')
    or public.app_can_access('experiences') or public.app_can_access('weight-tracker') then
    raise exception 'Blocked account still has app access';
  end if;
  denied:=false;
  begin perform public.folio_create_space('Blocked workspace');
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Definer RPC bypassed app blocking'; end if;
  denied:=false;
  begin perform public.save_weight_tracker_journal('{"format":"weight-tracker-encrypted"}',null);
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Journal definer RPC bypassed app blocking'; end if;
  denied:=false;
  begin perform public.checkin_map_is_admin();
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Experiences RPC bypassed app blocking'; end if;
end;
$$;
set local role authenticated;
do $$
begin
  if exists(select 1 from public.people_profiles) then raise exception 'Restrictive People policy bypassed'; end if;
  if exists(select 1 from public.pulse_profiles) then raise exception 'Restrictive Pulse policy bypassed'; end if;
  if exists(select 1 from public.checkin_map_profiles) then raise exception 'Restrictive Experiences policy bypassed'; end if;
  if exists(select 1 from public.weight_tracker_journals) then raise exception 'Restrictive journal policy bypassed'; end if;
  if has_function_privilege(current_user,'public.app_admin_manage(uuid,uuid,text,jsonb)','execute') then
    raise exception 'Management RPC exposed to browser role';
  end if;
  if has_schema_privilege(current_user,'app_private','usage') then raise exception 'Private RPC implementation exposed'; end if;
end;
$$;
reset role;
do $$
declare a uuid:=current_setting('app.test_admin')::uuid; u uuid:=current_setting('app.test_user')::uuid;
begin
  perform set_config('request.jwt.claim.sub','',true);
  perform public.app_admin_manage(a,u,'update','{"username":"RenamedAdminTest","display_name":"Changed","pulse_role":"admin","experiences_role":"admin","permissions":{"people":true,"pulse":true,"experiences":true}}');
  if not exists(select 1 from public.app_accounts where id=u and username='RenamedAdminTest')
    or not exists(select 1 from auth.users where id=u and email='sso-'||public.app_username_key('RenamedAdminTest')||'@accounts.invalid') then
    raise exception 'Administrator rename did not synchronize credentials';
  end if;
  perform set_config('request.jwt.claim.sub',u::text,true);
  if not public.app_can_access('people') then raise exception 'Reallowing access failed'; end if;
  if not public.pulse_is_admin() or not public.checkin_map_is_admin() then raise exception 'App role promotion failed'; end if;
  perform set_config('request.jwt.claim.sub','',true);
  perform public.app_admin_manage(a,u,'update','{"pulse_role":"user","experiences_role":"user"}');
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims','{"app_metadata":{"role":"admin"},"user_metadata":{"role":"admin"}}',true);
  if public.pulse_is_admin() or public.checkin_map_is_admin() then raise exception 'Old JWT metadata bypassed role demotion'; end if;
  perform set_config('request.jwt.claim.sub','',true);
  perform public.app_admin_manage(a,u,'update','{"disabled":true}');
  perform set_config('request.jwt.claim.sub',u::text,true);
  if public.app_can_access('people') then raise exception 'Disabled user retains access with an existing JWT'; end if;
  perform set_config('request.jwt.claim.sub','',true);
  perform public.app_admin_manage(a,u,'delete');
  if exists(select 1 from auth.users where id=u) then raise exception 'Account deletion failed'; end if;
end;
$$;
rollback;
select 'passed' as admin_regression;
