# Weight Tracker

A dependency-free, private daily weight journal.

**Live app:** [Open Weight Tracker](https://alphadyn.github.io/apps/weight-tracker/)  
Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

## Use it

Use the repository's [shared Alphadyn account](../auth/README.md), with an alphanumeric username of at least two characters or an email address. Email usernames are public and unverified. Journals are encrypted before saving and decrypted automatically when a shared session opens them; new users choose a private profile name and weight unit. Existing password-encrypted journals require their previous journal password once for migration. **Edit profile** changes only the encrypted journal name, not the shared public profile. **Log out** ends shared sign-in and clears the journal from the page. One journal is stored per account.

When your journal is open, **Weight loss tips** opens brief, general guidance on sustainable habits. It is not a substitute for personalized medical advice.

If you have a journal from the browser-only version, sign in to an account without a server journal, choose **Import journal from this browser**, and enter its old password once if prompted. The journal is re-encrypted using your account key; the original browser copy remains intact. Older server journals/backups may also need their previous password once. Keep a backup before replacing a journal.

Add measurements for today or earlier dates. Every measurement is preserved, and multiple measurements on the same local calendar date contribute equally to that day's arithmetic mean. Dates with no measurements are not filled in; the chart connects the recorded dates. Remove an incorrect measurement and add a corrected one.

Choose all time, the last 30/90 calendar days including today, or an inclusive custom date range. The chart, summary cards, check-in table, and chart exports all use the applied range. An empty boundary is unbounded. The latest average and change refer to that selected period, not necessarily today.

Hover over or click the chart to see the date and daily average for the nearest recorded day. On touch devices, tap the chart; with a keyboard, focus it and use the arrow keys, Home, or End to inspect recorded days.

Drag across the chart, or hold Shift while using the arrow keys, Home, or End, to compare the nearest recorded days. While pressing the chart, the selected region and comparison are highlighted. The comparison shows their dates and daily averages, the elapsed calendar days, the weight change, and the average change per week rounded to one decimal place. The dates are ordered chronologically regardless of drag direction; a same-day comparison has no rate.

Changing display units also changes the unit for new entries. New pounds entries must be whole numbers; kilogram entries can include decimals. Existing measurements retain their original precision in kilograms and are converted for display, never reinterpreted. An unsaved weight input is cleared when changing units to prevent mislabeling it.

After saving a check-in, brief encouragement may appear when recorded daily averages show a loss of more than one unit in the past week, weight loss in consecutive weeks, or a continuing loss over the past month. These comparisons use available daily averages in rolling calendar windows; they do not estimate missing days.

## JSON persistence, backups, and exports

- Every journal profile, unit, measurement addition, and removal is encrypted in the browser and saved as versioned JSON under the signed-in user's Supabase UUID. Sign in on another device to access it. A server connection is required; failed saves do not change the journal in memory.
- **Download backup** saves the encrypted journal, including name, unit, and raw measurements, using the account key. **Restore backup** validates and replaces the journal only after decryption and saving. New backups can only be restored with the account that created them and its server-stored key. Older password-encrypted backups need their previous password and are re-encrypted using the account key. Back up your existing journal first.
- **Export chart** downloads the applied date range as JSON (daily means and entry counts), CSV, SVG, or a 2000 × 760 PNG. These exports are **unencrypted** and can reveal your name and weight. Chart JSON is a report, not a restorable backup.
- Keep regular downloaded backups separately from your account. The old browser-only journal, if present, remains in browser storage until you clear it.
- Concurrent saves from another tab or device are rejected by the server rather than overwriting newer data; reload the page to open the latest journal. If a restore conflicts, sign out and sign in before trying again.

## Privacy and encryption

Shared login authenticates through the shared account endpoint and Supabase. A random journal key is stored on the server and returned only to the authenticated account owner. The server and its administrators can access this key and could decrypt journal data: this is not end-to-end encryption. The decrypted journal remains in the browser, and derived Web Crypto keys are memory-only. The journal's name and unit remain inside the encrypted document.

Creating a shared account initializes profiles in other apps, some public. Shared username, display name and photo are therefore public-facing, not secret. The journal's private name/measurements are never copied into shared profiles.

Encryption uses Web Crypto AES-256-GCM, a random 16-byte salt per journal, PBKDF2-HMAC-SHA256 with 600,000 iterations, and a fresh 12-byte nonce on every save. The account key derives key material for the journal and backups, including files with a different salt. The versioned envelope contains `format`, `version`, `iterations`, `salt`, `iv`, `ciphertext`, and `keySource`, with binary fields encoded as Base64. Decrypted data contains `version`, `name`, `unit`, and `entries` (`id`, `date`, `kg`).

There is no email-based recovery. Losing the account key or deleting the account makes its account-key-encrypted journal and backups inaccessible, even with a downloaded backup. The previous password is still required to recover older password-encrypted journals and backups. Changing the shared account password does not change the account key. Log out on shared devices; anyone with access to the signed-in session can open the journal. Logout failures are explicit; do not assume server revocation succeeded after an error. Encryption protects stored data, not an open browser or compromised device. This is a tracking tool, not medical advice.

## Server setup

Use the [shared account deployment and migration guide](../auth/README.md). [supabase-config.js](supabase-config.js) reads the one public project configuration. Never put a service-role key in the browser.

The shared account server owns identity creation/authentication; Weight Tracker has no app-specific signup or refresh-token storage. It uses short-lived shared access tokens to call the journal's RLS-protected APIs.

Earlier Weight Tracker aliases require explicit administrator migration, preserving the Auth UUID and journal row. Alternatively download an encrypted JSON backup using the previous version, create a shared account and restore with the old password. Browser-only journals can be imported as above.

Run `supabase-schema.sql` in that project's SQL editor before deploying this version, including when upgrading an existing installation. It creates a private per-user journal table, an account key table, and authenticated functions for key access and conditional saves; it does not delete existing journals. Only the authenticated owner can read a journal or retrieve its key through the API, and saves use the authenticated user ID and a revision check. Back up the account key table as well as journals; losing keys makes account-encrypted backups unusable. Review the project's authentication, retention, access, and rate-limit settings before storing real health information. Deploying the static files alone does not provision this schema.

## Local preview

Serve the repository over localhost or HTTPS; Web Crypto requires a secure context and ES modules require HTTP serving.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://localhost:8000/weight-tracker/> for a visual preview. Shared account flows require the root Vercel runtime with trusted HTTPS and the configured environment; Python's static server and the GitHub Pages mirror do not run the account endpoint.

## Link preview

The page provides static Open Graph and Twitter metadata with a 1200 x 630 PNG preview, so sharing crawlers do not need JavaScript or access to a journal. The dashboard artwork is illustrative and contains no user data. Regenerate the committed image after changing its artwork or the logo:

```bash
python3 weight-tracker/generate_social_preview.py
```

The generator requires Pillow and resvg-py. Bump the image URL version in `index.html` after replacing the PNG to help sharing platforms refresh cached previews. The public image URL becomes available when the app is deployed; each sharing platform controls its own cache.
