# Deployment

This repository uses GitHub Pages for the portfolio site and a repository-root Vercel project for server-side API routes. Keep the GitHub Actions workflow in its host-required location; this guide is the central reference for configuring deployments.

## Shared sign-on deployment

**GitHub Pages is the landing page and app origin.** The repository-root Vercel
project hosts the account API used by Pages. The landing page and existing account-based apps (Folio,
People, Pulse, Experiences and Weight Tracker) use the shared account client,
`/api/auth`, one Supabase project, and the same profile. Account-free
apps retain their original anonymous behavior and do not load the SSO client.

Follow [auth/README.md](auth/README.md) for the required additive SQL migrations,
server environment variables, disabling direct public signup, and the
administrator-controlled migration of legacy accounts (including People's
separate project). No database migration or Vercel configuration is applied
automatically by deploying static files. Deploy the Vercel API before publishing
the updated Pages client. Never expose the service-role key.

## GitHub Pages

The [deploy-pages.yml](.github/workflows/deploy-pages.yml) workflow builds and publishes the repository to GitHub Pages. It runs on pushes to `main`, once daily at 00:00 UTC, and on manual dispatch. Before uploading the Pages artifact, it runs the Python test suite, refreshes the Market Insights and Fund Map data, builds the Signal news snapshot, and generates Pulse and Experiences share-preview pages.

GitHub repository settings should use **Settings → Pages → Build and deployment → GitHub Actions**. Do not also publish from a branch source; the workflow owns the deployment artifact.

The workflow installs the same [development dependencies](requirements-dev.txt)
used for local tests, together with the Market Insights and Pulse build
requirements. It checks out the pushed commit, not unpushed local changes. If a
test or build fails, review the failed Actions step, push the fix, and verify the
new run and published site; the previous deployment remains live until a new
deployment succeeds.

The preview-page generation steps use public app configuration and do not need deployment secrets. Pulse and Experiences share previews read public data using the public Supabase configuration in their app directories.

After the builds, [stage_pages.py](scripts/stage_pages.py) stages the site in an empty directory outside the source tree. Generated data, histories, and share pages are included. Hidden files (including `.env`), Git metadata, editor settings, caches, dependencies, tests, SQL migrations, Python/shell source, the root serverless API source, private key files, and SQLite databases and sidecars are excluded. Documentation stays available for in-app help links; database scripts remain in GitHub for administrators. Symlinks are not published. Staging is regression-tested and refuses to overwrite an existing artifact. This does not remove files from Git history or previous deployments.

Excluded directories are skipped without traversing them, and staging fails if
an included directory cannot be read.

The workflow retains its uploaded Pages artifacts for one day; GitHub expires older artifacts automatically. This retention applies to build artifacts, not deployment records or the currently published site.

Shared portfolio logos and social artwork are served from [assets/brand/](assets/brand/); app-specific artwork stays within each app. Both Pages staging and Vercel include this directory without extra build configuration. When changing shared image paths, update the catalog, share-preview page, generation script, and Nexus API fallback together. Deploy the Pages assets before deploying an API fallback that references a new Pages URL.

## Folio collaborative workspace

[Folio](folio/README.md) is available at `/apps/folio/` on GitHub Pages.
Apply its additive [Supabase schema](folio/supabase-schema.sql), then the
[shared account schema](auth/schema.sql) and [username invitation migration](auth/folio.sql).
No SMTP, user email, additional Node build, or separate Vercel project is needed.
Public Supabase configuration comes from the shared client. The clearly labeled
in-memory demo still works without backend setup.

Before going live, verify two invited users can save the same document, stale saves are rejected, and an uninvited account cannot read the space. Published is an internal editorial status, not public website access. See the app guide for file limits and supported formats.

Existing Folio installations must rerun the additive schema before creating/importing spreadsheets or presentations to permit the `spreadsheet` and `presentation` item kinds (and `pdf` on older installs). The same revision trigger, membership RLS, and content-size cap apply to their versioned JSON content. Existing records are preserved. PDF previews load pinned PDF.js assets from jsDelivr and process files locally; no document is uploaded to an external viewer.

Basic ODT import/export uses pinned `fflate` assets from the same CDN and converts locally to/from regular Folio documents; no additional schema migration is required. Conversion is intentionally lossy, requires import confirmation, and does not retain the original ODT. See the app guide for supported formatting and archive limits.

Browser-only productivity conversion includes DOCX/RTF/Markdown/HTML/OpenDocument text, Excel/OpenDocument/delimited workbooks, and PowerPoint/OpenDocument presentations. Conversion is basic and lossy outside Folio's supported models; the app asks for confirmation, labels values-only exports, and provides JSON/HTML backups. No uploaded content is sent to a conversion service. Legacy binary DOC is intentionally not offered; RTF is explicitly labeled as the Word-compatible alternative.

Any custom CSP/network allowlist must permit scripts from `https://cdn.jsdelivr.net` and `https://cdn.sheetjs.com`, PDF.js worker/module/font resources, PDF Blob URLs, and the app's Supabase endpoint. The app lazily loads pinned Mammoth, rtf.js, marked, Turndown, SheetJS CE, hot-formula-parser, PptxGenJS, fflate, pdfmake/bundled fonts, and PDF.js. See the [version/license and compatibility tables](folio/README.md#format-compatibility) for the exact versions, format list, limits, and privacy caveats for speaker notes. The new local modules are included automatically by Pages staging; no Node dependency installation or server changes are needed.

## Vercel projects

Vercel projects can remain separate when an app needs its own frontend or runtime configuration. The repository-root project also provides API proxy routes for the GitHub Pages apps.

The root [.vercelignore](.vercelignore) excludes local databases and sidecars, environment files, private keys, tests (including `test_` and JavaScript `check-` files), SQL migrations, caches, unused lockfiles, and Python/shell utilities from Vercel uploads. Unlike the Pages artifact, Vercel retains the root `api/` JavaScript routes and ES-module package manifest. Python apps remain local utilities or use their own documented hosting; this root deployment does not run them.

When cleaning Vercel history, verify the replacement deployment on the production
alias first. Resolve the project's current production target immediately before
deleting anything, keep it, and remove only older terminal deployments from this
project. Do not delete building/queued deployments or active alias targets.
Deleting history removes those rollback URLs, not database records or users.

| App | Vercel Root Directory | Configuration |
| --- | --- | --- |
| Alphadyn AI site and APIs | repository root (`.`) | [package.json](package.json), [api/](api/) |

Set the `ai-orcin-eta-15` Vercel project's Root Directory to the repository root (`.`) so `/api/auth`, `/api/auth-admin`, and the other root API routes are discovered. The daily-brief endpoint aggregates public RSS feeds for the GitHub Pages app, and the Vercel site's root page is the repository catalog; Contact Card Generator remains available at `/contact-card-generator/`. The Pages workflow does not deploy the Vercel API.

Market Insights also uses this root project for `/api/market-quotes`, a public Yahoo Finance batch-quote proxy with no API-key requirement. Deploy the API and updated frontend once to enable it. Thereafter the frontend checks quotes every 60 seconds while visible, independently of Pages builds. Successful batches are CDN-cached for up to 60 seconds; upstream failures return explicit errors rather than stale success responses. Quotes may be delayed or rate-limited. Constituents, earnings, historical returns, and chart histories still use the Pages-built snapshot.

Weight Tracker accepts shared sign-in through `/api/auth` and stores its encrypted
per-user journal directly in Supabase. Run its additive schema and the shared
setup; the separate local journal password is never sent to either server. See
the [Weight Tracker server setup](weight-tracker/README.md#server-setup).

The same endpoint supports `?marketCaps=1` to recover stock valuations directly from the complete Nasdaq screener, cached for up to one hour. Runtime failures remain explicit; quote updates retain their last valuation basis. During Pages builds, Nasdaq outages can use dated, visibly flagged market caps from the existing snapshot instead of erasing valuations. If market-cap coverage is still below 80% of stocks, the build fails before deployment.

## Local validation

Before changing deployment settings, run the repository tests:

```bash
python3 -m pip install -r requirements-dev.txt
./run_tests.sh
```

Each top-level project directory is limited to two Python tests, with a repository-wide maximum of five. JavaScript and SQL test suites are not supported. Tests use no Node runtime or CDN downloads. The GitHub Pages workflow runs the wrapper before building data snapshots or uploading the deployment artifact. A failed test run or data build blocks deployment, leaving the previous deployment live.

GitHub Actions validates the workflow when it runs. After deploying SSO changes,
also verify sign-in, administrator persona switching and return in a staging
environment as described in the [account guide](auth/README.md#validation).
The static portfolio can be previewed locally from the repository root with:

```bash
python3 -m http.server 8000
```