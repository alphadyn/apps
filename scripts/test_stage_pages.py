from pathlib import Path
import os
import re
from unittest.mock import patch

from scripts.stage_pages import stage


def test_staging_excludes_runtime_files_and_keeps_app_assets(tmp_path):
    source, output = tmp_path / "source", tmp_path / "public"
    expected = {"index.html", "assets/responsive.css", "assets/brand/alphadyn-signika-mark.svg", "assets/brand/social-preview.png", "folio/index.html", "folio/app.js", "folio/styles.css", "folio/api/metadata.json", "auth/admin.html", "auth/admin.css", "auth/admin.js", "auth/README.md", "DEPLOYMENT.md"}
    excluded = {
        ".env", ".env.production", ".git/config", ".vscode/tasks.json",
        "nexus/cms_database.db", "nexus/cms_database.db-wal", "nexus/cms_database.db-shm",
        "elsewhere/private.sqlite3", "elsewhere/private.sqlite3-wal",
        "folio/tests/workspace.test.js", "folio/check-workspace.js", "folio/test_workspace.js",
        "api/events.js", "scripts/stage_pages.py",
        "api/nested/handler.js",
        "test_app.py", "run_tests.sh", "node_modules/dependency/index.js",
        ".pytest_cache/state", "app/__pycache__/module.pyc", "private.key",
        "auth/admin.sql", "auth/bootstrap-admin.sql", "folio/supabase-schema.sql",
    }
    for relative in expected | excluded:
        path = source / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(relative)
    (source / "linked-secret.txt").symlink_to(source / ".env")
    (source / "linked-directory").symlink_to(source / "folio", target_is_directory=True)
    scanned = []
    scandir = os.scandir

    def tracked_scandir(path):
        scanned.append(Path(path))
        return scandir(path)

    with patch("os.scandir", side_effect=tracked_scandir):
        assert stage(source, output) == len(expected)
    assert source / "node_modules" not in scanned
    assert source / ".git" not in scanned
    assert source / "api" not in scanned
    assert source / "folio/tests" not in scanned
    assert source / "folio/api" in scanned
    assert source / "linked-directory" not in scanned
    assert {str(path.relative_to(output)) for path in output.rglob("*") if path.is_file()} == expected

    def unreadable_scandir(path):
        if Path(path) == source / "folio":
            raise PermissionError("Cannot read included directory")
        return scandir(path)

    with patch("os.scandir", side_effect=unreadable_scandir):
        try:
            stage(source, tmp_path / "unreadable-output")
        except PermissionError as error:
            assert "included directory" in str(error)
        else:
            raise AssertionError("Unreadable included directories must fail staging")

    try:
        stage(source, source / "public")
    except ValueError as error:
        assert "outside" in str(error)
    else:
        raise AssertionError("Nested staging must be rejected")
    try:
        stage(source, output)
    except ValueError as error:
        assert "empty" in str(error)
    else:
        raise AssertionError("Existing output must not be overwritten")

    root = Path(__file__).resolve().parents[1]
    html = (root / "folio/index.html").read_text()
    ids = re.findall(r'\bid="([^"]+)"', html)
    assert len(ids) == len(set(ids)), "Folio has duplicate HTML IDs"
    js = (root / "folio/app.js").read_text()
    assert set(re.findall(r'\$\("([^"]+)"\)', js)) <= set(ids)
    for asset in re.findall(r'(?:src|href)="([^"]+\.(?:js|css|svg))"', html):
        assert (root / "folio" / asset).is_file()

    for page in ["index.html", "share-preview.html"]:
        content = (root / page).read_text()
        for asset in re.findall(r'(?:src|href|content)="((?:https://alphadyn.github.io/apps/)?assets/brand/[^"]+)"', content):
            relative = asset.removeprefix("https://alphadyn.github.io/apps/").split("?", 1)[0]
            assert (root / relative).is_file(), f"{page} references missing brand asset: {relative}"
    assert not list(root.glob("alphadyn-signika-*")), "Shared branding belongs in assets/brand"
    assert not (root / "social-preview.png").exists(), "Portfolio preview belongs in assets/brand"

    entries = [root / "index.html", *root.glob("*/index.html")]
    for entry in entries:
        content = entry.read_text()
        assert re.search(r'<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1(?:\.0)?(?:,|")', content), entry
        styles = re.findall(r'<link[^>]+href="([^"]+\.css)"', content)
        assert styles[-1].endswith("assets/responsive.css"), entry
        assert (entry.parent / styles[-1]).is_file(), entry
    responsive = (root / "assets/responsive.css").read_text()
    assert "min-height: 44px" in responsive
    assert "font-size: 16px" in responsive
    assert ":not([data-scaled-control])" in responsive
    assert "button.dataset.scaledControl" in (root / "market-map/app.js").read_text()

    admin = (root / "auth/admin.html").read_text()
    admin_ids = re.findall(r'\bid="([^"]+)"', admin)
    assert len(admin_ids) == len(set(admin_ids)), "Administration has duplicate HTML IDs"
    admin_js = (root / "auth/admin.js").read_text()
    assert set(re.findall(r"\$\('#([^']+)'\)", admin_js)) <= set(admin_ids)
    for asset in re.findall(r'(?:src|href)="([^"]+\.(?:js|css))"', admin):
        assert (root / "auth" / asset).is_file()
    account = (root / "auth/index.html").read_text()
    account_ids = re.findall(r'\bid="([^"]+)"', account)
    assert len(account_ids) == len(set(account_ids)), "Account screen has duplicate HTML IDs"
    account_js = (root / "auth/page.js").read_text()
    assert set(re.findall(r"\$\('#([\w-]+)'\)", account_js)) <= set(account_ids)
    account_apps = {"experiences", "folio", "people", "pulse", "weight-tracker"}
    for entry in root.glob("*/index.html"):
        if entry.parent.name == "auth":
            continue
        content = entry.read_text()
        integrated = entry.parent.name in account_apps
        assert ('src="../auth/client.js"' in content) == integrated, entry
        assert ('src="../auth/widget.js"' in content) == integrated, entry
