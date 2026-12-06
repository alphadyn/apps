# Folio

[Open Folio](https://alphadyn.github.io/apps/folio/) · [App catalog](../index.html)

A collaborative content desktop for invitation-only teams. Folio is an independent static app; it does not replace Nexus or change its data.

## What you can do

- Use the repository's shared username/password sign-in; email usernames are optional, public, and unverified. A landing-page session is accepted automatically.
- Create private spaces and invite collaborators by shared username. Owners add invitations under **Members & invites**, then share the app URL themselves. Invitees sign in (or select Refresh if already signed in) to accept their invitations.
- Organize files in nested folders; search titles and descriptions; switch between grid and list views.
- Write plain text, or rich-text documents with headings, emphasis, lists, indentation, typefaces, sizes, and undo/redo. Formatting buttons show the state at the selection or caret. Increase or decrease indentation on paragraphs and list items; indentation is retained in Folio and HTML but may be lost in other exports. Select text, choose or enter a typeface and select **Apply font**, or choose a size; with a caret, formatting applies to subsequent text. The suggested fonts are not bundled: any entered font must be installed on the viewing device, otherwise the browser substitutes another. Import Word, OpenDocument, RTF, Markdown, and HTML into the document editor.
- Edit spreadsheets in a dedicated paginated cell grid with multiple sheets, common same-sheet formulas, rectangular clipboard paste, and editable sheet names. Drag row/column header edges to resize them. The + controls stay pinned at the right end of the column headers and after the last row in the row-header gutter while scrolling; the row control is available on the last page. Click to append one row or column, or drag to add/remove trailing rows/columns (contracting removes their contents). Click row/column headers to select them; clicking outside the spreadsheet clears its selection. Select a range with Shift-click or Shift+arrow keys, then apply a value or formula to every selected cell; relative formula references adjust from the range's anchor cell.
- Build presentations in a dedicated slide editor with titles, body text, speaker notes, three themes, slide ordering, duplication, and a responsive preview.
- Convert documents, spreadsheets, and presentations entirely in the browser. Choose an export format for the current editor; review the [compatibility matrix](#format-compatibility) before converting. Imports require confirmation when conversion is lossy; keep original files.
- Upload other file types as original files (up to 5 MB). Images, audio, and video can be previewed when the browser supports their media type and codec. Trim audio to uncompressed WAV, or trim video to WebM using browser capture and real-time playback where supported; clip length, codec support, and timing vary by browser, and the result must fit the 5 MB limit. Save to replace the stored file, and export the original first if needed. You can also use **Replace with an edited file** to save changes made in another application. If a recognized format fails conversion, you can choose to keep the original instead.
- Upload PDFs, preview their pages with Previous/Next controls, and download the original file. PDFs appear in Documents, Desktop, folders, and the Content manager; edit their title, description, and publishing status without altering the PDF bytes. Editing existing PDF text/images, annotations, and saving viewer form changes are not supported. If previewing is unavailable on your browser/device, use **Open the original in a new tab** or **Export**. Password-protected or malformed files may require a desktop PDF reader; upload validation checks the PDF signature, not every internal object.
- Upload ZIP-packaged Apple Pages (`.pages`), Numbers (`.numbers`), and Keynote (`.key`) files and export the original bytes. Pages files with an embedded JPEG show that original preview, typically of the first page; it may be stale or incomplete. Use **Convert to editable copy** to create and open a separate, simplified Folio item; export that item to OpenDocument or another supported format. Native Apple content editing remains unavailable.
- Upload PNG/JPEG images; rotate, flip, adjust brightness, and export edited images. Raster editing is limited to 24 megapixels.
- Create, preview, and edit SVG designs as source. SVGs are rendered only as images, never inserted into the page DOM.
- Manage Draft, In review, and Published states with descriptions in **Content manager**. These are editorial states, not public access grants or a public website publishing system.
- Create a direct download link from an item's details. **Anyone with the link** can download the latest saved version without signing in, regardless of publishing status; turn it off to revoke access. Deleting the item also invalidates its link. Links are unavailable in the local demo. Original files download unchanged; Folio documents download as HTML, and spreadsheets and presentations as Folio JSON. Unsaved changes are not shared.
- Export documents to DOCX, ODT, FODT, RTF, Markdown, HTML, TXT, and PDF; workbooks to Excel/OpenDocument/delimited formats; and slides to PowerPoint/OpenDocument and portable outlines. Legacy binary `.doc` export is not provided: choose **RTF (legacy Word)** instead. Folio never disguises HTML/RTF as `.doc`.
- Drag a file or folder onto a folder to move it. Drop onto **All files** or a parent breadcrumb to move it back up; dropping on the workspace background keeps it in the current folder. Moves are immediate, with no confirmation dialog. Folder cycles are rejected. The **File actions** button also offers Rename, Move, Delete (empty folders only), and Duplicate (files only). External files dropped on a folder are uploaded into that folder.

Every member can view, edit, and delete items in their space. Only owners can invite. Removing members, transferring ownership, account deletion, and password recovery currently require Supabase administration; there is no in-app management UI for these operations.

## Backend setup

1. Use the repository's shared Supabase project. Follow the [shared account deployment and migration guide](../auth/README.md).
2. Run [supabase-schema.sql](supabase-schema.sql) in its SQL Editor. The script is transactional, additive, and rerunnable. It creates only `folio_*` objects; it does not touch other apps' tables or storage.
3. Apply [../auth/schema.sql](../auth/schema.sql), then [../auth/folio.sql](../auth/folio.sql). The latter replaces email-based authorization RPCs with shared-account membership and username invitations. Reapply it after rerunning the base Folio schema.
4. Configure the repository-root Vercel endpoints as documented in the shared guide, including `api/folio-download.js` for public downloads. SMTP and user email verification are not needed.
5. [supabase-config.js](supabase-config.js) reads the shared public configuration. **Never use a service-role key in the browser.**
6. On GitHub Pages, open `/apps/folio/`. Create two shared accounts. Create a space as the first, invite the second username, and sign in as the second in a separate browser profile. Confirm both can edit the same document, while an uninvited third account cannot access it.

The header brand returns to Folio's entry URL. Leaving with unsaved edits triggers a browser confirmation.

## Persistence and collaboration

Content is stored in the `folio_entries` Postgres table, including images and PDFs as data URLs. Uploads are limited to 5 MB per file; this simple architecture suits small editorial teams, not large asset libraries. Database constraints also cap stored content. No Storage bucket or external document service is needed. PDF previews render locally using Mozilla's Apache-2.0-licensed PDF.js (`pdfjs-dist` 6.5.438), loaded on demand from jsDelivr with its worker/font resources. Internet access to that CDN is needed for previews; documents themselves are never sent there. A page is rendered at a time with a four-megapixel canvas limit. Temporary local Blob URLs and PDF worker resources are released when switching items, closing the editor, or logging out.

**Existing installations:** rerun [supabase-schema.sql](supabase-schema.sql) to enable file moves, including destination validation and folder-cycle prevention, and before uploading other file types, Apple files, or creating/importing spreadsheets or presentations (or PDFs on older installs). Then reapply the shared auth migrations above. The base schema adds the `file`, `iwork`, `spreadsheet`, and `presentation` kinds without changing existing records, membership, or revisions. Spreadsheet and slide models are versioned JSON stored in the same table and use the same membership, revision checks, folders, and CMS workflow as documents.

## Format compatibility

These are **basic browser conversions**, not a full Microsoft Office/LibreOffice replacement. An extension in the import list means Folio reads that format into its own editor, not that it preserves every original feature. Converted uploads do not retain their originals; uploads stored as original files, PDFs, Apple files, and images do. Download Google Docs/Sheets/Slides content as DOCX/XLSX/PPTX before importing; Folio does not connect to Google Drive or Microsoft 365.

| Editor | Imports | Exports |
| --- | --- | --- |
| Document | DOCX, DOTX, ODT, OTT, FODT, RTF, MD, MARKDOWN, HTML, HTM | DOCX, ODT, FODT, PAGES, RTF, MD, HTML, TXT, PDF |
| Plain text | TXT; existing Markdown source entries remain text | Original text with its filename |
| Spreadsheet | XLSX, XLS, XLSB, XLSM, XLTX, ODS, OTS, FODS, CSV, TSV, DIF, SYLK/SLK | XLSX, ODS, FODS, NUMBERS, XLS, XLSB, CSV, TSV, DIF, SYLK, HTML, PDF, Folio JSON |
| Presentation | PPTX, PPSX, POTX, ODP, OTP, FODP, Folio `.slides.md` outlines | PPTX, ODP, FODP, KEY, PDF, HTML, `.slides.md`, TXT, Folio JSON |
| Native backups | Folio workbook/presentation `.folio.json` and Folio-generated HTML with embedded editable backup data | JSON and HTML preserve the complete Folio model, not omitted original office features |
| Apple iWork files | ZIP-packaged PAGES, NUMBERS, KEY | Original bytes, or convert an editable copy for export to open formats |
| PDF/image/design | PDF, PNG, JPG/JPEG, SVG | Original PDF; edited PNG/JPEG; SVG source |

Encrypted/password-protected office conversions, legacy binary Word DOC/PowerPoint PPT, embedded objects/macros, and full-fidelity office conversions are not supported. Apple files are stored without parsing their contents; ZIP preflight checks package limits, not whether the file opens in an Apple app. Apple directory-based bundles must first be saved as a single file; package uploads are limited to 5 MB. Files with misleading extensions or malformed data may be rejected by the relevant parser. No macros or imported formulas execute as JavaScript.

### Apple conversions

Open an uploaded Apple file and select **Convert to editable copy**. This creates a separate Folio item without changing the original. Open the copy and choose ODT, ODS, or ODP (or another supported export). Conversely, open an editable document, spreadsheet, or presentation and choose Pages, Numbers, or Keynote in **Export format**. The resulting Apple file is a new basic document, not the original. Review every conversion and retain the original.

Pages conversion uses Markdown: basic text, headings and some emphasis survive, while layout, images, typefaces, sizes, underline and other formatting may be lost. Numbers conversion puts each table in a separate worksheet, up to 20 worksheets, 10,000 cells, 2,000 rows and 100 columns per table; sheets without tables are rejected. Formula results become values, dates become ISO text, durations become seconds, and formulas, styles and charts are lost. Formulas without cached results block conversion; open and recalculate the file in Numbers first. Formula errors block Numbers export. Keynote conversion retains title, body, additional text boxes and notes for each slide, but not tables, layouts, images, animations or themes. Folio's editor limits also apply. Modern Snappy-compressed iWork packages are supported; legacy, encrypted, unsupported-compression and malformed files are rejected. Conversion uses `cupertino-files` 0.7.0 (MIT), loaded from jsDelivr; file contents remain in the browser. The converter uses archive and IWA expansion limits but cannot guarantee visual fidelity or recognize every feature.

Pages conversion reads simple body-only documents directly, retaining paragraphs, empty paragraphs, basic emphasis, supported typeface names and sizes, sRGB and Display P3 text colors and uppercase styling, and supported paragraph spacing and page margins. Common Avenir Next PostScript face names are mapped to the family and weight used by browsers; the font must be installed locally, and unsupported faces may be substituted. Decorative shapes are not copied. Documents with lists or additional content use Markdown conversion; when its text check fails, conversion stops if the literal fallback cannot safely preserve the additional content. Page breaks, shapes, images and other formatting may be lost. Page layout is approximate and may reflow; Folio and HTML retain these basic visual properties, but other exports may not. These checks do not detect every unsupported feature or guarantee a complete conversion.

Pages export writes simple paragraphs directly, preserving literal text, line breaks, headings and supported character formatting. Lists still use Markdown; export stops if the resulting text differs. Indentation and list formatting may be lost. Numbers and Keynote exports reopen the generated file to check values, slide text and notes; Numbers formulas are still exported as calculated values. These checks use the conversion library, not Apple applications, and do not guarantee visual fidelity or compatibility with every Apple version.

### Spreadsheet limits and conversions

- Up to **20 sheets**, **2,000 rows and 100 columns per sheet**, **50,000 total cells**, and **5 MB** of versioned JSON. Oversized files are rejected rather than silently truncated. The grid displays 30 rows at a time; use Previous/Next rows and the horizontal scroller on mobile. The toolbar provides cut, copy, paste, clear, and delete for the current selection. Clearing or deleting cells removes their contents; deleting selected rows or columns removes those axes and shifts the remaining rows up or columns left. Copy and cut selected cells, rows, or columns with the usual keyboard shortcuts. Paste tab/newline-delimited clipboard ranges from the focused cell or selected row/column. Drag the move handle in a cell, or drag row/column headers, to move the selected cells or axes.
- Cell values include text, numbers, booleans, blanks, and formulas. Prefix input with `'` for literal text. Imported CSV/TSV cells remain text to avoid silently changing identifiers, leading zeroes, dates, or formula-like strings.
- Formula fill handles copy formula expressions and shift relative cell references while preserving `$`-absolute column and row references. Drag from a formula cell to expand it vertically or horizontally. Unsupported and cross-sheet formulas may still remain in a filled copy but will show the existing bounded-calculator errors.
- Formula evaluation is a bounded subset: arithmetic, same-sheet cell/range references, and `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `COUNTA`, `AND`, `OR`, `NOT`, `ROUND`, `ROUNDUP`, `ROUNDDOWN`, `ABS`, `INT`, `MOD`, `POWER`, `SQRT`, `CEILING`, `FLOOR`, `LEN`, `LEFT`, `RIGHT`, `MID`, `TRIM`, `LOWER`, `UPPER`, `CONCATENATE`, `VALUE`, `ISNUMBER`, and `ISTEXT`. Direct blank references use zero; blank entries in ranges remain blank. Conditional/lazy functions such as `IF`/`IFERROR`, `ISBLANK`, cross-sheet/external references, arrays, unsupported functions, cycles, and excessive complexity show errors, never stale cached values. This is not an Excel-compatible calculation engine; verify important calculations in an office app. Formula results appear in cells and the focused-cell result bar. Unsupported formulas remain editable and can be exported to XLSX/ODS/FODS for calculation in an office app.
- **XLSX, ODS, FODS, JSON, and Folio HTML** preserve formula expressions. **XLS/XLSB exports are calculated-values-only**, a limitation of the browser writer; the selector labels and confirmation make this explicit. CSV/TSV/DIF/SYLK export only the selected sheet's calculated values. Formula errors become visible error values; errors without an Office equivalent use `#VALUE!`. Check calculations before exporting. XLSX is preferred over legacy formats.
- CSV/TSV exports use UTF-8 with a BOM. Potential formula-like literal text is prefixed with `'` to reduce spreadsheet formula-injection risk; that prefix is intentional and may remain visible in other readers. DIF/SYLK have limited Unicode interoperability.
- Styling, merged cells, rich text, number/date formatting, charts, macros, validations, hyperlinks, external connections, and pivot tables are not retained. Array formulas are rejected rather than silently flattened. Date serial values may appear as numbers because source number formats are not retained. This is a values/formulas editor, not a financial-modeling engine.
- Workbook PDF exports all sheets in landscape with pagination and supports at most **12 columns per sheet**. Use XLSX for wide sheets. PDF font-coverage limitations below apply.

### Presentation limits and conversions

- Up to **200 slides**, a **300-character title**, **20,000 characters each of body text and notes per slide**, and **5 MB** of JSON. Add, duplicate, reorder, and delete slides; edit notes separately from the visible slide.
- PPTX/ODP/FODP imports extract basic text and notes in slide order. PPTX table cells are converted to text rows; their layout and formatting are lost. Text boxes become a title/body outline; diagrams, other tables, media, animations, original positioning, fonts, master layouts, and themes are omitted. Export creates a new 16:9 text deck, not the original slide composition.
- PPTX/ODP/FODP preserve basic slide text and notes. JSON/Folio HTML preserve the exact Folio model, including its selected theme. ODP theme styling is basic and may differ by reader.
- PDF uses one landscape page per slide and omits notes. To prevent clipping, PDF export rejects titles over 160 characters or body text exceeding 20 estimated lines (approximately 80 characters per line). Split long slides or use PPTX/HTML. PDF font limitations apply.
- Markdown (`.slides.md`) and TXT are visible-text outlines separated by `---`; they do not retain notes/themes. Import `.slides.md` to reopen an outline as a presentation; ordinary `.md` opens as a document. HTML is a standalone scrollable/printable deck and includes notes in collapsible sections plus an editable Folio backup. **Do not share an HTML/JSON/PPTX/ODP/FODP file if its speaker notes are confidential**; use PDF or text outlines without notes instead.

### Browser libraries and safety limits

All conversion runs locally. Only pinned libraries/fonts are downloaded; file content is never sent to those CDNs or a conversion service. Browser imports require an internet connection to load the relevant library on first use; Folio is not an offline application.

| Library | Pinned version | Purpose / license |
| --- | --- | --- |
| fflate | 0.8.2 | ZIP packages / MIT |
| Mammoth | 1.11.0 | DOCX/DOTX import / BSD-2-Clause |
| rtf.js | 3.0.9 | RTF import / MIT, bundled js-codepage Apache-2.0 |
| marked | 15.0.12 | Markdown import / MIT |
| Turndown | 7.2.0 | Markdown export / MIT |
| SheetJS CE | 0.20.3 | Workbook formats / Apache-2.0 |
| hot-formula-parser | 4.0.0 | Bounded formula subset / MIT |
| PptxGenJS | 4.0.1 | PPTX generation / MIT, bundled JSZip MIT/GPL dual license |
| pdfmake | 0.2.20 | PDF generation / MIT, bundled Roboto Apache-2.0 |
| PDF.js | 6.5.438 | Uploaded/exported PDF reading / Apache-2.0 |

Scripts come from jsDelivr, except SheetJS from `cdn.sheetjs.com`; fonts/worker resources are fetched as needed. Script loading has an explicit timeout/retry path. Office archive preflight limits declared expansion to 40 MB, 8 MB per part, and 2,048 parts; parsed XML is bounded and rejects entities/document types. ODT uses the tighter limits below. These bounds are intended for small team files, not arbitrary-sized or hostile archive processing. DOCX imports are sanitized before entering the editor; remote images and advanced features are not retained. JSON/HTML backups are shape-validated. Clipboard grid paste accepts a rectangular TSV-style block; quoted multiline CSV should be uploaded as a file instead.

### ODT conversion

ODT/OTT/FODT imports become regular Folio documents stored as sanitized HTML. Headings (levels 1–3), paragraphs, bold/italic/underline/strikethrough, line breaks, explicit spaces, and basic ordered/unordered nested lists are supported. ODF named and automatic text styles are resolved with limited inheritance. Tables are flattened, images/drawings become placeholders, and links become plain text. Fonts, colors, page geometry, headers/footers, embedded objects, comments, tracked changes, numbering restarts, and other advanced layout/features are not preserved. Export creates a new ODF 1.2 text package or flat XML document, not a byte-preserving copy of the input.

ZIP processing uses MIT-licensed `fflate` 0.8.2, loaded on demand from jsDelivr. Import/export happens locally; documents are never sent to the CDN. Imports are limited to 5 MB compressed, 256 archive entries, 20 MB declared expanded size, and 2 MB per required XML part and converted text. Only the MIME marker and required document/style/manifest XML parts are extracted. Entity declarations, malformed archives/XML, and encrypted files are rejected with explicit errors. ODT export also limits generated content XML to 2 MB. Unrecognized or unsupported content can still be omitted; review the converted document before publishing it.

### Word, PDF, and RTF exports

Open a rich-text document, choose its **Export format**, and select **Export**. Exports include the current unsaved editor content; exporting does not save to the workspace or change its revision. Existing uploaded PDFs still export their original bytes rather than running through document conversion.

- **DOCX (Word)** creates an actual OOXML ZIP package with document, style, relationship, and numbering parts. It preserves basic headings, paragraphs, typefaces, sizes (rounded to half points), paragraph indentation, bold/italic/underline/strikethrough, line breaks, tabs, Unicode text, and nested numbered/bulleted lists (up to nine levels).
- **PDF** creates a searchable, paginated A4 document with basic formatting and lists, using MIT-licensed `pdfmake` 0.2.20 and its bundled Roboto fonts, loaded on demand from jsDelivr. Text and document data stay in the browser. Exports containing non-ASCII text are checked against text extracted from the generated PDF; export stops if a character cannot be recovered. The check is not a visual or shaping guarantee: complex scripts can still render incorrectly. Use another format if a character is rejected. Imported PDFs retain their original bytes; upload checks the signature and size, not the complete file structure. Preview is read-only and can fail for encrypted or malformed files. This is not a full-fidelity print-layout or arbitrary-font renderer.
- **RTF (legacy Word)** creates a genuine `.rtf` file readable by Word and many older office editors. It includes Unicode escapes, basic emphasis, paragraph headings, and indented list text. List numbers/bullets are literal text rather than editable office numbering definitions.
- **ODF Text (.odt)** remains the basic OpenDocument Text package described above, not an `.odf` formula file.

Conversion is limited to the content and formatting supported by Folio's editor; tables, images, comments, tracked changes, original page layout, and advanced office features are not supported. DOCX table cells are imported as text rows with a warning; table layout, formatting and merges are lost. DOCX/PDF/RTF conversion accepts up to 2 MB of rich text with bounded nesting/complexity. CDN failures are surfaced explicitly; no alternative format is silently downloaded. No conversion backend or npm installation is required; the allowed-kind schema update is required for spreadsheet/presentation storage.

Typeface and text size are retained in Folio documents and HTML exports. Other document formats can lose these attributes during import or export; PDF uses its bundled Roboto font. Font availability varies between devices, so a saved font name does not guarantee the same appearance for collaborators.

The workspace checks for changes every 12 seconds while visible and supports manual refresh. Open editors are never silently replaced. Saves and deletes compare the revision originally opened with the server revision; a database trigger increments revisions atomically. If someone else saves first, the later save is rejected. Export your edits, then **Load latest** and reconcile them manually. This is shared, conflict-safe editing, **not** simultaneous character-by-character co-authoring, CRDT merging, presence, or edit history.

Workspace rows are protected by authenticated membership RLS, not UI-only filters. Membership/invitation writes are restricted to narrowly scoped server functions. Invitation acceptance resolves the authenticated shared account's username or reviewed alias. Email addresses are not verified; confirm the intended account before inviting. No anonymous access is granted.

Login credentials are not retained. Auth tokens are stored in tab-scoped `sessionStorage` to restore a refresh and removed after successful server logout. A failed logout stays visible and does not pretend the server session ended. Closing a tab clears its locally stored session. There is no cross-tab token synchronization.

**Explore a local demo** is explicitly separate from authenticated data. It requires no configuration, uses only memory, cannot send invitations, and loses edits on reload or logout.

## Local preview and validation

Use the repository's **Preview apps portfolio** VS Code task, or:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/folio/`. Run the repository's Python tests with `./run_tests.sh`. The staging regression checks deployed assets and UI element references. Verify conversion round trips and drag-and-drop manually when changing those features. Perform the two-account check above before production. The repository-wide test count is capped at five. Tests are excluded from the deployed site.

No build, npm installation, Node tests, or application server is required. GitHub Pages serves the frontend. Supabase supplies Auth and Postgres; conversion libraries load on demand. See [deployment guidance](../DEPLOYMENT.md).
