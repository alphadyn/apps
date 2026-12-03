# People

**Live app:** [Open People](https://alphadyn.github.io/apps/people/)

> Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

People is a professional community with public profiles, searchable skills and experience, resume/CV links, a project gallery, and private one-to-one messages. Email and SMS links open the visitor's own email or messaging application; People does not send email or texts itself.

## Set up the live platform

1. Follow the [shared account deployment and migration guide](../auth/README.md). People previously used a different Supabase project; migrate its identities and data explicitly before switching users.
2. In the shared project's SQL editor, run [supabase-schema.sql](supabase-schema.sql), then [communities-schema.sql](communities-schema.sql). Both preserve existing records. Apply the shared account schema afterward.
3. [config.js](config.js) reads the repository's single public project configuration. **Never put a service-role or secret key in browser code.**
4. Serve People at `/apps/people/` on GitHub Pages with the shared Vercel account endpoint configured. Sign-in/create-account use usernames or unverified email addresses; existing landing-page sessions are accepted automatically. Email usernames are public. Shared name/photo changes are made with the account control; People retains professional details, communities, gallery and messages.

Existing deployments using `kinship_*` tables must run [rename-kinship-to-people.sql](rename-kinship-to-people.sql) before deploying this version. The migration renames tables and associated objects in place, preserving data and access policies. Back up the database first and coordinate the migration with deployment: older app versions cannot use the renamed tables. It stops if both old and new table names already exist.

Existing People deployments must rerun [communities-schema.sql](communities-schema.sql) to enable creator-only community editing and deletion. This does not remove existing community records.

Without configuration, the app clearly labels its sample profiles and communities as preview data; accounts, community actions, and messages will not work. The Supabase JavaScript client and fonts are loaded from CDNs, so an internet connection is required. Images are externally hosted URLs and may reveal visitors' IP addresses to their hosts.

The public app URL includes static Open Graph and Twitter metadata and a 1200 × 630 PNG for link previews in messaging apps that support them. Preview appearance and caching depend on the receiving app; SMS itself does not guarantee a preview. The image is generated with `python3 people/generate_social_preview.py` (requires Pillow). The metadata points to the GitHub Pages deployment; change the canonical, Open Graph, and Twitter URLs if deploying elsewhere. The preview represents People as a whole, not individual profiles.

## How it works

- Anyone can browse and search public profiles. Signed-in users can create and edit their own profile, including experience, education, skills, a public CV URL and optional public email and phone. Only enter contact details you intend to publish.
- Gallery entries use public HTTP(S) image URLs. Members can add and remove their own entries; files are not uploaded to People.
- Communities, their member lists, and posts are public. Signed-in users with profiles can create, join, and leave communities; creators are joined automatically. The creator can open a community and use **Edit community** to change its name, description, or public HTTP(S) image URL, or **Delete community** to permanently remove it along with its memberships and posts. These controls remain available to the creator after leaving. Members can post and authors can remove their own posts, including after leaving. There are no private groups, replies, or moderation controls. Community views refresh on navigation and after actions, not in real time.
- Signed-in members with profiles can send in-app messages to other members. Database policies restrict message reads to the sender and recipient and restrict sending to the authenticated sender. The inbox loads the latest 1,000 messages across the account and refreshes when opened or after sending; it is not realtime. Messages are stored in Supabase, not end-to-end encrypted.
- Profile search currently loads public profiles into the browser and filters locally. Community lists, members, and posts are also loaded into the browser in pages. This is suitable for small communities; large deployments need server-side search, incremental display, abuse prevention, moderation, retention controls, and a production privacy policy.
- Select the People brand to return to the app entry page.

The database policies enforce ownership and message privacy, but a production deployment still requires operational security, moderation, backups, and monitoring. This app does not provide account deletion, blocking, message deletion, or a recovery UI; manage accounts through Supabase until those workflows are added.
