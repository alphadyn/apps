-- Apply app schemas first, then this additive migration. Never rerun Pulse's
-- destructive initial schema against an existing installation.
begin;
drop trigger if exists pulse_on_auth_user_created on auth.users;
drop trigger if exists checkin_map_on_auth_user_created on auth.users;
create or replace function public.app_username_key(value text)
returns text language sql immutable strict set search_path = ''
as $$ select encode(sha256(convert_to(lower(value), 'UTF8')), 'hex'); $$;

create table if not exists public.app_accounts (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9]{3,}$'),
  username_key text generated always as (public.app_username_key(username)) stored unique,
  display_name text not null default '' check (char_length(display_name) <= 80),
  photo_url text not null default '' check (
    photo_url = '' or
    (char_length(photo_url) <= 350000 and photo_url ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')
  ),
  created_at timestamptz not null default now()
);
alter table public.app_accounts enable row level security;
revoke all on public.app_accounts from anon, authenticated;
grant select on public.app_accounts to authenticated;
drop policy if exists app_accounts_self on public.app_accounts;
create policy app_accounts_self on public.app_accounts for select to authenticated using (id = auth.uid());
grant all on public.app_accounts to service_role;

-- This table provides a durable, atomic limit across serverless instances.
create table if not exists public.app_auth_limits (
  key text primary key,
  attempts integer not null,
  started_at timestamptz not null
);
alter table public.app_auth_limits enable row level security;
revoke all on public.app_auth_limits from anon, authenticated;
create or replace function public.app_auth_attempt(rate_key text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare attempt_count integer;
begin
  delete from public.app_auth_limits where started_at < now() - interval '1 hour';
  insert into public.app_auth_limits as limits (key, attempts, started_at)
    values (rate_key, 1, now())
    on conflict (key) do update set
      attempts = case when limits.started_at < now() - interval '15 minutes' then 1 else limits.attempts + 1 end,
      started_at = case when limits.started_at < now() - interval '15 minutes' then now() else limits.started_at end
    returning attempts into attempt_count;
  return attempt_count <= 15;
end;
$$;
revoke all on function public.app_auth_attempt(text) from public, anon, authenticated;
grant execute on function public.app_auth_attempt(text) to service_role;

-- App tables retain their own roles, permissions and additional profile data.
-- Hash indexes permit long usernames without PostgreSQL's btree entry limit.
do $$
begin
  if to_regclass('public.pulse_profiles') is not null then
    alter table public.pulse_profiles drop constraint if exists pulse_profiles_username_key;
    create unique index if not exists pulse_profiles_username_hash on public.pulse_profiles (public.app_username_key(username));
  end if;
  if to_regclass('public.checkin_map_profiles') is not null then
    alter table public.checkin_map_profiles drop constraint if exists checkin_map_profiles_username_key;
    drop index if exists public.checkin_map_profiles_username_idx;
    create unique index if not exists checkin_map_profiles_username_hash on public.checkin_map_profiles (public.app_username_key(username));
  end if;
  if to_regclass('public.people_profiles') is not null then
    alter table public.people_profiles drop constraint if exists people_profiles_avatar_url_check;
    alter table public.people_profiles add constraint people_profiles_avatar_url_check check (char_length(avatar_url) <= 350000);
  end if;
end;
$$;

create or replace function public.app_sync_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if to_regclass('public.pulse_profiles') is not null then
    insert into public.pulse_profiles(id, username, name, avatar_data_url)
      values (new.id, new.username, new.display_name, nullif(new.photo_url, ''))
      on conflict (id) do update set username = excluded.username, name = excluded.name, avatar_data_url = excluded.avatar_data_url;
  end if;
  if to_regclass('public.checkin_map_profiles') is not null then
    insert into public.checkin_map_profiles(id, username, display_name, avatar_url)
      values (new.id, new.username, new.display_name, nullif(new.photo_url, ''))
      on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, avatar_url = excluded.avatar_url;
  end if;
  if to_regclass('public.people_profiles') is not null then
    insert into public.people_profiles(id, name, avatar_url)
      values (new.id, coalesce(nullif(new.display_name, ''), left(new.username, 80)), new.photo_url)
      on conflict (id) do update set name = excluded.name, avatar_url = excluded.avatar_url;
  end if;
  return new;
end;
$$;
drop trigger if exists app_sync_profile on public.app_accounts;
create trigger app_sync_profile after insert or update on public.app_accounts
  for each row execute function public.app_sync_profile();

create or replace function public.app_new_account()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.raw_app_meta_data->>'universal_account' = 'true' then
    insert into public.app_accounts(id, username, display_name)
      values (new.id, new.raw_user_meta_data->>'username', left(new.raw_user_meta_data->>'username', 80))
      on conflict (id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists app_new_account on auth.users;
-- Auth may persist administrator-supplied app metadata after inserting the user.
create trigger app_new_account after insert or update of raw_app_meta_data on auth.users
  for each row execute function public.app_new_account();
-- Initialize profiles when an app schema is added after shared accounts exist.
update public.app_accounts set display_name = display_name;
notify pgrst, 'reload schema';
commit;
