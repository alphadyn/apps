import os
import copy
from pathlib import Path
import runpy
import shutil
import subprocess
from unittest.mock import patch


def check_migration():
    module = runpy.run_path(str(Path(__file__).with_name("migrate_users.py")))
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


def test_shared_authentication():
    root = Path(__file__).resolve().parents[1]
    node = os.environ.get("NODE_BINARY") or shutil.which("node")
    assert node, "Shared authentication tests require Node.js 22+ (or NODE_BINARY)."
    result = subprocess.run(
        [node, str(root / "auth/tests/check-auth.mjs")],
        cwd=root, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
