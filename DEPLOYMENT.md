# Deployment

This repository uses GitHub Pages for the portfolio site and dedicated Vercel projects for the apps that need server-side API routes. Keep the GitHub Actions workflow and app-level Vercel configuration in their host-required locations; this guide is the central reference for configuring them.

## GitHub Pages

The [deploy-pages.yml](.github/workflows/deploy-pages.yml) workflow builds and publishes the repository to GitHub Pages. It runs on pushes to `main`, hourly, and on manual dispatch. Before uploading the Pages artifact, it runs the Python test suite, refreshes the Market Insights and Fund Map data, builds the Signal news snapshot, and generates Pulse and Experiences share-preview pages.

GitHub repository settings should use **Settings → Pages → Build and deployment → GitHub Actions**. Do not also publish from a branch source; the workflow owns the deployment artifact.

The preview-page generation steps use public app configuration and do not need deployment secrets. Pulse and Experiences share previews read public data using the public Supabase configuration in their app directories.

After the builds, the workflow stages the site in the runner's temporary directory. Generated data, histories, and share pages are included; Git metadata, editor settings, Python caches, dependency directories, and the Nexus SQLite database and its sidecars are excluded from the Pages artifact. This does not remove those database files from Git history or any previous deployment.

## Vercel projects

Vercel projects can remain separate when an app needs its own frontend or runtime configuration. The repository-root project also provides API proxy routes for the GitHub Pages apps.

| App | Vercel Root Directory | Configuration |
| --- | --- | --- |
| Alphadyn AI site and APIs | repository root (`.`) | [package.json](package.json), [api/events.js](api/events.js), [api/daily-brief.js](api/daily-brief.js), [api/market-quotes.js](api/market-quotes.js) |

Set the `ai-orcin-eta-15` Vercel project's Root Directory to the repository root (`.`) so `/api/events`, `/api/daily-brief`, and `/api/market-quotes` are discovered. The daily-brief endpoint aggregates public RSS feeds for the GitHub Pages app, and the Vercel site's root page is the repository catalog; Contact Card Generator remains available at `/contact-card-generator/`.

Market Insights also uses this root project for `/api/market-quotes`, a public Yahoo Finance batch-quote proxy with no API-key requirement. Deploy the API and updated frontend once to enable it. Thereafter the frontend checks quotes every 60 seconds while visible, independently of Pages builds. Successful batches are CDN-cached for up to 60 seconds; upstream failures return explicit errors rather than stale success responses. Quotes may be delayed or rate-limited. Constituents, earnings, historical returns, and chart histories still use the Pages-built snapshot.

Weight Tracker uses Supabase Auth and an encrypted per-user journal table, not a Vercel API. Configure its public project settings and run its schema before deploying the Pages app; see the [Weight Tracker server setup](weight-tracker/README.md#server-setup).

The same endpoint supports `?marketCaps=1` to recover stock valuations directly from the complete Nasdaq screener, cached for up to one hour. Runtime failures remain explicit; quote updates retain their last valuation basis. During Pages builds, Nasdaq outages can use dated, visibly flagged market caps from the existing snapshot instead of erasing valuations. If market-cap coverage is still below 80% of stocks, the build fails before deployment.

## Local validation

Before changing deployment settings, run the repository tests:

```bash
./run_tests.sh
```

Each top-level project directory is limited to two tests, with related checks grouped together. The wrapper counts Python tests and browser suites against the repository-wide maximum of 10 before running the Python suite. Browser suites run separately as described by their app; they are not executed by the deployment workflow. The GitHub Pages workflow runs the wrapper before building data snapshots or uploading the deployment artifact. A failed test run or data build blocks deployment, leaving the previous deployment live.

GitHub Actions validates the workflow when it runs. The static portfolio can be previewed locally from the repository root with:

```bash
python3 -m http.server 8000
```