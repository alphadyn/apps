-- Additive, rerunnable setup. Folio does not modify other apps' tables or buckets.
begin;

create table if not exists public.folio_spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.folio_members (
  space_id uuid not null references public.folio_spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('owner', 'editor')),
  primary key (space_id, user_id)
);
create table if not exists public.folio_invites (
  space_id uuid not null references public.folio_spaces(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  created_at timestamptz not null default now(),
  primary key (space_id, email)
);
create table if not exists public.folio_entries (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.folio_spaces(id) on delete cascade,
  parent_id uuid,
  kind text not null check (kind in ('folder', 'document', 'spreadsheet', 'presentation', 'text', 'image', 'svg', 'pdf', 'iwork', 'file')),
  title text not null check (length(btrim(title)) between 1 and 160),
  content text not null default '' check (octet_length(content) <= 7340032),
  description text not null default '' check (length(description) <= 2000),
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid() references auth.users(id),
  unique (space_id, id),
  foreign key (space_id, parent_id) references public.folio_entries(space_id, id),
  check (parent_id is distinct from id)
);
alter table public.folio_entries drop constraint if exists folio_entries_kind_check;
alter table public.folio_entries add constraint folio_entries_kind_check
  check (kind in ('folder', 'document', 'spreadsheet', 'presentation', 'text', 'image', 'svg', 'pdf', 'iwork', 'file'));

create index if not exists folio_members_user_idx on public.folio_members(user_id);
create index if not exists folio_invites_email_idx on public.folio_invites(email);
create index if not exists folio_entries_space_parent_idx on public.folio_entries(space_id, parent_id);

create or replace function public.folio_is_member(target_space uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.folio_members where space_id = target_space and user_id = auth.uid());
$$;

create table if not exists public.folio_download_links (
  entry_id uuid primary key references public.folio_entries(id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);
alter table public.folio_download_links enable row level security;
revoke all on public.folio_download_links from public, anon, authenticated;

create or replace function public.folio_download_link(target_entry uuid, action text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare result uuid;
begin
  if not exists (select 1 from public.folio_entries e
    where e.id = target_entry and e.kind <> 'folder' and public.folio_is_member(e.space_id)) then
    raise exception 'File not found or access denied.';
  end if;
  if action = 'create' then
    insert into public.folio_download_links(entry_id) values (target_entry)
      on conflict (entry_id) do update set entry_id = excluded.entry_id
      returning token into result;
  elsif action = 'revoke' then
    delete from public.folio_download_links where entry_id = target_entry;
  elsif action = 'status' then
    select token into result from public.folio_download_links where entry_id = target_entry;
  else
    raise exception 'Unknown download link action.';
  end if;
  return result;
end;
$$;

create or replace function public.folio_download_file(link_token uuid)
returns table(title text, kind text, content text)
language sql stable security definer set search_path = ''
as $$
  select e.title, e.kind, e.content from public.folio_download_links l
    join public.folio_entries e on e.id = l.entry_id
    where l.token = link_token;
$$;
revoke all on function public.folio_download_link(uuid, text), public.folio_download_file(uuid) from public;
grant execute on function public.folio_download_link(uuid, text) to authenticated;
grant execute on function public.folio_download_file(uuid) to anon, authenticated;

create or replace function public.folio_create_space(space_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare new_space uuid; verified_email text;
begin
  select email into verified_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if verified_email is null then raise exception 'Confirm your email before creating a space.'; end if;
  insert into public.folio_spaces(name, owner_id) values (btrim(space_name), auth.uid()) returning id into new_space;
  insert into public.folio_members(space_id, user_id, email, role) values (new_space, auth.uid(), lower(verified_email), 'owner');
  return new_space;
end;
$$;

create or replace function public.folio_invite_member(target_space uuid, invite_email text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.folio_spaces where id = target_space and owner_id = auth.uid()) then
    raise exception 'Only the space owner can invite collaborators.';
  end if;
  if exists (select 1 from public.folio_members where space_id = target_space and email = lower(btrim(invite_email))) then
    raise exception 'That email is already a member of this space.';
  end if;
  insert into public.folio_invites(space_id, email) values (target_space, lower(btrim(invite_email)))
    on conflict do nothing;
end;
$$;

create or replace function public.folio_accept_invites()
returns void language plpgsql security definer set search_path = ''
as $$
declare verified_email text;
begin
  select lower(email) into verified_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if verified_email is null then raise exception 'Confirm your email before accessing spaces.'; end if;
  insert into public.folio_members(space_id, user_id, email, role)
    select space_id, auth.uid(), verified_email, 'editor' from public.folio_invites where email = verified_email
    on conflict do nothing;
  delete from public.folio_invites where email = verified_email;
end;
$$;

create or replace function public.folio_entry_revision()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.space_id is distinct from old.space_id
      or new.kind is distinct from old.kind then
      raise exception 'Item identity and type cannot be changed.';
    end if;
    if new.parent_id is distinct from old.parent_id then
      -- Serialize moves within a space so concurrent folder moves cannot form a cycle.
      perform pg_advisory_xact_lock(hashtextextended(new.space_id::text, 0));
      if new.parent_id is not null and not exists (
        select 1 from public.folio_entries where id = new.parent_id and space_id = new.space_id and kind = 'folder'
      ) then raise exception 'The destination folder no longer exists.'; end if;
      if exists (
        with recursive ancestors as (
          select id, parent_id from public.folio_entries where id = new.parent_id and space_id = new.space_id
          union
          select entry.id, entry.parent_id from public.folio_entries entry
            join ancestors on entry.id = ancestors.parent_id where entry.space_id = new.space_id
        )
        select 1 from ancestors where id = new.id
      ) then raise exception 'A folder cannot be moved inside itself or one of its folders.'; end if;
    end if;
    new.revision := old.revision + 1;
  else
    if new.parent_id is not null and not exists (
      select 1 from public.folio_entries where id = new.parent_id and space_id = new.space_id and kind = 'folder'
    ) then raise exception 'The destination folder no longer exists.'; end if;
    new.revision := 1;
  end if;
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end;
$$;
drop trigger if exists folio_entry_revision on public.folio_entries;
create trigger folio_entry_revision before insert or update on public.folio_entries
  for each row execute function public.folio_entry_revision();

alter table public.folio_spaces enable row level security;
alter table public.folio_members enable row level security;
alter table public.folio_invites enable row level security;
alter table public.folio_entries enable row level security;
drop policy if exists folio_spaces_read on public.folio_spaces;
create policy folio_spaces_read on public.folio_spaces for select to authenticated using (public.folio_is_member(id));
drop policy if exists folio_members_read on public.folio_members;
create policy folio_members_read on public.folio_members for select to authenticated using (public.folio_is_member(space_id));
drop policy if exists folio_invites_read on public.folio_invites;
create policy folio_invites_read on public.folio_invites for select to authenticated using (public.folio_is_member(space_id));
drop policy if exists folio_entries_read on public.folio_entries;
create policy folio_entries_read on public.folio_entries for select to authenticated using (public.folio_is_member(space_id));
drop policy if exists folio_entries_create on public.folio_entries;
create policy folio_entries_create on public.folio_entries for insert to authenticated with check (public.folio_is_member(space_id));
drop policy if exists folio_entries_update on public.folio_entries;
create policy folio_entries_update on public.folio_entries for update to authenticated using (public.folio_is_member(space_id)) with check (public.folio_is_member(space_id));
drop policy if exists folio_entries_delete on public.folio_entries;
create policy folio_entries_delete on public.folio_entries for delete to authenticated using (public.folio_is_member(space_id));

revoke all on public.folio_spaces, public.folio_members, public.folio_invites, public.folio_entries from anon, authenticated;
grant select on public.folio_spaces, public.folio_members, public.folio_invites, public.folio_entries to authenticated;
grant insert (id, space_id, parent_id, title, kind, content, description, status) on public.folio_entries to authenticated;
grant update (title, content, description, status, parent_id) on public.folio_entries to authenticated;
grant delete on public.folio_entries to authenticated;
revoke all on function public.folio_is_member(uuid), public.folio_create_space(text),
  public.folio_invite_member(uuid, text), public.folio_accept_invites(), public.folio_entry_revision() from public, anon;
grant execute on function public.folio_is_member(uuid), public.folio_create_space(text),
  public.folio_invite_member(uuid, text), public.folio_accept_invites() to authenticated;

notify pgrst, 'reload schema';
commit;
