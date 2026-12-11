"""Stage only deployable portfolio assets, never local runtime state."""

import argparse
import os
from pathlib import Path
import shutil


EXCLUDED_DIRS = {
    ".git", ".github", ".vscode", ".venv", "venv", "node_modules",
    "__pycache__", ".pytest_cache", "tests",
}
EXCLUDED_SUFFIXES = {".py", ".pyc", ".sh", ".sql", ".db", ".sqlite", ".sqlite3", ".pem", ".key"}
EXCLUDED_FILES = {"package.json", "package-lock.json", "pytest.ini", "requirements-dev.txt"}


def stage(source: Path, destination: Path) -> int:
    source, destination = source.resolve(), destination.resolve()
    if not source.is_dir():
        raise ValueError("The source must be an existing directory")
    if destination == source or source in destination.parents:
        raise ValueError("The staging destination must be outside the source tree")
    if destination.exists() and any(destination.iterdir()):
        raise ValueError("The staging destination must be empty")
    count = 0
    def raise_walk_error(error):
        raise error

    for directory, dirs, files in os.walk(source, topdown=True, onerror=raise_walk_error, followlinks=False):
        root = Path(directory)
        dirs[:] = sorted(name for name in dirs
                         if not name.startswith(".") and name not in EXCLUDED_DIRS
                         and not (root == source and name == "api")
                         and not (root / name).is_symlink())
        for name in sorted(files):
            path = root / name
            if (path.is_symlink() or not path.is_file()
                    or name.startswith(".") or name in EXCLUDED_FILES
                    or path.suffix in EXCLUDED_SUFFIXES
                    or name.endswith((".db-wal", ".db-shm", ".sqlite-wal", ".sqlite-shm", ".sqlite3-wal", ".sqlite3-shm"))
                    or ".test." in name or ".spec." in name
                    or name.startswith(("test_", "requirements"))
                    or (path.suffix in {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx"}
                        and name.startswith("check-"))):
                continue
            target = destination / path.relative_to(source)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
            count += 1
    if not (destination / "index.html").is_file():
        raise ValueError("The staged site has no index.html")
    return count


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print(f"Staged {stage(args.source, args.destination)} public files")
