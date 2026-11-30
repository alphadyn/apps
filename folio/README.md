# Folio

[Open Folio](https://alphadyn.github.io/apps/folio/) · [App catalog](../index.html)

A collaborative content desktop for invitation-only teams. Folio is an independent static app; it does not replace Nexus or change its data.

## What you can do

- Sign up, confirm your email, log in, and log out using Supabase Auth.
- Create private spaces and invite collaborators by verified email. Owners add invitations under **Members & invites**, then share the app URL themselves. Folio does not send invitation emails. Invitees sign in (or select Refresh if already signed in) to accept their invitations.
- Organize files in nested folders; search titles and descriptions; switch between grid and list views.
- Write plain text and Markdown source, or rich-text documents with headings, emphasis, lists, and undo/redo.
- Import basic OpenDocument Text (`.odt`) files into the document editor, edit them collaboratively, and export any rich-text document as **HTML** or **ODT** using the export-format selector. Import requires confirmation: the original ODT is not retained and advanced features may be lost. Keep your original file. `.ods` spreadsheets, `.odp` presentations, templates, flat XML ODF, encrypted documents, and full-fidelity office editing are not supported.
- Upload PDFs, preview their pages with Previous/Next controls, and download the original file. PDFs appear in Documents, Desktop, folders, and the Content manager; edit their title, description, and publishing status without altering the PDF bytes. Editing existing PDF text/images, annotations, and saving viewer form changes are not supported. If previewing is unavailable on your browser/device, use **Open the original in a new tab** or **Export**. Password-protected or malformed files may require a desktop PDF reader; upload validation checks the PDF signature, not every internal object.
- Upload PNG/JPEG images; rotate, flip, adjust brightness, and export edited images. Raster editing is limited to 24 megapixels.
- Create, preview, and edit SVG designs as source. SVGs are rendered only as images, never inserted into the page DOM.
- Manage Draft, In review, and Published states with descriptions in **Content manager**. These are editorial states, not public access grants or a public website publishing system.
- Export text, SVG, PNG/JPEG, HTML, and basic ODT documents. HTML/ODT imports and exports provide portable word-processing content; binary Microsoft Word `.doc`/`.docx` files are **not** supported.
- Rename items and delete them from their editor. Use the details button on folders to rename or delete empty folders. Folder placement is chosen at creation; moving items is not currently supported.

Every member can view, edit, and delete items in their space. Only owners can invite. Removing members, transferring ownership, account deletion, and password recovery currently require Supabase administration; there is no in-app management UI for these operations.

## Backend setup

1. Create a Supabase project, or use an existing project you administer.
2. Run [supabase-schema.sql](supabase-schema.sql) in its SQL Editor. The script is transactional, additive, and rerunnable. It creates only `folio_*` objects; it does not touch other apps' tables or storage.
3. Enable **Email** authentication and **Confirm email**. Configure your production SMTP provider and auth rate limits before inviting a team.
4. Set Supabase **Site URL** to `https://alphadyn.github.io/apps/folio/` (or your deployed app URL). Allow that URL and your local development URL in Auth redirect URLs.
5. Add the public project URL and publishable/anon key to [supabase-config.js](supabase-config.js). **Never use a service-role key.** The configuration intentionally ships empty, so Folio will not connect to another app's database accidentally.
6. Serve the repository and open `/folio/`. Create two verified accounts. Create a space as the first, invite the second account's email, and sign in as the second in a separate browser profile. Confirm both can edit the same document, while an uninvited third account cannot access it.

The header brand returns to Folio's entry URL. Leaving with unsaved edits triggers a browser confirmation.

## Persistence and collaboration

Content is stored in the `folio_entries` Postgres table, including images and PDFs as data URLs. Uploads are limited to 5 MB per file; this simple architecture suits small editorial teams, not large asset libraries. Database constraints also cap stored content. No Storage bucket or external document service is needed. PDF previews render locally using Mozilla's Apache-2.0-licensed PDF.js (`pdfjs-dist` 6.5.438), loaded on demand from jsDelivr with its worker/font resources. Internet access to that CDN is needed for previews; documents themselves are never sent there. A page is rendered at a time with a four-megapixel canvas limit. Temporary local Blob URLs and PDF worker resources are released when switching items, closing the editor, or logging out.

**Existing installations:** rerun [supabase-schema.sql](supabase-schema.sql) before uploading PDFs. It updates the allowed item kinds without changing existing records, membership, or revisions.

### ODT conversion

ODT imports become regular Folio documents stored as sanitized HTML, so existing document permissions, folders, CMS statuses, conflict checks, and exports apply without a database migration. Headings (levels 1–3), paragraphs, bold/italic/underline/strikethrough, line breaks, explicit spaces, and basic ordered/unordered nested lists are supported. ODF named and automatic text styles are resolved with limited inheritance. Tables are flattened, images/drawings become placeholders, and links become plain text. Fonts, colors, page geometry, headers/footers, embedded objects, comments, tracked changes, numbering restarts, and other advanced layout/features are not preserved. Export creates a new ODF 1.2 text package, not a byte-preserving copy of the input.

ZIP processing uses MIT-licensed `fflate` 0.8.2, loaded on demand from jsDelivr. Import/export happens locally; documents are never sent to the CDN. Imports are limited to 5 MB compressed, 256 archive entries, 20 MB declared expanded size, and 2 MB per required XML part and converted text. Only the MIME marker and required document/style/manifest XML parts are extracted. Entity declarations, malformed archives/XML, and encrypted files are rejected with explicit errors. ODT export also limits generated content XML to 2 MB. Unrecognized or unsupported content can still be omitted; review the converted document before publishing it.

The workspace checks for changes every 12 seconds while visible and supports manual refresh. Open editors are never silently replaced. Saves and deletes compare the revision originally opened with the server revision; a database trigger increments revisions atomically. If someone else saves first, the later save is rejected. Export your edits, then **Load latest** and reconcile them manually. This is shared, conflict-safe editing, **not** simultaneous character-by-character co-authoring, CRDT merging, presence, or edit history.

Workspace rows are protected by authenticated membership RLS, not UI-only filters. Membership/invitation writes are restricted to narrowly scoped server functions. Invitation acceptance checks the confirmed email against `auth.users`. No anonymous access is granted.

Login credentials are not retained. Auth tokens are stored in tab-scoped `sessionStorage` to restore a refresh and removed after successful server logout. A failed logout stays visible and does not pretend the server session ended. Closing a tab clears its locally stored session. There is no cross-tab token synchronization.

**Explore a local demo** is explicitly separate from authenticated data. It requires no configuration, uses only memory, cannot send invitations, and loses edits on reload or logout.

## Local preview and validation

Use the repository's **Preview apps portfolio** VS Code task, or:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/folio/`. Run the repository's Python tests with `./run_tests.sh`. The staging regression checks deployed assets and UI element references. In a local browser console, run `import("./tests/workspace.test.js").then(m => m.runWorkspaceTests())` to exercise ODT round trips, ZIP/XML rejection and packaging, sanitization, image/PDF validation, PDF byte preservation and preview cleanup, conflict responses, errors, token refresh, and logout using a deterministic fetch stub. It does not contact Supabase; ODT checks load the pinned ZIP library from the CDN. These tests do not exercise PostgreSQL/RLS; perform the two-account check above before production. Tests are excluded from the deployed site.

No build, npm installation, Node tests, or application server is required. GitHub Pages serves the frontend. Supabase supplies Auth and Postgres; PDF.js and fflate are loaded from their pinned CDN versions when needed. See [deployment guidance](../DEPLOYMENT.md).
