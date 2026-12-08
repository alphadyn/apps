import json
from datetime import datetime, timezone

import importlib.util
from pathlib import Path
import sys

_spec = importlib.util.spec_from_file_location("app", str(Path(__file__).with_name("app.py")))
_app = importlib.util.module_from_spec(_spec)
sys.modules["app"] = _app
_spec.loader.exec_module(_app)
app = _app.app
extract_news_items = _app.extract_news_items
format_capture_json = _app.format_capture_json
save_news_json = _app.save_news_json


def check_static_preview_styles():
    root = Path(__file__).resolve().parent
    html = (root / "index.html").read_text(encoding="utf-8")
    assert 'href="../assets/responsive.css"' in html
    spec = importlib.util.spec_from_file_location("signal_serve", str(root / "serve.py"))
    server = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(server)
    handler = server.Handler.__new__(server.Handler)
    handler.directory = str(root)
    assert Path(handler.translate_path("/assets/responsive.css?v=1")) == root.parent / "assets" / "responsive.css"
    assert Path(handler.translate_path("/assets/favicon.svg")) == root / "assets" / "favicon.svg"


def check_web_home_and_capture_status_routes():
    client = app.test_client()

    page = client.get("/")
    status = client.get("/api/status")

    assert page.status_code == 200
    assert b"Headlines" in page.data
    assert b'href="/assets/responsive.css"' in page.data
    assert b'id="map"' in page.data
    assert b'id="category"' in page.data
    assert b'id="topics-tab"' in page.data
    assert b'id="topics-panel"' in page.data
    assert b'/static/trends.js' in page.data
    assert b'data-source="local"' in page.data
    for path in ("/static/map.js", "/static/map.css", "/static/locations.js"):
        assert client.get(path).status_code == 200
    with client.get("/assets/responsive.css") as styles:
        assert styles.status_code == 200
        assert styles.mimetype == "text/css"
        assert styles.data == (Path(__file__).resolve().parents[1] / "assets/responsive.css").read_bytes()
    assert status.status_code == 200
    assert status.json["status"] in {"idle", "running", "complete", "error"}
    assert isinstance(status.json["news"], list)


def check_extract_news_items_normalizes_links_and_deduplicates():
    records = [
        {
            "title": "  Main   headline ",
            "url": "/articles/main?story=1",
            "subtitles": [
                {"title": " Related story ", "url": "/articles/related"},
                {"title": "Related story", "url": "/articles/related"},
                {"title": "", "url": "/articles/empty"},
            ],
        },
        {"title": "Main headline", "url": "/articles/main?story=1", "subtitles": []},
        {"title": "No link", "url": "", "subtitles": []},
    ]

    items = extract_news_items(records, "https://news.google.com/home")

    assert items == [
        {
            "header_title": "Main headline",
            "header_url": "https://news.google.com/articles/main?story=1",
            "subtitles": [
                {
                    "title": "Related story",
                    "url": "https://news.google.com/articles/related",
                }
            ],
        }
    ]


def check_format_capture_json_is_structured_and_preserves_unicode():
    captured_at = datetime(2025, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    news = [{"header_title": "Café news", "header_url": "https://example.com", "subtitles": []}]

    result = format_capture_json(news, "https://news.google.com/", captured_at)
    document = json.loads(result)

    assert document == {
        "source_url": "https://news.google.com/",
        "captured_at_utc": "2025-01-02T03:04:05+00:00",
        "news": news,
    }
    assert "Café news" in result


def check_save_news_json_creates_parent_and_writes_text_file(tmp_path):
    destination = tmp_path / "captures" / "google_news.txt"
    news = [{"header_title": "Headline", "header_url": "https://example.com/story", "subtitles": []}]

    saved_path = save_news_json(news, "https://news.google.com/", destination)

    assert saved_path == destination.resolve()
    assert json.loads(destination.read_text(encoding="utf-8"))["news"] == news


def test_news_capture_and_persistence(tmp_path):
    check_static_preview_styles()
    check_web_home_and_capture_status_routes()
    check_extract_news_items_normalizes_links_and_deduplicates()
    check_format_capture_json_is_structured_and_preserves_unicode()
    check_save_news_json_creates_parent_and_writes_text_file(tmp_path)
