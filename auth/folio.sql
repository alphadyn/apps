-- Apply after folio/supabase-schema.sql and auth/schema.sql.
-- Legacy email invites are retained but are never accepted as username invites.
begin;
alter table public.folio_members add column if not exists username text not null default '';
update public.folio_members m set username = a.username from public.app_accounts a where a.id = m.user_id;
create table if not exists public.folio_account_invites (
  space_id uuid not null references public.folio_spaces(id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9]{3,}$'),
  username_key text generated always as (public.app_username_key(username)) stored,
  primary key (space_id, username_key)
);
alter table public.folio_account_invites enable row level security;
drop policy if exists folio_account_invites_read on public.folio_account_invites;
create policy folio_account_invites_read on public.folio_account_invites for select to authenticated
  using (public.folio_is_member(space_id));
grant select on public.folio_account_invites to authenticated;

create or replace function public.folio_create_space(space_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare new_space uuid; account_name text; account_email text;
begin
  select a.username, u.email into account_name, account_email
    from public.app_accounts a join auth.users u on u.id = a.id where a.id = auth.uid();
  if account_name is null then raise exception 'Sign in with your shared account first.'; end if;
  insert into public.folio_spaces(name, owner_id) values (btrim(space_name), auth.uid()) returning id into new_space;
  insert into public.folio_members(space_id, user_id, email, username, role)
    values (new_space, auth.uid(), account_email, account_name, 'owner');
  return new_space;
end;
$$;
create or replace function public.folio_invite_user(target_space uuid, invite_username text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.folio_spaces where id = target_space and owner_id = auth.uid()) then
    raise exception 'Only the space owner can invite collaborators.';
  end if;
  if invite_username !~ '^[A-Za-z0-9]{3,}$' then raise exception 'Use at least three letters or numbers.'; end if;
  insert into public.folio_account_invites(space_id, username) values (target_space, invite_username) on conflict do nothing;
end;
$$;
create or replace function public.folio_accept_invites()
returns void language plpgsql security definer set search_path = ''
as $$
declare account_name text; account_email text;
begin
  select a.username, u.email into account_name, account_email
    from public.app_accounts a join auth.users u on u.id = a.id where a.id = auth.uid();
  if account_name is null then raise exception 'Sign in with your shared account first.'; end if;
  insert into public.folio_members(space_id, user_id, email, username, role)
    select space_id, auth.uid(), account_email, account_name, 'editor' from public.folio_account_invites
      where username_key = public.app_username_key(account_name) and lower(username) = lower(account_name)
    on conflict do nothing;
  delete from public.folio_account_invites where username_key = public.app_username_key(account_name) and lower(username) = lower(account_name);
end;
$$;
revoke all on function public.folio_invite_user(uuid, text) from public, anon;
grant execute on function public.folio_invite_user(uuid, text) to authenticated;
-- Disable the old email path rather than relying on hiding its UI.
revoke all on function public.folio_invite_member(uuid, text) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
