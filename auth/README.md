# Shared Alphadyn accounts

The landing page and the existing account-based apps (Folio, People, Pulse,
Experiences and Weight Tracker) load the same account client and a small account
button. Signing in or creating an account in these surfaces signs that browser
into the other participating apps on the same origin. GitHub Pages uses the
repository-root Vercel account API. Apps remain usable
without an account wherever their existing permissions allow it. Ordinary SSO
sign-in does not grant Folio membership, administrator roles, or access to
another user's data.
Account-free apps, including Market Map, Fund Map, Photo Gallery, Nexus and
Signal, do not load the account client/widget, request a session, or use the
shared profile. Their existing public database access remains independent.
Room passwords and local file encryption are not user-account login features.
When signed in, the account button shows the user's avatar (or initial) by
default and reveals the display name on hover or keyboard focus. On touch
devices, tapping the avatar opens the account page directly.
Expanded account messages can be minimized by clicking elsewhere or pressing
Escape; the account button remains available to reopen them.

Usernames are case-insensitive and contain either two or more ASCII letters
and numbers, optionally separated by single periods, or an ASCII email address
of at most 254 characters. Periods must be between alphanumeric characters.
Usernames have no character-count maximum; requests have a 1 MiB transport limit.
Email usernames are **public, unverified identifiers**, not proof of mailbox
ownership, and cannot be used for recovery. Anyone can register an unclaimed
address. Verify identity before sharing information or inviting collaborators.
A SHA-256-derived internal Auth address is used by Supabase. No mailbox,
email verification, SMTP, or email recovery is required. Passwords are 8-1024
characters; Supabase's configured password policy may impose stricter rules.
Users cannot rename themselves; an SSO administrator can rename accounts while
preserving their UUID, password and app data.

Supabase Auth stores credentials and hashes passwords. The simple
`public.app_accounts` table holds the stable Auth UUID, username, display name,
and optional photo. The shared profile editor accepts PNG/JPEG/WebP photos up to
250 KiB, stored as data URLs in that row. Name/photo changes synchronize to
People, Pulse and Experiences while retaining app-specific fields and roles.
These apps have **public** profiles: shared names/photos/usernames are not
private. Do not put sensitive information in them.

On GitHub Pages, when no shared session credential is stored, the sign-in form
appears while the account service checks for a session. An existing session is
restored before showing profile controls, and service errors are displayed.

## Provisioning and rollout

1. Back up both existing projects before changing anything. Use the existing
   `vftmcftccahjlxbxcnsf` project (or change the single public configuration in
   [client.js](client.js)). All app wrappers and preview builders use it.
2. Ensure the target contains the needed app tables. Run the additive Folio,
   People (including communities), Experiences and Weight Tracker schemas.
   If the target still contains `kinship_*` tables, first run
   [People's rename migration](../people/rename-kinship-to-people.sql). It
   preserves existing rows and relationships and refuses old/new table conflicts;
   do not create empty parallel People tables instead.
   For **fresh Pulse installations only**, run its initial schema. **Never
   rerun Pulse's initial schema on existing data**: it drops its tables.
   Use Pulse's existing additive migrations when appropriate.
3. Apply [schema.sql](schema.sql), then [folio.sql](folio.sql). Both are
   transactional, additive and rerunnable. Run them **after app schema changes**:
   older app schemas can reinstall obsolete auth triggers or Folio email RPCs.
   The shared migration replaces automatic app-specific signup triggers and
   removes raw username btree uniqueness limits. Case-insensitive collisions in
   legacy profiles must be resolved by the administrator before migration.
   The account trigger handles metadata supplied at insertion or persisted later
   by Supabase Auth without resetting an existing profile. After applying the
   schema, apply [admin.sql](admin.sql) for administration and app-access enforcement.
   Reapply it after any app schema/RPC changes, including rerunning `folio.sql`.
4. Configure Supabase Auth's Email/password provider, but **disable public
   signup** ("Allow new users to sign up"). Account creation goes exclusively
   through the server's Admin API, which activates the internal identity without
   sending an email. Email confirmation may remain enabled for unrelated legacy
   accounts. Configure Auth rate limits and the desired JWT lifetime.
5. In the **repository-root Vercel project**, set:

   | Server variable | Value |
   | --- | --- |
   | `SUPABASE_URL` | Same project URL as the shared public client configuration |
   | `SUPABASE_PUBLIC_KEY` | Its public publishable/anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Its legacy service-role JWT key; server only |
   | `SSO_ORIGIN` | Exact public HTTPS origin, e.g. `https://your-site.vercel.app`, no trailing slash/path |
   | `SSO_COOKIE_KEY` | 32 random bytes as 64 hex characters; generate with `openssl rand -hex 32` |

   Never commit these server values. Rotating the cookie key ends browser
   sessions. Use separate secrets/project settings for previews. Participating
   apps must use the same web origin to share a session. The Supabase server
   variables are also used by existing root API routes; retain their tables
   and permissions when consolidating databases.
6. Deploy the updated `/api/auth` and `/api/auth-admin` to the repository-root
   Vercel project before publishing the Pages client. GitHub Pages at
   `https://alphadyn.github.io/apps/` uses `https://ai-orcin-eta-15.vercel.app`
   for these APIs. Other static previews are not allowed to use them. A plain
   Python static server cannot run the account endpoint; for local authentication
   use Vercel's runtime with the environment above and a trusted HTTPS local
   origin. Never disable Secure/HttpOnly cookies for the Vercel site.
7. Verify the acceptance checklist below before directing existing users to the
   new origin. Deployment does not apply database migrations automatically.

For the email-username update, back up first and apply `schema.sql`, then
`folio.sql`, then `admin.sql` before deploying the API and frontend. Existing
email aliases are not inferred from editable profile metadata. An SSO
administrator must independently verify ownership and add each legacy address
under **Reviewed email aliases** in the account dashboard. Aliases and primary
usernames share one case-insensitive namespace; conflicts must be resolved
manually, never merged automatically. Register reviewed legacy aliases before
opening email-username signup. For example, after verifying the `founder`
identity, add its reviewed legacy address to that account; do not create a new
account. Adding/removing an alias does not change the account UUID or password.
Sign-in aliases are not public profile names, although primary email usernames
are public. Adding an alias also lets that address accept Folio invitations.

### Existing identities and data

There is deliberately **no automatic merge by username or unverified email**:
that would let someone claim another user's data. Existing Pulse, Experiences,
Folio and Weight Tracker account aliases differ and will not authenticate through
the new alias until an administrator explicitly migrates them.

For an existing identity in the shared project:

- Establish ownership out of band and agree on an available username.
- Preserve its Auth UUID. Calculate the internal address using
  `usernameIdentity` exported by [../api/auth.js](../api/auth.js), and use the
  Supabase Admin API to update that user's email to it, confirm that internal
  address, and set `app_metadata.universal_account = true`. Preserve other app
  metadata; do not promote roles from user-editable metadata. Keep the existing
  password hash/account rather than registering a replacement.
- As a database administrator, insert its UUID/username/display name into
  `app_accounts`. The profile sync trigger initializes or updates app profiles,
  preserving their roles and extra data. Choose a display name up to 80
  characters and upload a supported photo through the shared editor.
- Rerun [folio.sql](folio.sql) to backfill member usernames. Reissue outstanding
  email invitations as username invitations: old invites are preserved but never
  silently interpreted as username authorization.
- Existing private content remains attached to the same UUID. Migrating two
  separate identities to one requires an explicit reviewed reassignment of their
  app-owned rows and role decisions; do not delete the old Auth user first.

People previously used `calbzkipxxvhzbfzzyjt`. Move its Auth identities, People
tables/relationships and any associated files to the shared project using
administrator-controlled Supabase migration tooling **before** switching traffic.
Preserve UUIDs/password hashes where supported; otherwise create a reviewed ID
mapping and migrate every foreign key together. This repository change does not
copy live databases or prove ownership. Keep the original project and backups
until migration and authorization checks have passed.

An administrator may explicitly approve a **new-account-only cutover** before
legacy migration. In that mode, keep both source projects and all legacy users
and data intact, but explain that old credentials and private app data will not
be available through shared sign-in yet. New accounts are separate identities,
not replacements for old accounts, even if their names match. Existing-user
enrollment, ownership review and any cross-project data copy remain outstanding;
a successful new-account deployment does not complete those migration steps.

For Weight Tracker, retain the previous account password as the **journal
password**. Shared sign-in restores identity automatically, but cannot derive a
private encryption key. The journal password is entered locally and is never
sent to the account API. A user can also export an encrypted backup from the old
deployment and restore it under a new shared account using the old journal
password. Account password changes do not decrypt or re-encrypt journals.

### Read-only inventory and reviewed enrollment tool

[migrate_users.py](migrate_users.py) uses Python's standard library. It does not
execute migrations, merge accounts, export password hashes, or write service
keys to its output. Supply administrator credentials through environment
variables, never command-line arguments or committed files:

```sh
# Set SHARED_SUPABASE_URL / SHARED_SUPABASE_SERVICE_ROLE_KEY and
# PEOPLE_SUPABASE_URL / PEOPLE_SUPABASE_SERVICE_ROLE_KEY securely first.
python3 auth/migrate_users.py inventory --project SHARED --project PEOPLE \
  --target SHARED --output /private/path/accounts.json
```

The inventory includes every Supabase Auth identity, including users with no
app profile, with UUIDs, modification timestamps and suggested usernames.
Treat it as private personal data. Output files are created with owner-only
permissions and are never overwritten. Take the inventory during a maintenance
window: the paginated Admin API is not a transactional snapshot.

Review each identity against app records and establish ownership. Assign an
available `username`, choose a `display_name`, and set `approved`
to `true` only for reviewed target-project identities. Same-looking names,
emails or UUIDs in different projects are **not** merge approval. Already-shared
identities need no enrollment. Do not approve them again.

If existing photos are present, set `photo_source` to `pulse_profiles`,
`checkin_map_profiles` or `people_profiles` to explicitly select the photo to
preserve. Remote photo URLs must first be converted to supported PNG/JPEG/WebP
data URLs under 250 KiB using an administrator-controlled process; the tool
blocks unsupported photos rather than fetching arbitrary URLs or erasing them.

```sh
python3 auth/migrate_users.py sql --plan /private/path/accounts.json \
  --output /private/path/enroll.sql
```

Review the SQL and run it in the **target project's SQL editor**, after backups
and the shared schema. Test on a database clone first. It runs in one transaction,
locks identities/accounts against concurrent enrollment, checks each inventory
timestamp, preserves UUIDs/password hashes and metadata, updates email-provider
identity records, and inserts shared profiles using the existing sync trigger.
The reviewed profile is inserted before setting Auth's shared-account metadata,
so the signup trigger cannot create a competing default profile.
OAuth-only or passwordless accounts are blocked until an administrator establishes
an ownership-verified password/email-provider identity through Supabase tooling.
Uniqueness, existing-profile and stale-inventory errors abort the transaction.
Approved duplicate usernames are rejected; there is no automatic rename or merge.
Reapply [folio.sql](folio.sql) afterward and verify permissions for each migrated
identity. Unapproved users remain unchanged and cannot use shared login yet.

Cross-project migration is deliberately blocked by the SQL generator: first use
administrator-controlled Supabase tooling to copy Auth identities, every app
foreign key and associated files, resolving UUID/name collisions without merging
people. Then take a fresh inventory of the target and review those identities
there. The tool does not copy People data or infer a safe reassignment of private
content. Consolidation is not complete until these steps and acceptance checks
have passed for **every** existing identity.

## Administrator dashboard

[admin.html](admin.html) provides account creation, username/display-name edits,
password resets, disabling, permanent deletion, SSO administrator privileges,
per-app allow/block controls, Pulse/Experiences roles, and Folio editor
memberships. An administrator link appears on the shared profile page only for
enabled SSO administrators. Existing app roles do not grant SSO administration.
The API rechecks administrator status in the database on every request.

The desktop screen pairs a searchable account directory with a detail editor.
Search by username or display name; open **Filters** for account status or
effective access to a participating app. Disabled accounts do not appear in an
app-access filter. Select an account to edit its profile, access and supported
roles. Blocking an app preserves its role so that role takes effect again if
access is restored. Folio workspace memberships are managed separately.
On mobile, selecting an account opens the editor with a **Back to users**
control. **New account** opens the same editor with just a username and password;
new accounts start with ordinary privileges and access to all participating apps.
The create action stays unavailable until both required values are valid;
existing-account saves become available only when there are actual changes.
Review app access after creating the account. Existing accounts show their
access and roles in the editor, with membership, password-reset, deletion and
activity sections collapsed until needed. Sign-in, signup and profile screens
share the same visual style, with an explicit password visibility control on
sign-in/signup.
Both screens reuse the same control styles and color tokens. Account forms are
locked during requests so a pending save cannot overwrite further typing.
Profile edits include explicit discard and save feedback, and prompt before
leaving the page. Admin saves stay disabled until a valid change is made.
Unsaved account edits prompt before switching
users, refreshing or leaving the page. Mutations temporarily lock the dashboard
to prevent overlapping requests or changing the target account mid-operation.

After applying [admin.sql](admin.sql), run the one-time reviewed
[bootstrap-admin.sql](bootstrap-admin.sql) in the SQL editor. For this rollout,
it renames the existing `koadmin` account to `admin` and promotes that same
identity without changing its password or app roles. It refuses to run when an
enabled SSO administrator exists or the new name is taken. Subsequent
administrators are managed in the dashboard. Keep at least one enabled
administrator; concurrent attempts to remove the last one are serialized.

An enabled SSO administrator can select an enabled, non-SSO-administrator
account in the dashboard and choose **Switch to this user**. The browser then
uses that user's actual identity and app permissions, including access to their
private data, and changes are made as that user. The account page and account
button identify the persona; use **Return to administrator** on the account
page to switch back, or sign out to end both sessions. Other tabs reload when
the identity changes. Only switch with appropriate authorization: the
administrator activity log records each requested switch and its target.
Disabling or promoting the selected user, or removing the administrator's
privileges, ends the persona on the next session check. A persona cannot use
the SSO administration API. Switching does not reveal separate encryption
passwords, such as a Weight Tracker journal password.

The persona uses a separate Supabase session and shares the administrator
session's eight-hour deadline. Returning revokes its refresh session; already
issued Supabase access tokens can remain valid until their configured JWT expiry.
Set a suitably short JWT lifetime for sensitive installations. Revoking the
administrator's privileges also cannot invalidate already issued persona access
tokens immediately. Keep browser credentials and access tokens private.
Apply the updated [admin.sql](admin.sql) before deploying this feature.

Missing app permission rows mean allowed, preserving existing access. Explicit
blocks and account disabling take effect at database access time, even with an
already-issued JWT. Restrictive app-table/storage policies and gated definer
RPCs retain the existing ownership policies. The shared client checks access on
restore and periodically while visible. Blocks do not make public data private:
anonymous/public app features and public storage URLs remain public. Account-free
apps are not enrolled in this system. SSO administration does not automatically
grant access to private journals, messages, or Folio workspaces.

The administrator directory searches usernames, display names, and reviewed
email aliases. It can filter by account status and shared-account access to a
specific app, and sort by username or display name. Disabled accounts appear
as blocked from every app, regardless of their stored app permissions.
Additional app-specific permissions may apply.
The directory and account details show the shared account photo, or an initial
when no photo is set. Users can change their photo from **Your account**; the
shared photo is synchronized to participating app profiles. App profile photo
fields are synchronized copies and cannot be changed independently for shared
accounts. The administration API also retrieves shared photos when an older
administrator function omits them; deploy the updated `/api/auth-admin` to use
this compatibility path. Reapply [schema.sql](schema.sql) to install the photo guard and
resynchronize existing shared profiles after backing up and testing the migration.
This overwrites app-profile photos with the shared photo, including clearing
them when the shared account has no photo. Review and migrate any photos that
should be retained before applying it.
Deploy the updated `/api/auth` before the updated app pages: the pages omit
`photo_url` when only the name changes, which older API versions do not accept.
The authentication regression tests require Node.js as well as Python and pytest.

Permanent deletion removes the Auth identity and its cascading app data,
including encrypted journals. It requires typing `DELETE`; self-deletion and
deleting the last enabled administrator are blocked. Deletion is refused while
Folio workspaces are owned by that identity (or other app foreign keys still
reference it), protecting collaborators. Transfer/delete those resources first.
Password resets do not re-encrypt or recover Weight Tracker journals; retain
their previous encryption password. Disabled users can still sign out.

Administrator changes are recorded in the server-only `app_admin_audit` table.
Passwords, hashes, session tokens and photos are never included in the audit.
Password-reset entries record a request before the Auth provider call, not proof
that the provider completed it. Recent activity is visible in the dashboard.
The account creation flow always creates an ordinary user; assign privileges
separately. Never expose the service role key or grant browser roles access to
`app_admin_manage` or the private RPC implementation schema.

[test_auth.py](test_auth.py) checks reviewed legacy enrollment generation without
network requests. Verify database authorization and persona switching in a staging
environment before deployment.

## Session and API contract

[../api/auth.js](../api/auth.js) sets an encrypted, host-only `__Host-` cookie
with Secure, HttpOnly, SameSite=Strict and Path=/. It is a browser-session cookie
with an additional fixed eight-hour server deadline. It contains only the
refresh token and deadline (plus the persona's refresh token while switching),
never a password. On GitHub Pages, the API instead
returns an encrypted bearer session credential stored in localStorage. It is
shared across tabs and persists until sign-out or its fixed eight-hour deadline;
it is not protected by HttpOnly and any script on the `alphadyn.github.io`
origin can access it. A stolen credential can be used to impersonate the user
until expiry or revocation; encryption does not prevent replay. Audit all content
hosted on that origin and avoid untrusted scripts. The service key is never
returned to the browser. The client keeps
short-lived access tokens and the shared profile in memory. Web Locks serialize
refresh operations across same-origin tabs where supported; other browsers use
Supabase's refresh-token reuse interval. Leave the default reuse interval enabled.

POST requests require the configured Vercel Origin or the explicitly allowed
GitHub Pages origin and JSON content type. Pages requests use a session header,
not cross-site cookies; CORS allows only `https://alphadyn.github.io`. The
origin is shared by all pages under that hostname, not just `/apps/`.
Login/signup are limited to 15 attempts per
15 minutes per IP and per normalized username using an atomic private database
counter (only hashed keys are stored). Apply platform/WAF abuse controls as well.
The host must supply trustworthy client IP forwarding headers (Vercel does).
Responses are not cacheable. Failures are explicit.

Sign-out revokes the browser's Supabase refresh session and clears the credential.
Other tabs reload on identity changes; returning from the browser back/forward
cache also reloads. Other devices are not signed out. Already-issued Supabase
access JWTs can remain valid until their configured expiry; this is not immediate
JWT revocation. No account-recovery, deletion, or password-change UI is provided.
Administrators must verify ownership before performing these operations.

For an app with user-account functionality, load the shared scripts before app
code. Do not add these scripts to account-free apps:

```html
<script src="../auth/client.js"></script>
<script defer src="../auth/widget.js"></script>
```

The shared account widget shows a sign-in button when signed out. When signed
in, its triangle control can minimize it to the user's photo or initial; the
account button still opens the shared account page.

```js
const session = await AppAuth.session();
// session?.user.id is the stable identity; session?.profile is the shared profile.
// Send session.access_token to this same Supabase project's RLS-protected APIs.
AppAuth.open();         // shared sign-in/profile page, returns to this app
AppAuth.open('signup'); // shared account creation
// App-owned credential forms may call AppAuth.login/signup(username, password).
```

Keep the app's existing layout and credential form: replace only its auth calls,
not its UI. After loading the client, the minimal adapter is:

```js
async function restoreAccount() {
  try {
    const session = await AppAuth.session();
    if (session) {
      // Use your existing authenticated startup path and app-specific records.
      await startApp(session.user.id, session.profile);
    } else {
      showExistingLogin();
    }
  } catch (error) {
    showExistingError(error.message);
  }
}
await restoreAccount();
```

Here `startApp`, `showExistingLogin` and `showExistingError` represent the app's
existing UI functions, not additional SDK methods. An existing submit handler can
call `await AppAuth.login(username, password)` (or `signup`) and then restore the
account. Profile updates use `AppAuth.updateProfile({ display_name, photo_url })`;
omit `photo_url` to leave the current photo unchanged, or set it to `''` to remove it.
Fetch `await AppAuth.session()` before database requests rather than persisting a
token or retaining it indefinitely. Pass its current `access_token` as the bearer
token. The shared session restores identity when switching apps; no password
prompt is needed while the shared session remains valid. Preserve separate local
encryption/room passwords and application authorization.

Do not treat display names or client-supplied UUIDs as authorization. Keep
app-specific data keyed to `auth.uid()` and enforce access through RLS.

## Validation

`./run_tests.sh` requires only the existing Python test dependencies. The
repository has at most five Python tests; no Node test runtime or CDN-dependent test is required.
Python tests never contact production. They cover reviewed enrollment and
staging checks, including exclusion of account-free apps from shared sign-in.

Before rollout, use a staging database and HTTPS deployment:

- Sign in as an enabled SSO administrator, switch to an enabled regular user
  from account administration, and verify app permissions and the persona
  indicator. Return to the administrator account and confirm a regular user
  cannot switch personas or access account administration.
- Create a three-character account and an account with a username over 3,000
  characters; verify case-insensitive duplicate rejection and no email prompts.
- Sign in on the landing page. Open Folio, People, Pulse, Experiences and Weight
  Tracker without signing in again. Verify the same UUID/profile everywhere.
- Open account-free apps such as Market Map, Fund Map, Photo Gallery, Nexus and
  Signal. Verify no account control, account SDK or `/api/auth` requests.
- Create an account from an app; open a different app and verify its identity.
- Change/remove the photo and change the name; verify app profiles and other tabs.
- Invite a second username to a Folio space. Confirm it can edit, a third
  uninvited account cannot read it, and old email invites do not grant access.
- Verify People messages, private trips and encrypted journals are isolated
  between accounts. Weight Tracker must ask only for its local journal password.
- Sign out, switch accounts, test expiry and browser Back in multiple tabs; no
  previous user's private content should remain displayed.
