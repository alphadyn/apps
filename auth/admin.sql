-- Apply after all app schemas, auth/schema.sql and auth/folio.sql.
begin;
alter table public.app_accounts add column if not exists is_admin boolean not null default false;
alter table public.app_accounts add column if not exists disabled boolean not null default false;

create table if not exists public.app_permissions (
  user_id uuid not null references public.app_accounts(id) on delete cascade,
  app text not null check (app in ('folio','people','pulse','experiences','weight-tracker')),
  allowed boolean not null,
  primary key(user_id, app)
);
alter table public.app_permissions enable row level security;
revoke all on public.app_permissions from public, anon, authenticated;
grant select on public.app_permissions to authenticated;
grant all on public.app_permissions to service_role;
drop policy if exists app_permissions_self on public.app_permissions;
create policy app_permissions_self on public.app_permissions for select to authenticated using (user_id=auth.uid());

create table if not exists public.app_admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  target_id uuid,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.app_admin_audit enable row level security;
revoke all on public.app_admin_audit from public, anon, authenticated;
grant all on public.app_admin_audit to service_role;
grant usage, select on sequence public.app_admin_audit_id_seq to service_role;

create or replace function public.app_can_access(app_name text)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.app_accounts a where a.id=auth.uid() and not a.disabled
      and not exists(select 1 from public.app_permissions p
        where p.user_id=a.id and p.app=app_name and not p.allowed)
  ) and app_name in ('folio','people','pulse','experiences','weight-tracker');
$$;
revoke all on function public.app_can_access(text) from public;
grant execute on function public.app_can_access(text) to authenticated, service_role;

-- App roles remain database-managed; old JWT/user metadata must not override demotion.
create or replace function public.pulse_is_admin()
returns boolean language sql stable security definer set search_path=''
as $$ select public.app_can_access('pulse') and exists(
  select 1 from public.pulse_profiles where id=auth.uid() and role='admin'); $$;
create or replace function public.checkin_map_is_admin()
returns boolean language sql stable security definer set search_path=''
as $$ select public.app_can_access('experiences') and exists(
  select 1 from public.checkin_map_profiles where id=auth.uid() and role='admin'); $$;

-- Restrictive policies compose with, rather than replace, existing ownership RLS.
do $$
declare item record; app_name text;
begin
  for item in select tablename from pg_tables where schemaname='public' and
    (tablename like 'folio\_%' or tablename like 'people\_%' or tablename like 'pulse\_%'
      or tablename like 'checkin_map\_%' or tablename='weight_tracker_journals')
  loop
    app_name := case when item.tablename like 'checkin_map\_%' then 'experiences'
      when item.tablename='weight_tracker_journals' then 'weight-tracker'
      else split_part(item.tablename,'_',1) end;
    execute format('drop policy if exists app_access_gate on public.%I',item.tablename);
    execute format('create policy app_access_gate on public.%I as restrictive for all to authenticated using (public.app_can_access(%L)) with check (public.app_can_access(%L))',
      item.tablename,app_name,app_name);
  end loop;
end;
$$;
drop policy if exists app_storage_access_gate on storage.objects;
create policy app_storage_access_gate on storage.objects as restrictive for all to authenticated
using (
  case when bucket_id='checkin-map-media' then public.app_can_access('experiences')
    when bucket_id='pulse-attachments' then public.app_can_access('pulse')
    else true end
)
with check (
  case when bucket_id='checkin-map-media' then public.app_can_access('experiences')
    when bucket_id='pulse-attachments' then public.app_can_access('pulse')
    else true end
);

-- Definer RPCs bypass RLS. Keep their implementation private and gate each call.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
do $$
declare f record; app_name text; args text; calls text; result_type text;
  anon_execute boolean; authenticated_execute boolean; definition text;
begin
  for f in select p.*, n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef and p.prorettype<>'trigger'::regtype
    and (p.proname like 'folio\_%' or p.proname like 'pulse\_%'
      or p.proname like 'checkin_map\_%' or p.proname='save_weight_tracker_journal')
  loop
    if position('SSO access wrapper' in f.prosrc)>0 then continue; end if;
    app_name := case when f.proname like 'checkin_map\_%' then 'experiences'
      when f.proname='save_weight_tracker_journal' then 'weight-tracker'
      else split_part(f.proname,'_',1) end;
    args := pg_get_function_arguments(f.oid);
    result_type := pg_get_function_result(f.oid);
    if f.proretset or f.proargmodes is not null then
      raise exception 'Review unsupported app RPC signature: %',f.proname;
    end if;
    select string_agg('$'||i,',') into calls from generate_series(1,f.pronargs) i;
    anon_execute := has_function_privilege('anon',f.oid,'execute');
    authenticated_execute := has_function_privilege('authenticated',f.oid,'execute');
    if to_regprocedure(format('app_private.%I(%s)',f.proname,oidvectortypes(f.proargtypes))) is null then
      execute format('alter function public.%I(%s) set schema app_private',f.proname,pg_get_function_identity_arguments(f.oid));
    else
      definition := replace(pg_get_functiondef(f.oid),
        'FUNCTION public.'||f.proname||'(', 'FUNCTION app_private.'||f.proname||'(');
      execute definition;
    end if;
    execute format('revoke all on function app_private.%I(%s) from public, anon, authenticated',
      f.proname,pg_get_function_identity_arguments(f.oid));
    -- Stored policies keep the implementation's OID; schema USAGE stays revoked.
    if f.prorettype='boolean'::regtype then
      if anon_execute then execute format('grant execute on function app_private.%I(%s) to anon',f.proname,pg_get_function_identity_arguments(f.oid)); end if;
      if authenticated_execute then execute format('grant execute on function app_private.%I(%s) to authenticated',f.proname,pg_get_function_identity_arguments(f.oid)); end if;
    end if;
    execute format($wrapper$
      create or replace function public.%I(%s) returns %s language plpgsql
      security definer set search_path='' as $body$
      begin
        -- SSO access wrapper
        if auth.uid() is not null and not public.app_can_access(%L) then
          raise exception 'Access to this app is disabled.' using errcode='42501';
        end if;
        %s app_private.%I(%s);
        %s
      end;
      $body$;
    $wrapper$, f.proname,args,result_type,app_name,
      case when result_type='void' then 'perform' else 'return' end,
      f.proname,coalesce(calls,''),case when result_type='void' then 'return;' else '' end);
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated',f.proname,pg_get_function_identity_arguments(f.oid));
    if anon_execute then execute format('grant execute on function public.%I(%s) to anon',f.proname,pg_get_function_identity_arguments(f.oid)); end if;
    if authenticated_execute then execute format('grant execute on function public.%I(%s) to authenticated',f.proname,pg_get_function_identity_arguments(f.oid)); end if;
  end loop;
end;
$$;

create or replace function public.app_admin_manage(actor uuid, target uuid, operation text, changes jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=''
as $$
declare account public.app_accounts; item record; new_username text; alias text; member_space uuid;
begin
  -- Serialize administrator changes, including concurrent last-admin removal.
  perform pg_advisory_xact_lock(74719001);
  if not exists(select 1 from public.app_accounts where id=actor and is_admin and not disabled) then
    raise exception 'SSO administrator access required.' using errcode='42501';
  end if;
  if operation='list' then
    return jsonb_build_object(
      'users',(select coalesce(jsonb_agg((to_jsonb(a)-'photo_url') || jsonb_build_object(
        'email_aliases',coalesce((select jsonb_agg(n.name order by lower(n.name)) from public.app_login_names n where n.user_id=a.id and not n.primary_name),'[]'::jsonb),
        'permissions',coalesce((select jsonb_object_agg(app,allowed) from public.app_permissions where user_id=a.id),'{}'::jsonb),
        'pulse_role',(select role from public.pulse_profiles where id=a.id),
        'experiences_role',(select role from public.checkin_map_profiles where id=a.id),
        'folio_memberships',coalesce((select jsonb_agg(jsonb_build_object('space_id',m.space_id,'name',s.name,'role',m.role)) from public.folio_members m join public.folio_spaces s on s.id=m.space_id where m.user_id=a.id),'[]'::jsonb)
      ) order by lower(a.username)),'[]'::jsonb) from public.app_accounts a),
      'spaces',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name)),'[]'::jsonb) from public.folio_spaces),
      'audit',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select * from public.app_admin_audit order by id desc limit 50) x)
    );
  end if;
  select * into account from public.app_accounts where id=target for update;
  if not found then raise exception 'Shared account not found.' using errcode='P0002'; end if;
  if operation not in ('update','delete','password_requested','created','impersonate') then raise exception 'Unknown administrator operation.'; end if;
  if operation='impersonate' and (account.is_admin or account.disabled or target=actor) then
    raise exception 'Choose an enabled regular user.' using errcode='42501';
  end if;
  if operation='delete' and target=actor then raise exception 'You cannot delete your own administrator account.'; end if;
  if account.is_admin and not account.disabled and
    (operation='delete' or changes->>'is_admin'='false' or changes->>'disabled'='true')
    and not exists(select 1 from public.app_accounts where id<>target and is_admin and not disabled) then
    raise exception 'Keep at least one enabled SSO administrator.';
  end if;
  if operation='delete' then
    if exists(select 1 from public.folio_spaces where owner_id=target) then
      raise exception 'Transfer or delete owned Folio workspaces before deleting this account.';
    end if;
    delete from auth.users where id=target;
  elsif operation='update' then
    if jsonb_typeof(changes)<>'object' or exists(select 1 from jsonb_object_keys(changes) k where k not in
      ('username','display_name','is_admin','disabled','permissions','pulse_role','experiences_role','folio_membership','email_aliases')) then
      raise exception 'Invalid account changes.';
    end if;
    new_username := coalesce(changes->>'username',account.username);
    if not public.app_valid_username(new_username) then raise exception 'Use a valid username or email address.'; end if;
    if changes ? 'email_aliases' then
      if jsonb_typeof(changes->'email_aliases') <> 'array' or jsonb_array_length(changes->'email_aliases') > 10 then
        raise exception 'Provide at most ten email aliases.';
      end if;
      delete from public.app_login_names where user_id=target and not primary_name;
      for item in select value from jsonb_array_elements(changes->'email_aliases') loop
        if jsonb_typeof(item.value) <> 'string' or not public.app_valid_username(item.value #>> '{}')
          or position('@' in (item.value #>> '{}')) = 0 then
          raise exception 'Provide valid email aliases.';
        end if;
        insert into public.app_login_names(name,user_id) values(item.value #>> '{}',target);
      end loop;
    end if;
    if changes ? 'permissions' then
      if jsonb_typeof(changes->'permissions')<>'object' then raise exception 'Invalid app permissions.'; end if;
      for item in select key,value from jsonb_each(changes->'permissions') loop
        if item.key not in ('folio','people','pulse','experiences','weight-tracker') or jsonb_typeof(item.value)<>'boolean' then
          raise exception 'Invalid app permission.';
        end if;
        insert into public.app_permissions(user_id,app,allowed) values(target,item.key,item.value::text::boolean)
          on conflict(user_id,app) do update set allowed=excluded.allowed;
      end loop;
    end if;
    update public.app_accounts set username=new_username,
      display_name=coalesce(changes->>'display_name',display_name),
      is_admin=coalesce((changes->>'is_admin')::boolean,is_admin),
      disabled=coalesce((changes->>'disabled')::boolean,disabled) where id=target;
    if new_username is distinct from account.username then
      alias := 'sso-'||public.app_username_key(new_username)||'@accounts.invalid';
      update auth.users set email=alias, raw_user_meta_data=coalesce(raw_user_meta_data,'{}')||jsonb_build_object('username',new_username),updated_at=now() where id=target;
      update auth.identities set identity_data=identity_data||jsonb_build_object('email',alias,'email_verified',true),updated_at=now() where user_id=target and provider='email';
      update public.folio_members set username=new_username,email=alias where user_id=target;
    end if;
    if changes ? 'pulse_role' then
      if changes->>'pulse_role' not in ('user','admin') then raise exception 'Invalid Pulse role.'; end if;
      update public.pulse_profiles set role=changes->>'pulse_role' where id=target;
    end if;
    if changes ? 'experiences_role' then
      if changes->>'experiences_role' not in ('user','admin') then raise exception 'Invalid Experiences role.'; end if;
      update public.checkin_map_profiles set role=changes->>'experiences_role' where id=target;
    end if;
    if changes ? 'folio_membership' then
      member_space := (changes->'folio_membership'->>'space_id')::uuid;
      if not exists(select 1 from public.folio_spaces where id=member_space) then raise exception 'Folio workspace not found.'; end if;
      if exists(select 1 from public.folio_spaces where id=member_space and owner_id=target) then
        raise exception 'Workspace ownership must be transferred in Folio, not changed as a membership.';
      end if;
      if changes->'folio_membership'->>'role'='none' then
        delete from public.folio_members where space_id=member_space and user_id=target;
      elsif changes->'folio_membership'->>'role'='editor' then
        insert into public.folio_members(space_id,user_id,email,username,role)
          select member_space,target,u.email,new_username,'editor' from auth.users u where u.id=target
          on conflict(space_id,user_id) do update set role='editor';
      else raise exception 'Choose editor or remove membership.'; end if;
    end if;
  end if;
  insert into public.app_admin_audit(actor_id,target_id,action,details)
    values(actor,target,operation,changes);
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.app_admin_manage(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.app_admin_manage(uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
