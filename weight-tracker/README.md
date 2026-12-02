# Weight Tracker

A dependency-free, private daily weight journal.

**Live app:** [Open Weight Tracker](https://alphadyn.github.io/apps/weight-tracker/)  
Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

## Use it

Use the repository's [shared Alphadyn account](../auth/README.md), with an alphanumeric username of at least three characters or an email address. Email usernames are public and unverified. A landing-page session is accepted automatically. Enter a separate **journal password** locally to create/unlock the encrypted journal, then choose its private profile name and weight unit. For an existing journal use its previous account password. **Edit profile** changes only the encrypted journal name, not the shared public profile. **Lock journal** clears decrypted data from the page but retains the in-memory key; **Log out** also ends shared sign-in. Reloading clears encryption material and asks for the journal password again. One journal is stored per account.

When your journal is unlocked, **Weight loss tips** opens brief, general guidance on sustainable habits. It is not a substitute for personalized medical advice.

If you have a journal from the browser-only version, sign in to an account without a server journal, choose **Import journal from this browser**, and enter its old password once if prompted. The journal is re-encrypted with your chosen journal password; the original browser copy remains intact. Older server journals/backups may also need their previous password once. Keep a backup before replacing a journal.

Add measurements for today or earlier dates. Every measurement is preserved, and multiple measurements on the same local calendar date contribute equally to that day's arithmetic mean. Dates with no measurements are not filled in; the chart connects the recorded dates. Remove an incorrect measurement and add a corrected one.

Choose all time, the last 30/90 calendar days including today, or an inclusive custom date range. The chart, summary cards, check-in table, and chart exports all use the applied range. An empty boundary is unbounded. The latest average and change refer to that selected period, not necessarily today.

Changing display units also changes the unit for new entries. New pounds entries must be whole numbers; kilogram entries can include decimals. Existing measurements retain their original precision in kilograms and are converted for display, never reinterpreted. An unsaved weight input is cleared when changing units to prevent mislabeling it.

After saving a check-in, brief encouragement may appear when recorded daily averages show a loss of more than one unit in the past week, weight loss in consecutive weeks, or a continuing loss over the past month. These comparisons use available daily averages in rolling calendar windows; they do not estimate missing days.

## JSON persistence, backups, and exports

- Every journal profile, unit, measurement addition, and removal is encrypted in the browser and saved as versioned JSON under the signed-in user's Supabase UUID. Sign in on another device and enter the same journal password to access it. A server connection is required; failed saves do not change the journal in memory.
- **Download backup** saves the encrypted journal, including name, unit, and raw measurements, using the journal password. **Restore backup** validates and replaces the journal only after decryption and saving. Older backups need their previous password once and are re-encrypted using the current journal password. Back up your existing journal first.
- **Export chart** downloads the applied date range as JSON (daily means and entry counts), CSV, SVG, or a 2000 × 760 PNG. These exports are **unencrypted** and can reveal your name and weight. Chart JSON is a report, not a restorable backup.
- Keep regular downloaded backups separately from your account. The old browser-only journal, if present, remains in browser storage until you clear it.
- Concurrent saves from another tab or device are rejected by the server rather than overwriting newer data; lock and unlock to reload the latest journal. If a restore conflicts, sign out and sign in before trying again.

## Privacy and encryption

Shared login sends account credentials only to the same-origin account endpoint, which authenticates through Supabase. The separate journal password and decrypted journal never leave the browser. The journal password derives non-extractable Web Crypto key material and is discarded after derivation. Encryption keys are memory-only and clear on reload/logout; the HttpOnly shared account cookie can restore identity, but not the encryption key. The journal's name and unit remain inside the encrypted document.

Creating a shared account initializes profiles in other apps, some public. Shared username, display name and photo are therefore public-facing, not secret. The journal's private name/measurements are never copied into shared profiles.

Encryption uses Web Crypto AES-256-GCM, a random 16-byte salt per journal, PBKDF2-HMAC-SHA256 with 600,000 iterations, and a fresh 12-byte nonce on every save. The journal password derives key material for the journal and backups, including files with a different salt. The versioned envelope contains `format`, `version`, `iterations`, `salt`, `iv`, and `ciphertext`, with binary fields encoded as Base64. Decrypted data contains `version`, `name`, `unit`, and `entries` (`id`, `date`, `kg`).

There is no email-based recovery. A forgotten journal password makes the journal and backups inaccessible, even if an administrator restores account access. Changing the shared account password does not change journal encryption. Lock or log out on shared devices. Logout failures are explicit; do not assume server revocation succeeded after an error. Encryption protects stored data, not an unlocked browser or compromised device. This is a tracking tool, not medical advice.

## Server setup

Use the [shared account deployment and migration guide](../auth/README.md). [supabase-config.js](supabase-config.js) reads the one public project configuration. Never put a service-role key in the browser.

The shared account server owns identity creation/authentication; Weight Tracker has no app-specific signup or refresh-token storage. It uses short-lived shared access tokens to call the journal's RLS-protected APIs.

Earlier Weight Tracker aliases require explicit administrator migration, preserving the Auth UUID and journal row. Alternatively download an encrypted JSON backup using the previous version, create a shared account and restore with the old password. Browser-only journals can be imported as above.

Run `supabase-schema.sql` in that project's SQL editor before using the app. It creates a private per-user journal table, row-level security, and an authenticated conditional-save function; it does not delete existing journals. Only the authenticated owner can read a row, and saves use the authenticated user ID and a revision check. Configure database backups and review the project's authentication, retention, access, and rate-limit settings before storing real health information. Deploying the static files alone does not provision this schema.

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
