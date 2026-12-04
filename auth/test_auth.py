import os
import copy
from pathlib import Path
import runpy
import subprocess
from unittest.mock import patch


def check_migration():
    module = runpy.run_path(str(Path(__file__).with_name("migrate_users.py")))
    valid_username = module["valid_username"]
    assert valid_username("tester@test.com")
    assert valid_username("Alice123")
    assert valid_username("Ab")
    assert valid_username("jane.doe")
    assert not valid_username("A")
    assert not valid_username(".Ab")
    assert not valid_username("Ab.")
    assert not valid_username("A..b")
    assert not valid_username("tester@")
    assert not valid_username("name with spaces@example.com")
    generate = module["generate_sql"]
    user = {
        "id": "00000000-0000-0000-0000-000000000001",
        "updated_at": "2026-01-01T00:00:00Z", "username": "Alice123",
        "display_name": "Alice's $migration$ profile", "approved": True,
        "already_shared": False, "photo_source": "people_profiles",
    }
    plan = {"target": "SHARED", "projects": [{"project": "SHARED", "users": [user]}]}
    sql = generate(plan)
    assert sql.startswith("-- Private administrator migration.")
    assert "Alice''s $migration$ profile" in sql
    assert "do $migration$" not in sql
    assert "update auth.identities" in sql
    assert "selected_photo" in sql and "set local standard_conforming_strings = on" in sql
    assert "where id =" in sql and "updated_at =" in sql and "\ncommit;" in sql
    assert sql.index("insert into public.app_accounts") < sql.index("update auth.users"), (
        "Enroll the reviewed profile before metadata updates invoke the account trigger"
    )
    email_plan = copy.deepcopy(plan)
    email_plan["projects"][0]["users"][0]["username"] = "tester@test.com"
    assert "'tester@test.com'" in generate(email_plan)
    requests = []

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b'{"users":[{"id":"test-id","updated_at":"2026-01-01","user_metadata":{"username":"Alice123","name":"Alice"}}]}'

    def fetch(request, timeout):
        requests.append(request)
        assert timeout == 30
        return Response()

    collect = module["inventory"]
    with patch.dict(os.environ, {"SHARED_SUPABASE_URL": "https://database.test", "SHARED_SUPABASE_SERVICE_ROLE_KEY": "private-key"}):
        with patch.dict(collect.__globals__, {"urlopen": fetch}):
            result = collect("SHARED")
    assert result["users"][0]["approved"] is False
    assert result["users"][0]["username"] == "Alice123"
    assert "private-key" not in repr(result)
    assert requests[0].full_url == "https://database.test/auth/v1/admin/users?page=1&per_page=100"
    for edit in ("external", "duplicate", "unapproved", "shared", "invalid"):
        invalid = copy.deepcopy(plan)
        candidate = invalid["projects"][0]["users"][0]
        if edit == "external":
            invalid["projects"].append({"project": "PEOPLE", "users": [candidate]})
        elif edit == "duplicate":
            duplicate = dict(candidate, id="00000000-0000-0000-0000-000000000002", username="alice123")
            invalid["projects"][0]["users"].append(duplicate)
        elif edit == "unapproved":
            candidate["approved"] = False
        elif edit == "shared":
            candidate["already_shared"] = True
        else:
            candidate["username"] = "not-valid"
        try:
            generate(invalid)
        except ValueError:
            pass
        else:
            raise AssertionError(f"Migration must reject {edit} plans")


def test_reviewed_enrollment():
    check_migration()
    root = Path(__file__).resolve().parent.parent
    schema = (root / "auth/schema.sql").read_text()
    assert "coalesce(to_jsonb(new)->>tg_argv[0], '') is distinct from shared_photo" in schema
    assert "('pulse_profiles', 'avatar_data_url')" in schema
    assert "('checkin_map_profiles', 'avatar_url')" in schema
    assert "('people_profiles', 'avatar_url')" in schema
    assert "update public.app_accounts set display_name = display_name" in schema
    admin = (root / "auth/admin.sql").read_text()
    listing = admin.split("if operation='list' then", 1)[1].split("  end if;", 1)[0]
    assert "jsonb_agg(to_jsonb(a)" in listing
    assert "from public.app_accounts a" in listing
    subprocess.run(
        ["node", "--input-type=module", "-e", """
import assert from 'node:assert/strict';
import { includeAccountPhotos } from './api/auth-admin.js';

const config = { url: 'https://example.test', serviceKey: 'service', publicKey: 'public' };
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
let calls = [];
globalThis.fetch = async (url, options) => {
  calls.push({ url, options });
  const parsed = new URL(url);
  const ids = parsed.searchParams.get('id').slice(4, -1).split(',');
  return new Response(JSON.stringify(ids.map((value, i) => ({ id: value, photo_url: i ? '' : 'data:image/png;base64,photo' }))));
};
const users = Array.from({ length: 51 }, (_, n) => ({ id: id(n) }));
users.push({ id: id(99), photo_url: 'already-present' });
await includeAccountPhotos(config, users);
assert.equal(calls.length, 2);
assert.equal(users[0].photo_url, 'data:image/png;base64,photo');
assert.equal(users[1].photo_url, '');
assert.equal(users[50].photo_url, 'data:image/png;base64,photo');
assert.equal(users[51].photo_url, 'already-present');
assert.equal(calls[0].options.headers.apikey, 'service');
assert.equal(new URL(calls[0].url).searchParams.get('limit'), '50');
calls = [];
await includeAccountPhotos(config, [{ id: id(1), photo_url: '' }]);
assert.equal(calls.length, 0);
globalThis.fetch = async () => new Response('[]');
await assert.rejects(includeAccountPhotos(config, [{ id: id(1) }]), /Could not load account photos/);
globalThis.fetch = async () => new Response('{"code":"unexpected"}', { status: 500 });
await assert.rejects(includeAccountPhotos(config, [{ id: id(1) }]), /account service/);
"""],
        cwd=root,
        check=True,
    )
