#!/usr/bin/env python3
"""Serve Signal locally and save removed trending terms to removed_trends.json."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import sys
import threading

ROOT = Path(__file__).resolve().parent
REMOVED_FILE = ROOT / "removed_trends.json"
MAX_BODY = 1_000_000
refresh_lock = threading.Lock()
refresh_state = {"status": "idle", "message": "Ready to refresh headlines."}


def run_refresh():
    try:
        with refresh_lock:
            refresh_state.update(status="running", message="Refreshing Google News headlines…")
        result = subprocess.run(
            [sys.executable, str(ROOT / "build_data.py")],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            timeout=180,
        )
        if result.returncode:
            raise RuntimeError((result.stderr or result.stdout or "Snapshot build failed.").strip())
        with refresh_lock:
            refresh_state.update(status="complete", message=(result.stdout or "Headlines refreshed.").strip())
    except Exception as error:
        with refresh_lock:
            refresh_state.update(status="error", message=str(error))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def translate_path(self, path):
        if path.split("?")[0] == "/assets/responsive.css":
            return str(ROOT.parent / "assets" / "responsive.css")
        return super().translate_path(path)

    def end_headers(self):
        if self.path.split("?")[0] == "/removed_trends.json":
            self.send_header("X-Signal-Preferences-Writable", "true")
        super().end_headers()

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/refresh/status":
            with refresh_lock:
                return self.send_json(200, refresh_state.copy())
        return super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/api/refresh":
            return self.send_error(404)
        with refresh_lock:
            if refresh_state["status"] == "running":
                return self.send_json(409, {"error": "A refresh is already running."})
            refresh_state.update(status="running", message="Refreshing Google News headlines…")
        threading.Thread(target=run_refresh, daemon=True).start()
        return self.send_json(202, {"status": "running"})

    def do_PUT(self):
        if self.path.split("?")[0] != "/removed_trends.json":
            return self.send_error(404)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_BODY:
                raise ValueError("bad length")
            removed = json.loads(self.rfile.read(length))["removed"]
            if not isinstance(removed, list) or not all(isinstance(t, str) for t in removed):
                raise ValueError("bad payload")
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        REMOVED_FILE.write_text(json.dumps({"removed": sorted(set(removed), key=str.casefold)}, indent=2) + "\n", encoding="utf-8")
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    print("Signal: http://127.0.0.1:8000")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
