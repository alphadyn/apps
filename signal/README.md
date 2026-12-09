# Signal

**Live app:** [Open Signal](https://alphadyn.github.io/apps/signal/)

> Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

Signal puts Google News headlines on an interactive, single-screen world map.
Selecting a briefing headline shows its details and highlights its recognized
locations on the map. Select the arrow beside a headline to open its story in
a new tab. Selecting an unmapped headline centers the map on the
contiguous United States without assigning that location to the story. Selecting a pin displays its headline, or a list of
headlines when it represents multiple stories. Select a headline on the map to
open the story in a new tab. Opening a pin clears the previous details;
selecting a briefing headline closes any open marker
popup. Select the **Reset world view** icon beneath the zoom controls to return
to the initial map extent without changing your filters. The number on each pin
is the count of stories mentioning that location. Details include the headline,
its feed section when available, related links when supplied, and a link to read
the full article on Google News. The feed does not provide full article text.

Search the briefing by headline or place, filter by news type (including
Business / Finance, Technology and Entertainment), or show only mapped or
unmapped stories. **On the map** lists stories with a pin in the current map
view, updating as you pan and zoom; pins outside the view remain available as
you navigate. Each tab retains its own search and news-type filters; location
filters apply only to the map view. The map uses only its own filters. Topic names
reflect the feed in which an article was first captured, not an independent
classification; a story first found in Top Stories will appear under that
section even if it also appeared in another feed. Download JSON saves the
original complete capture, regardless of filters.

## Trending topics

Select the **Trending topics** tab to see up to 20 recurring names and phrases ranked by
the number of headlines in the full capture. Select a topic to filter the
trending-view briefing without changing the map. Selecting another topic replaces the current topic filter;
select the active topic again to clear it. Selecting a briefing headline in this
view opens the story in a new tab. Select **World map** to return to the map,
where selecting a story opens its details. Search, news-type
and map filters do not change the ranking.
The existing headline-based heuristic excludes publisher suffixes, counts each
term once per headline, and requires at least two matching headlines.

On GitHub Pages, use × to remove a topic from the ranking and **Removed topics**
to search for and restore removed terms. These preferences use the existing
shared Supabase `signal_removed_trends` table and browser cache. If sharing is
unavailable, the topics view reports the error and uses the browser's saved copy;
changes made offline are not shared automatically. Configure the public project
URL and key in [supabase-config.js](./supabase-config.js) and initialize the
table with [supabase-schema.sql](./supabase-schema.sql) if needed. The local
Flask app displays the ranking and allows topic filtering but does not manage
shared removed topics.

## About locations

The feeds do not supply geographic coordinates. Signal matches explicit place
names in the headline against a local gazetteer, excluding the publisher suffix.
Pins are approximate place centers, not verified event addresses; a headline
can mention more than one place, or mention a place without the story occurring
there. The gazetteer is not exhaustive and ambiguous names can still be
misidentified. Stories without a recognized place remain accessible under
**Unmapped** and in **All stories**. No default country is assigned.

The map uses Leaflet and OpenStreetMap tiles, both loaded over the network.
If the map cannot load, the briefing and article links remain available and an
error is displayed. The map provider receives tile requests as you navigate.

## GitHub Pages

The Pages app automatically loads a periodically generated Google News RSS
snapshot; **Refresh** reloads the latest available snapshot, not a live feed.
The deployment workflow runs hourly (GitHub may delay scheduled runs), on pushes
to `main`, and on manual dispatch. The snapshot includes Top Stories and eight
topic feeds, deduplicated by article URL. Its original capture time and any
failed feed sections are displayed. A build with no usable headlines fails
instead of publishing an empty snapshot.

The builder requests feeds sequentially, retries rate-limited responses, and
records sections that remain unavailable in `failed_feeds`. Browser captures
load the same-origin snapshot rather than using an RSS conversion or CORS proxy.

To preview the static page locally:

```sh
python3 build_data.py
python3 serve.py
```

Open <http://localhost:8000>. The local server supports Refresh and serves the
shared responsive styles. The builder uses Python's standard library. The
generated `news.json` is ignored by Git and regenerated during deployment.

## Local Flask app

The local app uses Python 3.10+, Flask, Playwright and its Chromium browser:

```sh
python3 -m pip install -r requirements.txt
python3 -m playwright install chromium
python3 app.py
```

Open <http://127.0.0.1:5000> and select **Capture**. The server extracts
headlines and related reads from Google News and saves `google_news.json`.
The local Google News capture does not provide topic metadata, so its news-type
filter is unavailable; search and the mapped/unmapped filters still work. The
app binds to `127.0.0.1` by default.

Google News may change its markup, and available headlines vary by region and
time. An internet connection is required. Only save content you're permitted to
download and retain, and follow Google's applicable terms.

For repository tests, install `requirements-dev.txt` and run `./run_tests.sh`
from the repository root. If the deployed page is stale, check the
[Pages workflow](../.github/workflows/deploy-pages.yml).
