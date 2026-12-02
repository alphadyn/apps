# Alphadyn AI Apps and Experiments

[Explore the live app catalog](https://alphadyn.github.io/apps/) · [View this repository on GitHub](https://github.com/alphadyn/apps)

This repository is a portfolio-style collection of **20 active, independent projects**: interactive demos, data visualizations, browser apps, and Python utilities. Every project is designed to be explored on its own, with its own README and a live GitHub Pages entry whenever applicable. The collection intentionally mixes dependency-free static experiences with apps that use Supabase, Flask, or Vercel APIs.

The [landing page](index.html) is the visual launch point for the portfolio. It highlights four featured projects and provides an alphabetical catalog of all 20 apps and experiments, each with a short summary, category, icon, and launch link. Project pages link back to this repository and its catalog documentation.

Shared portfolio brand assets live in [assets/brand/](assets/brand/): Signika marks and wordmarks (SVG/PNG), the Apps wordmark SVG, and the portfolio social-preview PNG. App-specific icons and artwork stay with their respective projects.

The social link-preview image is generated from those SVGs with `python3 -m scripts.generate_social_preview` (requires Pillow and resvg-py, installable with `python3 -m pip install Pillow resvg-py`). The generator writes `assets/brand/social-preview.png`. After changing the image, update the version in the landing page's Open Graph and Twitter image URLs, [share preview](share-preview.html), and [Nexus share fallback](api/nexus-share.js) to encourage cache refreshes; preview caching is controlled by each sharing platform.

App header brand and icon controls are app-specific: some reload or return to an entry page, some reset a view, and some are decorative. Each application README documents its behavior.

Deployment configuration and host-specific setup are documented in [DEPLOYMENT.md](DEPLOYMENT.md).

## Desktop and mobile layouts

The landing page and all app entry points load [assets/responsive.css](assets/responsive.css)
after their app styles. Each app keeps its own desktop layout and mobile navigation.
The shared rules provide 44px button targets on narrow screens/touch devices and
16px text-entry controls to avoid focus zoom on mobile Safari. Small-screen
tables remain locally scrollable rather than squeezing their columns or hiding data.

Controls whose dimensions encode data (such as market treemap tiles) declare
`data-scaled-control` to retain their computed geometry. SVG editing controls
retain their app-specific sizing and gesture handling. File inputs, checkboxes,
radio buttons and range sliders retain native sizing; give them appropriately
sized labels or enclosing controls instead. The shared account control supports
safe-area insets, bounded long names/messages, and keyboard focus.

When adding an app, include the shared stylesheet after app-specific styles.
Check at 320px, 375px, 768px and 1440px widths, with touch input and landscape
orientation, including dialogs and expanded navigation. Avoid hiding page overflow
to conceal an oversized layout; constrain the responsible grid/flex child or use
a local scroll container for wide content.

## Shared sign-in

The landing page and the apps that already had user accounts (Folio, People,
Pulse, Experiences and Weight Tracker) share one unobtrusive Alphadyn account
control on GitHub Pages. Account-free apps do not load or use
SSO, show an account control, or access the shared profile.
Use a case-insensitive alphanumeric username (at least three characters) or an
email address. Email usernames are public and are not verified. Shared
profiles include a name and optional photo; apps retain their own permissions
and additional data. Existing authentication forms call the same service.
Weight Tracker still requires a local journal password for encryption.

See [shared account setup and migration](auth/README.md) before deployment.
Existing identities are not automatically merged. GitHub Pages uses the
repository-root Vercel account API; both deployments must be updated for sign-in
to work. Other static previews cannot use this connection.

## Top apps

1. [Market Map](market-map/) — See the S&P 500 in one market-cap-weighted treemap, colored by implied DCF upside and downside
2. [Fund Map](fund-map/) — Explore index funds and ETFs sized by reported net assets, with illustrative holdings-based DCF estimates where available
3. [Weight Tracker](weight-tracker/) — Track daily weight with averaged check-ins, date filters, chart exports, and private encrypted JSON backups
4. [Daily Brief](daily-brief/) — Get a concise, headline-based news overview from Google News, Reuters, CNN, BBC, Bloomberg, and CNBC

## App catalog

Projects are listed alphabetically, matching the catalog on the landing page. See each project's README for the behavior of its header brand or app icon.

- [Atlas Store](atlas-store/) ([Open app](https://alphadyn.github.io/apps/atlas-store/)) — Storefront mockup with catalog, cart, and checkout flow.
- [Contact Card Generator](contact-card-generator/) ([Open app](https://alphadyn.github.io/apps/contact-card-generator/)) — Create vCard contact files and QR codes with optional profile photos.
- [Daily Brief](daily-brief/) ([Open app](https://alphadyn.github.io/apps/daily-brief/)) — A concise daily overview that groups headlines from Google News, Reuters, CNN, BBC, Bloomberg, and CNBC.
- [Earth Explorer](earth-explorer/) ([Open app](https://alphadyn.github.io/apps/earth-explorer/)) — Refined dark 3D atlas with CARTO/OpenStreetMap street tiles, city and landmark search, coordinate inspection, country overlays, and great-circle distance measurement.
- [Experiences](experiences/) ([Open app](https://alphadyn.github.io/apps/experiences/)) — Supabase-backed journal with trips, shareable Experience collections, Event maps, precise location picking, and media carousels.
- [Folio](folio/) ([Setup guide](folio/README.md)) — Invitation-only collaborative desktop, rich-text documents, plain text, SVG and raster image editing, and conflict-safe saves with Supabase Auth and a CMS publishing workflow.
- [Forma](forma/) ([Open app](https://alphadyn.github.io/apps/forma/)) — Browser-based home concept studio with 17 space types, right-angle and shared-wall resizing, directly selectable doors and windows, 2D floor plans, whole-property 3D views, local saving, and SVG/JSON export. No account needed.
- [Fractals](fractals/) ([Open app](https://alphadyn.github.io/apps/fractals/)) — Interactive fractal visualizer.
- [Fund Map](fund-map/) ([Open app](https://alphadyn.github.io/apps/fund-map/)) — Explore selected funds sized by reported net assets, with illustrative holdings-based DCF estimates where available.
- [Lexhaven Legal Docketing](lexhaven-legal-docketing/) ([Open app](https://alphadyn.github.io/apps/lexhaven-legal-docketing/)) — Matter and deadline tracking app.
- [Market Insights](market-insights/) ([Open app](https://alphadyn.github.io/apps/market-insights/)) — Screen S&P 500 stocks and selected funds with valuation and earnings bounds, ten performance periods, sortable results, and interactive price-history charts.
- [Market Map](market-map/) ([Open app](https://alphadyn.github.io/apps/market-map/)) — View every S&P 500 company in a viewport-filling market-cap treemap colored by implied DCF upside or downside.
- [Meetings](meetings/) ([Open app](https://alphadyn.github.io/apps/meetings/)) — Encrypted WebRTC meetings with chat, file sharing, fullscreen mode, and responsive mobile controls.
- [Nexus](nexus/) ([Open app](https://alphadyn.github.io/apps/nexus/)) — Media workspace with browser UI, sample media, filtering, metadata editing, and optional Supabase persistence.
- [People](people/) ([Open app](https://alphadyn.github.io/apps/people/)) — Professional profiles, resume/CV, galleries, people search, public communities, and private messaging with optional email and SMS handoff.
- [Photo Gallery](photo-gallery/) ([Open app](https://alphadyn.github.io/apps/photo-gallery/)) — Responsive gallery app.
- [Pulse](pulse/) ([Open app](https://alphadyn.github.io/apps/pulse/)) — Supabase-backed social news with tagged posts, media attachments, voting, threaded comments, public profiles, and Admin moderation.
- [Signal](signal/) ([Open app](https://alphadyn.github.io/apps/signal/)) — Google News snapshot reader with ranked trending names and phrases, shared removed-keyword preferences, search, and JSON export.
- [Vault](vault/) ([Open app](https://alphadyn.github.io/apps/vault/)) — Browser-based file and folder encryption; all processing stays on-device.
- [Weight Tracker](weight-tracker/) ([Open app](https://alphadyn.github.io/apps/weight-tracker/)) — Private daily weight journal with pounds/kilograms, daily means, date filtering, JSON/CSV/SVG/PNG chart exports, and encrypted account storage with JSON backup/import. See the [guide](weight-tracker/README.md).

## Quick start

Most projects are static sites. To preview the catalog and open its project links locally, start a server from the repository root:

```bash
python3 -m http.server 8000
```

Then visit <http://localhost:8000/> for the catalog, or open a project path such as <http://localhost:8000/market-map/>. Some apps need additional setup or generated data; see their project-specific guides below and the [deployment notes](DEPLOYMENT.md).

### Nexus

[Nexus](nexus/) is currently a static browser app. Serve the repository or the project folder, then open `nexus/index.html`. Configure `nexus/supabase-config.js` when persistence is needed; the built-in Samples action is available without a configured backend.

```bash
python3 -m http.server 8000
```

Then visit <http://localhost:8000/nexus/>.

### Contact Card Generator, Pulse, Signal, and Daily Brief

- [Contact Card Generator](contact-card-generator/README.md) is a static utility with browser-side contact generation and a CDN-hosted QR library. Serve `contact-card-generator/`; no account or database is needed.
- [Pulse](pulse/README.md) uses Supabase Auth, namespaced tables, RLS policies, and optional attachment Storage. Follow its setup guide before using a new project; the initial schema is destructive on rerun, so existing installations should use the documented migrations.
- [Signal](signal/README.md) loads a generated RSS snapshot. Run `python3 signal/build_data.py` before a local preview. Its shared removed-keyword list uses a public-edit Supabase table configured separately from the snapshot; the local Flask capture is a separate interface.
- [Daily Brief](daily-brief/README.md) reads live feeds through the repository-root Vercel API and generates a short overview from headlines. The summary does not use article text or a generative AI service.

### Market Insights

[Market Insights](market-insights/) is a static page backed by a generated `data.json` snapshot plus per-security `history/*.json` files (gitignored, built at deploy time). Filter by valuation, earnings, and performance, then sort the matching securities. Install build dependencies and generate the data before serving:

```bash
python3 -m pip install -r market-insights/requirements-build.txt
python3 market-insights/build_data.py
cd market-insights && python3 -m http.server 8000
```

See [market-insights/README.md](market-insights/README.md) for data sources and methodology.

### Python utilities

Run utility scripts from the repo root or from the project folder as needed:

```bash
python3 -m pip install -r signal/requirements.txt
python3 -m playwright install chromium
python3 signal/app.py
```

Signal runs as a local web app. After starting it, open <http://127.0.0.1:5000> to capture and search headlines, then download the structured JSON results.

## Testing

This repo includes a small Python test suite for application utilities and generated pages. Install the dev dependencies and run the suite:

```bash
python3 -m pip install -r requirements-dev.txt
./run_tests.sh
```

The wrapper enforces a repository-wide maximum of 10 test suites, with no more than two per top-level project: six Python tests, three local browser suites and one rollback-only database suite. It runs the Python tests; browser and SQL suites run separately as described by their app. Each browser `.test.js` file exports one `run...Tests` function and uses only local modules. Node tests and CDN-dependent test suites have been removed. The count includes SQL files in test directories and rejects Node test scripts there. Python parametrized tests are not supported by this limit.

The pytest configuration is defined in [pytest.ini](pytest.ini).

## GitHub Pages updates

The [Pages workflow](.github/workflows/deploy-pages.yml) publishes on pushes to `main`, hourly, and on manual dispatch. Set Pages Source to **GitHub Actions**. It generates market/news snapshots and share-preview pages before publication; a failed test or build can leave the previous deployment live.

Pulse posts and Signal removed keywords are stored in Supabase, independently of Pages publication. Pulse's generated share previews update only on the next successful publish, and messaging apps may cache earlier previews.

## Documentation map

- Use [index.html](index.html) as the visual project catalog and launch page.
- Use each project README for its local features, dependencies, and service configuration.
- Use [DEPLOYMENT.md](DEPLOYMENT.md) for GitHub Pages, Vercel, and local validation details.

## Notes

- This is a collection of independent experiments rather than a single monolithic product.
- Each project is self-contained and can be reused, adapted, or repurposed.
- The root [index.html](index.html) provides a gallery-style landing page for the repo.

## Site analytics

The root catalog and top-level app entry pages load [analytics.js](analytics.js), which sends page-view events to the repository-root [api/events.js](api/events.js) handler on the `ai-orcin-eta-15` Vercel deployment. The Vercel project's Root Directory must be the repository root for this route to be available. The tracker uses a session-only random visitor identifier, records the page path/title, referrer without query strings, a coarse device category, the page's HTTP status (from the Navigation Timing API where the browser supports it), and session duration (updated when the tab is hidden or closed). The API marks a view as bounced until the same session views a second page, derives an approximate city/region/country location from Vercel's IP geolocation headers, and stores the full forwarded IP address when valid (or `Not recorded` when unavailable); treat IPs and locations as sensitive data. A best-effort per-instance throttle limits writes; add Vercel Firewall/rate limiting for stronger abuse protection. GitHub Pages does not expose server request logs, so these are browser page views only—not bot traffic or every asset request.

To enable ingestion, run [analytics-schema.sql](analytics-schema.sql) on a dedicated Supabase project (including the constraint migration for existing tables), then configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `ANALYTICS_READ_TOKEN` in the `ai-orcin-eta-15` Vercel project's server-side environment. Set its Root Directory to the repository root and redeploy to publish `/api/events`. The `deploy-pages.yml` workflow only deploys GitHub Pages and does not deploy this Vercel API. Keep the service-role key and read token out of this repository. Configure the analytics dashboard with the same read token; the events endpoint refuses reads without it. For data minimization, use the optional cleanup statement in the SQL file to enforce a retention period.

## License

The code in this repository is licensed under the GNU General Public License, version 3 or any later version (GPL-3.0-or-later). See [LICENSE](LICENSE) for the full terms.

Third-party dependencies, services, and assets remain subject to their own licenses and terms.

## Generation scripts

Some projects include scripts for generating reports or data snapshots. Check the individual project README for the required commands, inputs, and generated files.
