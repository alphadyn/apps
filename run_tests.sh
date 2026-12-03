#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

python3 - <<'PY'
import ast
from collections import Counter
import os
from pathlib import Path
import re

counts = Counter()
for directory, dirs, files in os.walk('.'):
    dirs[:] = [name for name in dirs if name not in {'.git', '.venv', 'venv', 'node_modules', '__pycache__', '.pytest_cache'}]
    for name in files:
        path = Path(directory) / name
        parts = path.parts
        project = parts[0] if len(parts) > 1 else '(root)'
        if name.endswith('.py') and (name.startswith('test_') or name.endswith('_test.py')):
            tree = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith('test_'):
                    if any('parametrize' in ast.unparse(decorator) for decorator in node.decorator_list):
                        raise SystemExit(f'{path}: parametrized tests can exceed the two-test limit; group checks instead')
                    counts[project] += 1
        elif path.suffix in {'.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx'} and (
                'tests' in parts or re.search(r'\.(?:test|spec)\.', name) or name.startswith(('test_', 'check-'))):
            raise SystemExit(f'{path}: JavaScript and Node tests are not allowed')
        elif path.suffix == '.sql' and 'tests' in parts:
            raise SystemExit(f'{path}: SQL test suites are not allowed')
excess = {project: count for project, count in counts.items() if count > 2}
if excess:
    raise SystemExit('Projects exceed two tests: ' + ', '.join(f'{project} ({count})' for project, count in sorted(excess.items())))
total = sum(counts.values())
if total > 5:
    raise SystemExit(f'Repository has {total} tests; the maximum is 5')
print(f'Total tests: {total}/5 (' + ', '.join(f'{project} {count}/2' for project, count in sorted(counts.items())) + ')')
PY

python3 -m pytest "$@"
