"""Inventory legacy identities and generate reviewed, transactional SSO SQL."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from uuid import UUID


def username_key(value):
    return hashlib.sha256(value.lower().encode()).hexdigest()


def valid_username(value):
    return isinstance(value, str) and (
        re.fullmatch(r"[A-Za-z0-9]([A-Za-z0-9]|\.[A-Za-z0-9])+", value) is not None
        or (len(value) <= 254 and re.fullmatch(
            r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", value
        ) is not None)
    )


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def write_private(path, value):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        stream.write(value)


def inventory(project):
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", project):
        raise ValueError("Project names must be uppercase environment-variable prefixes.")
    url = os.environ[f"{project}_SUPABASE_URL"].rstrip("/")
    key = os.environ[f"{project}_SUPABASE_SERVICE_ROLE_KEY"]
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.path or parsed.query or parsed.fragment or parsed.username:
        raise ValueError("Use an HTTPS Supabase origin without a path or credentials.")

    def get(path):
        request = Request(url + path, headers={"apikey": key, "Authorization": f"Bearer {key}"})
        try:
            with urlopen(request, timeout=30) as response:
                return json.load(response)
        except HTTPError as error:
            raise RuntimeError(f"{project}: inventory request failed (HTTP {error.code}); no credentials were written.") from None

    users = []
    page = 1
    while True:
        batch = get(f"/auth/v1/admin/users?page={page}&per_page=100")["users"]
        for user in batch:
            metadata = user.get("user_metadata") or {}
            candidate = metadata.get("username", "")
            users.append({
                "id": user["id"],
                "updated_at": user["updated_at"],
                "already_shared": (user.get("app_metadata") or {}).get("universal_account") is True,
                "username": candidate if valid_username(candidate) else "",
                "display_name": str(metadata.get("name") or metadata.get("display_name") or "")[:80],
                "photo_source": "",
                "approved": False,
            })
        if len(batch) < 100:
            break
        page += 1
    return {"project": project, "url": url, "users": users}


def generate_sql(plan):
    delimiter = "$migration$"
    while delimiter in json.dumps(plan):
        delimiter = "$m" + hashlib.sha256(delimiter.encode()).hexdigest() + "$"
    target = plan["target"]
    projects = plan["projects"]
    names = [project["project"] for project in projects]
    if len(set(names)) != len(names) or target not in names:
        raise ValueError("Inventory requires unique projects and an existing target.")
    statements = [
        "-- Private administrator migration. Back up first; review before execution.",
        "-- Run only in the target project's SQL editor after auth/schema.sql.",
        "begin;",
        "set local standard_conforming_strings = on;",
        "lock table auth.users, public.app_accounts in share row exclusive mode;",
    ]
    seen_ids = set()
    seen_names = set()
    count = 0
    for project in projects:
        for user in project["users"]:
            if user.get("approved") is not True:
                continue
            if project["project"] != target:
                raise ValueError("Cross-project identity approved: migrate Auth, app rows and files first, then take a new target inventory. UUID equality alone is not ownership proof.")
            if user.get("already_shared"):
                raise ValueError("Already-shared accounts must not be re-enrolled or renamed.")
            identity = str(UUID(user["id"]))
            username = user["username"]
            display_name = user["display_name"]
            photo_source = user.get("photo_source", "")
            if photo_source not in ("", "pulse_profiles", "checkin_map_profiles", "people_profiles"):
                raise ValueError(f"{identity}: photo_source must name a supported app profile table.")
            if not valid_username(username):
                raise ValueError(f"{identity}: choose a valid username or email address.")
            if not isinstance(display_name, str) or len(display_name) > 80:
                raise ValueError(f"{identity}: display name must be at most 80 characters.")
            if identity in seen_ids or username_key(username) in seen_names:
                raise ValueError("Duplicate approved identity or case-insensitive username; no automatic merges are allowed.")
            seen_ids.add(identity)
            seen_names.add(username_key(username))
            account_id = literal(identity)
            updated = literal(user["updated_at"])
            name = literal(username)
            display = literal(display_name)
            email = literal(f"sso-{username_key(username)}@accounts.invalid")
            statements.extend([
                f"do {delimiter}",
                "declare existing_photo text; selected_photo text := ''; app_table text; photo_column text;",
                "begin",
                f"  if not exists (select 1 from auth.users where id = {account_id}::uuid and updated_at = {updated}::timestamptz) then",
                "    raise exception 'Identity changed since inventory; take a new inventory';",
                "  end if;",
                f"  if not exists (select 1 from auth.users where id = {account_id}::uuid and coalesce(encrypted_password, '') <> '')",
                f"    or not exists (select 1 from auth.identities where user_id = {account_id}::uuid and provider = 'email') then",
                "    raise exception 'Set an ownership-verified password/email-provider identity through Supabase Admin tooling before enrollment';",
                "  end if;",
                f"  if exists (select 1 from public.app_accounts where id = {account_id}::uuid) then",
                "    raise exception 'Identity already enrolled';",
                "  end if;",
                "  for app_table, photo_column in select * from (values",
                "    ('pulse_profiles', 'avatar_data_url'), ('checkin_map_profiles', 'avatar_url'), ('people_profiles', 'avatar_url')",
                "  ) as profiles(table_name, column_name) loop",
                "    if to_regclass('public.' || app_table) is not null then",
                "      execute format('select %I from public.%I where id = $1', photo_column, app_table)",
                f"        into existing_photo using {account_id}::uuid;",
                f"      if app_table = {literal(photo_source)} then selected_photo := coalesce(existing_photo, ''); end if;",
                f"      if coalesce(existing_photo, '') <> '' and {literal(photo_source)} = '' then",
                "        raise exception 'Choose photo_source in the reviewed plan to preserve an existing profile photo';",
                "      end if;",
                "    end if;",
                "  end loop;",
                f"  if {literal(photo_source)} <> '' and selected_photo = '' then",
                "    raise exception 'Chosen photo source is empty or missing';",
                "  end if;",
                "  if selected_photo <> '' and (length(selected_photo) > 350000 or selected_photo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$') then",
                "    raise exception 'Convert the chosen legacy photo to a supported shared data URL first';",
                "  end if;",
                "  if selected_photo <> '' and octet_length(decode(split_part(selected_photo, ',', 2), 'base64')) > 256000 then",
                "    raise exception 'Shared profile photos must not exceed 250 KiB';",
                "  end if;",
                "  insert into public.app_accounts(id, username, display_name, photo_url)",
                f"    values ({account_id}::uuid, {name}, {display}, selected_photo);",
                f"  update auth.users set email = {email}, email_confirmed_at = coalesce(email_confirmed_at, now()),",
                "    raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{\"universal_account\":true}'::jsonb,",
                f"    raw_user_meta_data = coalesce(raw_user_meta_data, '{{}}'::jsonb) || jsonb_build_object('username', {name}),",
                f"    updated_at = now() where id = {account_id}::uuid;",
                f"  update auth.identities set identity_data = identity_data || jsonb_build_object('email', {email}, 'email_verified', true),",
                f"    updated_at = now() where user_id = {account_id}::uuid and provider = 'email';",
                "end;",
                f"{delimiter};",
            ])
            count += 1
    if not count:
        raise ValueError("No approved target identities. Review the inventory and explicitly approve accounts first.")
    statements.extend(["commit;", f"-- Enrolled identities: {count}. Reapply auth/folio.sql afterward."])
    return "\n".join(statements) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collect = commands.add_parser("inventory")
    collect.add_argument("--project", action="append", required=True)
    collect.add_argument("--target", required=True)
    collect.add_argument("--output", required=True)
    sql = commands.add_parser("sql")
    sql.add_argument("--plan", required=True)
    sql.add_argument("--output", required=True)
    args = parser.parse_args()
    if args.command == "inventory":
        if args.target not in args.project or len(set(args.project)) != len(args.project):
            raise ValueError("Specify each project once, including the target.")
        data = {"target": args.target, "projects": [inventory(name) for name in args.project]}
        write_private(args.output, json.dumps(data, indent=2) + "\n")
        print("Read-only inventory saved. Review privately; no accounts were modified.")
    else:
        write_private(args.output, generate_sql(json.loads(Path(args.plan).read_text())))
        print("Reviewed SQL saved, not executed. Confirm target, backups and app-data migration before applying.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, RuntimeError) as error:
        print(f"Migration stopped: {error}", file=sys.stderr)
        sys.exit(1)
