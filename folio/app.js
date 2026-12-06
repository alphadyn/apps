import {
  Client,
  MAX_BYTES,
  kinds,
  sanitizeHTML,
  validFontName,
  svgURL,
  imageURL
} from "./client.js";
import {
  demoEntries
} from "./demo.js";
import { PDFPreview, pdfBlob, readPDF } from "./pdf.js";
import { documentFilename, exportDocument } from "./document-export.js";
import { DOCUMENT_IMPORTS, DOCUMENT_WARNING, importDocument } from "./document-import.js";
import { newWorkbook, importWorkbook, exportWorkbook, formulaLibrary, SHEET_IMPORTS, SHEET_EXPORTS, SHEET_WARNING } from "./spreadsheet.js?v=9";
import { newPresentation, importPresentation, exportPresentation, SLIDE_IMPORTS, SLIDE_EXPORTS, SLIDE_WARNING } from "./presentation.js";
import { parseProductivity, productivityFilename, importProductivityHTML } from "./productivity.js?v=5";
import { SpreadsheetEditor, PresentationEditor } from "./productivity-editors.js?v=36";
import { IWORK_TYPES, convertIwork, exportIwork, iworkBlob, iworkExtension, pagesPreview, readIwork } from "./iwork.js?v=5";
import { updateDocumentToolbar } from "./document-toolbar.js";
import { FILE_DRAG_TYPE, bindFileDropTarget, validateMove } from "./file-move.js";
import { fileBlob, readFile } from "./file.js";
import { trimAudio, trimVideo } from "./media-trim.js";

const $ = id => document.getElementById(id);
const client = new Client();
const pdfPreview = new PDFPreview($("pdfPreview"), $("openPDF"), {
  status: $("pdfStatus"), previous: $("pdfPrevious"), next: $("pdfNext"), label: $("pdfPage"),
});
const state = {
  demo: false,
  spaces: [],
  space: null,
  entries: [],
  folder: null,
  section: "desktop",
  editor: null,
  dirty: false,
  busy: false,
  generation: 0
};
const sectionTitles = {
  desktop: "Your desktop",
  documents: "Ideas, in every format",
  images: "A little visual inspiration",
  cms: "Content manager"
};
const sectionNames = {
  desktop: "Desktop",
  documents: "Documents",
  images: "Images & designs",
  cms: "Content manager"
};
let toastTimer;
let rasterSource = "";
let rotation = 0;
let flipped = false;
let brightness = 100;
let productivityEditor = null;
let editorSelection = null;
let pagesPreviewURL = null;
let pagesPreviewGeneration = 0;
let itemMenuEntry = null;
let filePreviewURL = null;
let fileContent = "";
let linkRequest = 0;
const documentFormats = { docx: "Microsoft Word (.docx)", odt: "OpenDocument Text (.odt)", fodt: "Flat OpenDocument Text (.fodt)", pdf: "PDF (.pdf)", rtf: "Microsoft Word-compatible RTF (.rtf)", pages: "Apple Pages (basic conversion)", html: "HTML (.html)", md: "Markdown (.md)", txt: "Plain text (.txt)" };

function notify(message, error = false) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").classList.toggle("error", error);
  $("toast").hidden = false;
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, error ? 10000 : 4500);
}

function report(error) {
  console.error(error);
  notify(error.message || "Something went wrong. Please try again.", true);
}

function button(text, action, className = "") {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  element.className = className;
  element.addEventListener("click", () => Promise.resolve().then(action).catch(report));
  return element;
}

function element(tag, className = "", text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function displayDate(date) {
  return new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}
async function confirmAction(title, text) {
  $("confirmTitle").textContent = title;
  $("confirmText").textContent = text;
  const dialog = $("confirmDialog");
  dialog.returnValue = "cancel";
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), {
    once: true
  }));
}
async function discard() {
  return !state.dirty || confirmAction("Discard unsaved changes?", "Your changes have not been saved. Export or save your work if you want to keep it.");
}
async function run(action) {
  if (state.busy) return;
  state.busy = true;
  const controls = [...document.querySelectorAll("button:not(#confirmDialog button), #spaceSelect, #fileInput, #editorDialog input, #editorDialog textarea, #editorDialog select")];
  const disabled = controls.map(control => control.disabled);
  const editable = $("richEditor").contentEditable;
  $("richEditor").contentEditable = "false";
  controls.forEach(control => {
    control.disabled = true;
  });
  try {
    await action();
  } catch (error) {
    report(error);
  } finally {
    state.busy = false;
    $("richEditor").contentEditable = editable;
    controls.forEach((control, index) => {
      control.disabled = disabled[index];
    });
  }
}

function markDirty() {
  state.dirty = true;
  $("editorFootnote").textContent = "Unsaved changes · Save when you're ready. Ctrl / ⌘ + S";
}

function plainContent(entry) {
  if (entry.kind !== "document") return entry.content;
  const div = document.createElement("div");
  div.innerHTML = sanitizeHTML(entry.content);
  return div.textContent;
}

function render() {
  $("spaceName").textContent = state.space?.name || "Your workspace";
  $("sectionName").textContent = sectionNames[state.section];
  $("pageTitle").textContent = sectionTitles[state.section];
  $("pageSubtitle").textContent = state.section === "cms" ? "From first thoughts to final drafts. Keep your publishing pipeline moving." : "Everything you're working on, thoughtfully in one place.";
  document.querySelectorAll("[data-section]").forEach(node => {
    const active = node.dataset.section === state.section;
    node.classList.toggle("active", active);
    if (active) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  });
  $("desktopCount").textContent = state.entries.length;
  const rootCrumb = button("All files", () => {
    state.folder = null;
    render();
  });
  bindFolderDropTarget(rootCrumb, null);
  $("breadcrumbs").replaceChildren(rootCrumb);
  if (state.section === "desktop" && state.folder) {
    const ancestors = [];
    const seen = new Set();
    let folder = state.entries.find(entry => entry.id === state.folder);
    while (folder && !seen.has(folder.id)) {
      ancestors.unshift(folder);
      seen.add(folder.id);
      folder = state.entries.find(entry => entry.id === folder.parent_id);
    }
    for (const ancestor of ancestors) {
      const crumb = button(ancestor.title, () => {
        state.folder = ancestor.id;
        render();
      });
      bindFolderDropTarget(crumb, ancestor.id);
      $("breadcrumbs").append(element("span", "muted", "/"), crumb);
    }
  }
  const query = $("search").value.trim().toLowerCase();
  const status = $("statusFilter").value;
  let entries = state.entries.filter(entry => {
    const originalDocument = entry.kind === "file" && /\.(?:docx?|dotx?|od[tp]|ott|fod[tp]|xlsx?|xls[mb]|xltx|ods|ots|fods|csv|tsv|pptx?|ppsx?|potx|odp|otp|fodp|pages|numbers|key|pdf|rtf|txt|md|markdown)$/i.test(entry.title);
    const originalImage = entry.kind === "file" && /^data:image\//i.test(entry.content);
    if (state.section === "documents" && !["text", "document", "spreadsheet", "presentation", "pdf", "iwork"].includes(entry.kind) && !originalDocument) return false;
    if (state.section === "images" && !["image", "svg"].includes(entry.kind) && !originalImage) return false;
    if (state.section === "cms" && entry.kind === "folder") return false;
    if (state.section === "desktop" && !query && entry.parent_id !== state.folder) return false;
    return (!query || `${entry.title} ${entry.description}`.toLowerCase().includes(query)) && (!status || entry.status === status);
  });
  entries = entries.sort((a, b) => {
    if (state.section === "desktop" && (a.kind === "folder") !== (b.kind === "folder")) return a.kind === "folder" ? -1 : 1;
    return $("sort").value === "name" ? a.title.localeCompare(b.title) : b.updated_at.localeCompare(a.updated_at);
  });
  $("fileGrid").replaceChildren(...entries.map(card));
  $("empty").hidden = entries.length > 0;
  $("empty").querySelector("h2").textContent = state.spaces.length ? (query || status ? "Nothing here just yet" : "A little room for your next idea") : "A new space for a fresh start";
  $("empty").querySelector("p").textContent = state.spaces.length ? "Create an item, upload a file, or try a different filter." : "Create your first space, or ask a space owner to invite your username.";
  $("resultCount").textContent = `${entries.length} ${entries.length === 1 ? "item" : "items"}`;
  $("footerCount").textContent = `${state.entries.filter(entry => entry.kind !== "folder").length} files · ${state.entries.filter(entry => entry.kind === "folder").length} folders`;
}

function card(entry) {
  const article = element("article", "file-card");
  article.draggable = true;
  article.addEventListener("dragstart", event => {
    if (state.busy || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(FILE_DRAG_TYPE, entry.id);
    event.dataTransfer.setData("text/plain", entry.title);
    article.classList.add("dragging");
  });
  article.addEventListener("dragend", () => {
    article.classList.remove("dragging");
    document.querySelectorAll(".drag-target").forEach(node => node.classList.remove("drag-target"));
  });
  if (entry.kind === "folder") bindFolderDropTarget(article, entry.id);
  const open = button("", () => {
    if (entry.kind === "folder") {
      state.section = "desktop";
      state.folder = entry.id;
      $("search").value = "";
      render();
    } else return run(() => openEditor(entry));
  }, "card-open");
  open.setAttribute("aria-label", `Open ${entry.title}`);
  const preview = element("div", `file-preview ${entry.kind}`);
  preview.setAttribute("aria-hidden", "true");
  if (entry.kind === "folder") preview.append(element("div", "folder-shape"));
  else if (["image", "svg"].includes(entry.kind)) {
    try {
      const image = new Image();
      image.src = imageURL(entry);
      image.alt = "";
      image.draggable = false;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        preview.textContent = "Preview unavailable";
      });
      preview.append(image);
    } catch (error) {
      preview.textContent = error.message;
    }
  } else if (["pdf", "iwork", "file"].includes(entry.kind)) {
    const paper = element("div", "preview-paper");
    paper.append(element("strong", "", kinds[entry.kind]), element("i"), element("i"), element("i"));
    preview.append(paper);
  } else if (["spreadsheet", "presentation"].includes(entry.kind)) {
    const paper = element("div", `preview-paper ${entry.kind}-paper`);
    paper.append(element("strong", "", kinds[entry.kind]), element("span", "", entry.title), element("i"), element("i"), element("i"));
    preview.append(paper);
  } else if (entry.kind === "document") {
    const paper = element("div", "preview-paper");
    paper.append(element("strong", "", entry.title), element("span", "", plainContent(entry).slice(0, 170)), element("i"), element("i"), element("i"));
    preview.append(paper);
  } else preview.append(element("div", "preview-code", entry.content.slice(0, 280)));
  const info = element("div", "file-info");
  const title = element("div", "file-title");
  title.append(element("span", "file-type-icon", {
    folder: "▱",
    document: "▤",
    spreadsheet: "▦",
    presentation: "▣",
    pdf: "▤",
    iwork: "▤",
    text: "≡",
    image: "▧",
    svg: "◇",
    file: "▤"
  } [entry.kind]), element("strong", "", entry.title));
  const meta = element("div", "file-meta");
  meta.append(element("span", "", `${kinds[entry.kind]} · ${displayDate(entry.updated_at)}`));
  if (entry.kind !== "folder") meta.append(element("span", `status ${entry.status}`, entry.status === "review" ? "In review" : entry.status));
  else {
    const count = state.entries.filter(item => item.parent_id === entry.id).length;
    meta.append(element("span", "", `${count} ${count === 1 ? "item" : "items"}`));
  }
  info.append(title, meta);
  open.append(preview, info);
  article.append(open);
  const details = button("⋯", () => {
    itemMenuEntry = entry;
    $("itemMenuTitle").textContent = entry.title;
    $("itemMenuDialog").showModal();
  }, entry.kind === "folder" ? "folder-details" : "item-details");
  details.setAttribute("aria-label", `File actions for ${entry.title}`);
  article.append(details);
  return article;
}
async function refreshEntries() {
  if (state.demo || !state.space) return;
  const generation = state.generation;
  const entries = await client.entries(state.space.id);
  if (generation !== state.generation) return;
  state.entries = entries;
  if (state.folder && !entries.some(entry => entry.id === state.folder)) state.folder = null;
  if (state.editor) {
    const latest = entries.find(entry => entry.id === state.editor.id);
    if (!latest || latest.revision !== state.editor.revision) $("conflict").hidden = false;
  }
  $("syncStatus").textContent = `Synced ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  render();
}
async function selectSpace(id) {
  state.generation++;
  state.space = state.spaces.find(space => space.id === id) || null;
  state.folder = null;
  state.entries = [];
  render();
  await refreshEntries();
}
async function start(demo = false) {
  state.demo = demo;
  if (demo) {
    state.spaces = [{
      id: "demo",
      name: "Studio North",
      owner_id: "demo"
    }];
    state.space = state.spaces[0];
    state.entries = demoEntries();
  } else {
    await client.rpc("accept_invites");
    state.spaces = await client.spaces();
    await selectSpace(state.spaces[0]?.id);
  }
  $("spaceSelect").replaceChildren(...state.spaces.map(space => new Option(space.name, space.id)));
  if (!state.spaces.length) $("spaceSelect").append(new Option("No spaces yet", ""));
  const email = demo ? "Alex Morgan" : client.session.profile.display_name || client.session.profile.username;
  $("accountName").textContent = email;
  $("avatar").textContent = $("memberBadge").textContent = email.slice(0, 2).toUpperCase();
  $("accountMode").textContent = demo ? "Exploring Folio" : "Signed in";
  $("connection").textContent = demo ? "A space to try things." : "Shared, not scattered.";
  $("connectionNote").textContent = demo ? "Local demo · not saved to a server." : "Changes checked every 12 seconds.";
  $("demoBanner").hidden = !demo;
  $("auth").hidden = true;
  $("workspace").hidden = false;
  window.scrollTo(0, 0);
  render();
}

function validateSize(content) {
  if (new Blob([content]).size > MAX_BYTES * 1.4) throw new Error("This item is too large. Use files smaller than 5 MB.");
}
async function createEntry(data) {
  if (!state.space) throw new Error("Create a space first using the sidebar.");
  validateSize(data.content);
  const entry = {
    ...data,
    id: crypto.randomUUID(),
    space_id: state.space.id,
    parent_id: Object.hasOwn(data, "parent_id") ? data.parent_id : (state.section === "desktop" ? state.folder : null)
  };
  const saved = state.demo ? {
    ...entry,
    revision: 1,
    updated_at: new Date().toISOString()
  } : await client.create(entry);
  state.generation++;
  state.entries.unshift(saved);
  render();
  return saved;
}

function clearPagesPreview() {
  pagesPreviewGeneration++;
  if (pagesPreviewURL) URL.revokeObjectURL(pagesPreviewURL);
  pagesPreviewURL = null;
  $("pagesPreview").removeAttribute("src");
  $("pagesPreview").hidden = true;
  $("pagesPreviewStage").hidden = true;
  $("pagesPreviewStatus").textContent = "";
}

async function showPagesPreview(content) {
  const generation = pagesPreviewGeneration;
  $("pagesPreviewStage").hidden = false;
  $("pagesPreviewStatus").textContent = "Loading embedded preview...";
  try {
    const blob = await pagesPreview(content);
    if (generation !== pagesPreviewGeneration) return;
    if (!blob) {
      $("pagesPreviewStatus").textContent = "This file has no embedded Pages preview. Convert an editable copy to view its supported text.";
      return;
    }
    pagesPreviewURL = URL.createObjectURL(blob);
    $("pagesPreview").src = pagesPreviewURL;
    $("pagesPreview").hidden = false;
    $("pagesPreviewStatus").textContent = "";
  } catch (error) {
    if (generation !== pagesPreviewGeneration) return;
    $("pagesPreviewStatus").textContent = `Embedded preview unavailable: ${error.message}`;
    console.error("Pages preview failed:", error);
  }
}

async function openEditor(entry) {
  let model, formulaAPI;
  if (["spreadsheet", "presentation"].includes(entry.kind)) {
    model = parseProductivity(entry.content, entry.kind);
    if (entry.kind === "spreadsheet") formulaAPI = await formulaLibrary();
  }
  productivityEditor?.destroy();
  productivityEditor = null;
  clearFilePreview();
  clearPagesPreview();
  if (entry.kind === "pdf") pdfPreview.show(entry.content);
  else pdfPreview.clear();
  state.editor = structuredClone(entry);
  state.dirty = false;
  rotation = 0;
  flipped = false;
  brightness = 100;
  $("brightness").value = 100;
  rasterSource = entry.kind === "image" ? imageURL(entry) : "";
  $("editorHeading").textContent = entry.title;
  $("download").hidden = entry.kind === "folder";
  $("downloadSharing").hidden = entry.kind === "folder";
  setDownloadLink(null);
  $("downloadLinkStatus").textContent = state.demo ? "Download links require a shared space." : "Checking link…";
  $("createDownloadLink").hidden = state.demo;
  const formats = entry.kind === "spreadsheet" ? SHEET_EXPORTS : entry.kind === "presentation" ? SLIDE_EXPORTS : documentFormats;
  const previousFormat = $("exportFormat").value;
  $("exportFormat").replaceChildren(...Object.entries(formats).map(([value, name]) => new Option(name, value)));
  if (Object.hasOwn(formats, previousFormat)) $("exportFormat").value = previousFormat;
  $("exportFormatLabel").hidden = !["document", "spreadsheet", "presentation"].includes(entry.kind);
  const notice = $("documentNotice");
  notice.hidden = !["document", "spreadsheet", "presentation"].includes(entry.kind);
  notice.open = false;
  notice.querySelector(".document-notice-content").textContent = entry.kind === "spreadsheet" ? SHEET_WARNING : entry.kind === "presentation" ? SLIDE_WARNING : `${DOCUMENT_WARNING} Microsoft Office exports use DOCX and RTF. Open formats use ODT or flat FODT. PDF preserves a print-friendly layout. Typeface and size are preserved in Folio and HTML exports, but other formats may lose them. Fonts must be available on the viewing device. PDF uses bundled fonts; some scripts or symbols may not render.`;
  $("editorKind").textContent = kinds[entry.kind];
  $("entryTitle").value = entry.title;
  $("entryDescription").value = entry.description;
  $("entryStatus").value = entry.status;
  $("entryUpdated").textContent = new Date(entry.updated_at).toLocaleString();
  $("entryRevision").textContent = entry.revision;
  $("formatToolbar").hidden = $("richEditor").hidden = entry.kind !== "document";
  $("textEditor").hidden = !["text", "svg"].includes(entry.kind);
  $("imageTools").hidden = entry.kind !== "image";
  $("imageStage").hidden = !["image", "svg"].includes(entry.kind);
  $("pdfStage").hidden = entry.kind !== "pdf";
  $("spreadsheetEditor").hidden = entry.kind !== "spreadsheet";
  $("presentationEditor").hidden = entry.kind !== "presentation";
  $("iworkStage").hidden = entry.kind !== "iwork";
  $("fileStage").hidden = entry.kind !== "file";
  $("replaceFile").value = "";
  fileContent = entry.kind === "file" ? entry.content : "";
  if (entry.kind === "file") showFilePreview(fileContent);
  if (entry.kind === "spreadsheet") productivityEditor = new SpreadsheetEditor($("spreadsheetEditor"), model, formulaAPI, markDirty, report, confirmAction);
  if (entry.kind === "presentation") productivityEditor = new PresentationEditor($("presentationEditor"), model, markDirty, report, confirmAction);
  $("richEditor").innerHTML = entry.kind === "document" ? sanitizeHTML(entry.content) : "";
  editorSelection = null;
  updateDocumentToolbar($("richEditor"), $("formatToolbar"));
  $("fontName").value = "";
  $("fontSize").value = "";
  $("textEditor").value = ["text", "svg"].includes(entry.kind) ? entry.content : "";
  if (["image", "svg"].includes(entry.kind)) $("imagePreview").src = imageURL(entry);
  $("imagePreview").style.transform = "";
  $("imagePreview").style.filter = "";
  $("editorFootnote").textContent = entry.kind === "file" ? "Original file preserved. To edit its contents, replace it with a file edited in another application." : entry.kind === "iwork" ? "Export the original file to edit it in an Apple app." : entry.kind === "pdf" ? "PDF preview is read-only. Save updates the title, description, and publishing status without changing the original PDF." : entry.kind === "folder" ? "Edit folder details in the panel. Only empty folders can be deleted." : entry.kind === "svg" ? "Edit SVG source above the preview. Preview updates when the SVG is valid." : "All changes stay in this editor until you save. Ctrl / ⌘ + S";
  $("conflict").hidden = true;
  if (!$("editorDialog").open) $("editorDialog").showModal();
  if (!state.demo && entry.kind !== "folder") {
    const request = ++linkRequest;
    try {
      const token = await client.rpc("download_link", { target_entry: entry.id, action: "status" });
      if (request === linkRequest && state.editor?.id === entry.id) {
        setDownloadLink(token);
        $("downloadLinkStatus").textContent = "";
      }
    } catch (error) {
      if (request === linkRequest && state.editor?.id === entry.id) {
        $("downloadLinkStatus").textContent = `Could not check the download link: ${error.message}`;
        console.error("Could not check Folio download link:", error);
      }
    }
  }
  if (entry.kind === "iwork" && iworkExtension(entry.content) === "pages") await showPagesPreview(entry.content);
}
async function closeEditor() {
  if (!await discard()) return;
  $("editorDialog").close();
  clearPagesPreview();
  state.editor = null;
  linkRequest++;
  state.dirty = false;
  $("richEditor").replaceChildren();
  updateDocumentToolbar($("richEditor"), $("formatToolbar"));
  $("textEditor").value = "";
  $("imagePreview").removeAttribute("src");
  pdfPreview.clear();
  clearFilePreview();
  fileContent = "";
  productivityEditor?.destroy();
  productivityEditor = null;
}
function setDownloadLink(token) {
  $("createDownloadLink").hidden = Boolean(token) || state.demo;
  $("downloadLinkControls").hidden = !token;
  const api = location.hostname === "alphadyn.github.io"
    ? new URL("https://ai-orcin-eta-15.vercel.app/api/folio-download")
    : new URL("../api/folio-download", location.href);
  if (token) api.searchParams.set("token", token);
  $("downloadLink").value = token ? api.href : "";
  $("openDownloadLink").href = token ? api.href : "#";
}
function clearFilePreview() {
  const preview = $("filePreview");
  for (const media of preview.querySelectorAll("audio, video")) {
    media.pause();
    media.removeAttribute("src");
    media.load();
  }
  preview.replaceChildren();
  if (filePreviewURL) URL.revokeObjectURL(filePreviewURL);
  filePreviewURL = null;
}

function showFilePreview(content) {
  const blob = fileBlob(content);
  clearFilePreview();
  $("mediaTrim").hidden = !/^(?:audio|video)\//.test(blob.type);
  const video = blob.type.startsWith("video/");
  $("trimHelp").textContent = `Trim ${video ? "video to a WebM" : "audio to a WAV"} clip. The original is replaced only when you save.`;
  $("trimNote").textContent = video ? "Video is re-encoded in real time; timing and browser support may vary. Clips must fit within 5 MB." : "WAV is uncompressed; clips must fit within 5 MB.";
  $("trimMedia").textContent = video ? "Trim video" : "Trim audio";
  $("trimStart").value = "0";
  $("trimEnd").value = "";
  const status = $("filePreviewStatus");
  let tag;
  if (/^image\/(?:png|jpeg|gif|webp|avif|bmp)$/.test(blob.type)) tag = "img";
  else if (blob.type.startsWith("audio/")) tag = "audio";
  else if (blob.type.startsWith("video/")) tag = "video";
  if (!tag) {
    status.textContent = "No in-app preview for this format. Export the original to open it.";
    return;
  }
  filePreviewURL = URL.createObjectURL(blob);
  const previewURL = filePreviewURL;
  const preview = document.createElement(tag);
  if (tag === "img") preview.alt = "File preview";
  else { preview.controls = true; preview.preload = "metadata"; }
  if (tag === "audio" || tag === "video") preview.addEventListener("loadedmetadata", () => {
    if (filePreviewURL === previewURL && Number.isFinite(preview.duration)) $("trimEnd").value = String(Math.floor(preview.duration * 100) / 100);
  });
  preview.style.maxWidth = "100%";
  preview.addEventListener("error", () => {
    if (filePreviewURL === previewURL) status.textContent = "This browser cannot preview the file. Export the original to open it.";
  });
  preview.src = filePreviewURL;
  $("filePreview").append(preview);
  status.textContent = "Preview depends on the formats supported by your browser.";
}
async function rasterContent() {
  if (!rotation && !flipped && brightness === 100) return rasterSource;
  const image = new Image();
  image.src = rasterSource;
  await image.decode();
  if (image.naturalWidth * image.naturalHeight > 24000000) throw new Error("Image editing is limited to 24 megapixels. Resize this image before editing.");
  const canvas = document.createElement("canvas");
  const sideways = rotation % 180 !== 0;
  canvas.width = sideways ? image.naturalHeight : image.naturalWidth;
  canvas.height = sideways ? image.naturalWidth : image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not create an image editor.");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(flipped ? -1 : 1, 1);
  ctx.rotate(rotation * Math.PI / 180);
  ctx.filter = `brightness(${brightness}%)`;
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  const jpeg = rasterSource.startsWith("data:image/jpeg;");
  return canvas.toDataURL(jpeg ? "image/jpeg" : "image/png", .94);
}
async function editorPatch() {
  const title = $("entryTitle").value.trim();
  if (!title) throw new Error("Give this item a title before saving.");
  const kind = state.editor.kind;
  const content = ["spreadsheet", "presentation"].includes(kind) ? JSON.stringify(productivityEditor.value()) : ["pdf", "iwork"].includes(kind) ? state.editor.content : kind === "file" ? fileContent : kind === "folder" ? "" : kind === "document" ? sanitizeHTML($("richEditor").innerHTML) : kind === "image" ? await rasterContent() : $("textEditor").value;
  if (kind === "pdf") pdfBlob(content);
  if (kind === "iwork") iworkBlob(content);
  if (kind === "file") fileBlob(content);
  if (kind === "svg") svgURL(content);
  validateSize(content);
  return {
    title,
    content,
    description: $("entryDescription").value.trim(),
    status: $("entryStatus").value
  };
}
async function save() {
  const patch = await editorPatch();
  try {
    const saved = state.demo ? {
      ...state.editor,
      ...patch,
      revision: state.editor.revision + 1,
      updated_at: new Date().toISOString()
    } : await client.save(state.editor, patch);
    state.generation++;
    state.entries = state.entries.map(entry => entry.id === saved.id ? saved : entry);
    await openEditor(saved);
    $("editorFootnote").textContent = state.demo ? "Saved in this demo session only." : "All changes saved to your shared space.";
    render();
    notify(state.demo ? "Changes saved in this demo session." : "Changes saved. Your team has the latest version.");
  } catch (error) {
    if (error.message !== "CONFLICT") throw error;
    $("conflict").hidden = false;
    notify("Save stopped: another session changed or deleted this item. Export your edits, then load the latest version.", true);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportEntry() {
  if (state.editor.kind === "folder") throw new Error("Open a folder and export its individual files. Folder archives are not supported.");
  const patch = await editorPatch();
  const safeName = patch.title.replace(/[/\\:*?"<>|]/g, "_");
  const kind = state.editor.kind;
  if (kind === "pdf") {
    downloadBlob(pdfBlob(patch.content), `${safeName.replace(/\.pdf$/i, "")}.pdf`);
  } else if (kind === "file") {
    downloadBlob(fileBlob(patch.content), safeName);
  } else if (kind === "iwork") {
    const extension = iworkExtension(patch.content);
    downloadBlob(iworkBlob(patch.content), `${safeName.replace(/\.(?:pages|numbers|key)$/i, "")}.${extension}`);
  } else if (kind === "image") {
    const blob = await (await fetch(patch.content)).blob();
    downloadBlob(blob, `${safeName.replace(/\.(png|jpe?g)$/i, "")}.${blob.type === "image/jpeg" ? "jpg" : "png"}`);
  } else if (kind === "document") {
    const format = $("exportFormat").value;
    if (format === "pages") {
      if (!await confirmAction("Export to Pages?", "This creates a new basic document. Simple paragraphs retain text and basic character formatting; lists use a separate conversion that can lose formatting or be rejected if text changes. Layout, indentation and other features may be lost. Keep the original.")) return;
      downloadBlob(await exportDocument(patch.content, patch.title, format), documentFilename(patch.title, format));
    } else downloadBlob(await exportDocument(patch.content, patch.title, format), documentFilename(patch.title, format));
  } else if (["spreadsheet", "presentation"].includes(kind)) {
    const format = $("exportFormat").value;
    if (["numbers", "key"].includes(format)) {
      if (!await confirmAction("Export to Apple format?", kind === "spreadsheet" ? "This creates a new basic Numbers file. Formulas become calculated values; formatting and other features are not retained. Formula errors block export. Keep the original." : "This creates a new basic Keynote deck with titles, body text and notes. The original theme, layout and other features are not retained. Keep the original.")) return;
      const model = parseProductivity(patch.content, kind);
      downloadBlob(await exportIwork(kind, model), productivityFilename(patch.title, format, kind));
      return;
    }
    if (kind === "presentation" && ["md", "txt"].includes(format) && !await confirmAction("Export a text outline?", "This format does not preserve themes or speaker notes. Use PPTX, ODP, or Folio JSON to keep speaker notes.")) return;
    if (kind === "spreadsheet" && ["xls", "xlsb", "csv", "tsv", "dif", "sylk"].includes(format) && !await confirmAction("Export calculated values?", `${["csv", "tsv", "dif", "sylk"].includes(format) ? "Only the selected worksheet will be exported. " : ""}Formulas become calculated values or visible calculation errors, not editable formulas. Use XLSX, ODS, FODS, or Folio JSON to preserve formulas. Legacy DIF/SYLK may not preserve every character.`)) return;
    const model = parseProductivity(patch.content, kind);
    const blob = kind === "spreadsheet" ? await exportWorkbook(model, format, productivityEditor.sheet, patch.title) : await exportPresentation(model, format, patch.title);
    downloadBlob(blob, productivityFilename(patch.title, format, kind));
  } else downloadBlob(new Blob([patch.content], {
    type: kind === "svg" ? "image/svg+xml" : "text/plain"
  }), `${safeName}${kind === "svg" ? (/\.svg$/i.test(safeName) ? "" : ".svg") : (/\.[a-z0-9]+$/i.test(safeName) ? "" : ".txt")}`);
}
async function convertFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  let kind, content;
  if (Object.hasOwn(IWORK_TYPES, extension)) {
    kind = "iwork"; content = await readIwork(file, extension);
  } else if (extension === "json") {
    const value = parseProductivity(await file.text());
    kind = value.kind; content = JSON.stringify(value);
  } else if (SHEET_IMPORTS.includes(extension)) {
    if (!await confirmAction("Import as a basic spreadsheet?", `${file.name}: ${SHEET_WARNING}`)) return false;
    kind = "spreadsheet"; content = JSON.stringify(await importWorkbook(file));
  } else if (SLIDE_IMPORTS.includes(extension)) {
    if (!await confirmAction("Import as a basic presentation?", `${file.name}: ${SLIDE_WARNING}`)) return false;
    kind = "presentation"; content = JSON.stringify(await importPresentation(file));
  } else if (/\.slides\.md$/i.test(file.name)) {
    if (!await confirmAction("Import as slide text?", `${file.name}: ${SLIDE_WARNING}`)) return false;
    const slides = (await file.text()).split(/^\s*---\s*$/m).map(part => {
      const lines = part.trim().split("\n");
      return { title: (lines.shift() || "Untitled slide").replace(/^#{1,6}\s*/, ""), body: lines.join("\n").trim(), notes: "" };
    });
    const value = parseProductivity(JSON.stringify({ version: 1, kind: "presentation", theme: "sage", slides }));
    kind = value.kind; content = JSON.stringify(value);
  } else if (DOCUMENT_IMPORTS.includes(extension)) {
    const native = ["html", "htm"].includes(extension) ? importProductivityHTML(await file.text()) : null;
    if (native) { kind = native.kind; content = JSON.stringify(native); }
    else {
      if (!await confirmAction("Import as a basic document?", `${file.name}: ${DOCUMENT_WARNING}`)) return false;
      const imported = await importDocument(file);
      kind = imported.kind; content = imported.content;
      if (imported.warnings.length && !await confirmAction("Review conversion warnings", `${imported.warnings.slice(0, 8).join("\n")}${imported.warnings.length > 8 ? "\nAdditional warnings omitted." : ""}\nContinue importing this basic document?`)) return false;
    }
  } else if (extension === "pdf") {
    kind = "pdf";
    content = await readPDF(file);
  } else if (["png", "jpg", "jpeg"].includes(extension)) {
    kind = "image";
    const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (!png && !jpeg) throw new Error(`${file.name}: not a valid PNG or JPEG.`);
    const imageBlob = new Blob([file], {
      type: png ? "image/png" : "image/jpeg"
    });
    content = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
      reader.readAsDataURL(imageBlob);
    });
    const image = new Image();
    image.src = content;
    await image.decode();
  } else if (["txt", "svg"].includes(extension)) {
    content = await file.text();
    kind = extension === "svg" ? "svg" : "text";
    if (kind === "svg") svgURL(content);
    if (kind === "document") content = sanitizeHTML(content);
  } else {
    kind = "file";
    content = await readFile(file);
  }
  return { kind, content };
}
async function importFile(file, parentId = null) {
  if (file.size > MAX_BYTES) throw new Error(`${file.name}: uploads must be smaller than 5 MB.`);
  let converted;
  try {
    converted = await convertFile(file);
  } catch (error) {
    if (!await confirmAction("Keep the original file instead?", `${file.name} could not be imported into an editor: ${error.message}\n\nStore the original file without conversion?`)) return false;
    converted = { kind: "file", content: await readFile(file) };
  }
  if (!converted) return false;
  await createEntry({
    title: file.name,
    ...converted,
    description: "",
    status: "draft",
    parent_id: parentId
  });
  return true;
}
async function showTeam() {
  if (!state.space) throw new Error("Create a space first.");
  const owner = state.demo || state.space.owner_id === client.session.user.id;
  const members = state.demo ? [{
    username: "AlexMorgan",
    role: "owner"
  }] : await client.request(`/rest/v1/folio_members?space_id=eq.${state.space.id}&select=username,role&order=username`);
  const invites = state.demo ? [] : await client.request(`/rest/v1/folio_account_invites?space_id=eq.${state.space.id}&select=username&order=username`);
  const rows = [...members, ...invites.map(invite => ({
    ...invite,
    role: "invited"
  }))];
  $("memberList").replaceChildren(...rows.map(member => {
    const row = element("div", "member-row");
    row.append(element("span", "", member.username || "Existing member"), element("small", "", member.role));
    return row;
  }));
  $("inviteForm").hidden = !owner;
  $("teamDialog").showModal();
}

$("authForm").addEventListener("submit", event => {
  event.preventDefault();
  authenticate(false);
});
$("signup").addEventListener("click", () => authenticate(true));
async function authenticate(signup) {
  if (!$("authForm").reportValidity()) return;
  await run(async () => {
    $("authMessage").textContent = "";
    const form = new FormData($("authForm"));
    try {
      if (await client.login(form.get("username"), form.get("password"), signup)) {
        $("authForm").reset();
        await start();
      }
    } catch (error) {
      $("authMessage").textContent = error.message;
    }
  });
}
$("demo").addEventListener("click", () => run(() => start(true)));
$("logout").addEventListener("click", () => run(async () => {
  if (!await discard()) return;
  if (!state.demo) await client.logout();
  state.generation++;
  state.spaces = [];
  state.entries = [];
  state.space = null;
  state.editor = null;
  state.dirty = false;
  state.section = "desktop";
  state.folder = null;
  $("sidebar").classList.remove("open");
  $("workspace").hidden = true;
  $("auth").hidden = false;
  $("editorDialog").close();
  $("teamDialog").close();
  $("richEditor").replaceChildren();
  $("textEditor").value = "";
  $("imagePreview").removeAttribute("src");
  rasterSource = "";
  pdfPreview.clear();
  clearFilePreview();
  fileContent = "";
  clearPagesPreview();
  productivityEditor?.destroy();
  productivityEditor = null;
  $("fileGrid").replaceChildren();
  $("spaceSelect").replaceChildren();
  $("accountName").textContent = "";
  $("spaceName").textContent = "";
  $("search").value = "";
  $("statusFilter").value = "";
}));
$("spaceSelect").addEventListener("change", () => run(() => selectSpace($("spaceSelect").value)));
$("newSpace").addEventListener("click", () => $("spaceDialog").showModal());
$("spaceForm").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const name = new FormData(event.target).get("name").trim();
    if (!name) throw new Error("Give your space a name.");
    if (state.demo) throw new Error("Log in to create a persistent shared space. The demo has one local space.");
    const id = await client.rpc("create_space", {
      space_name: name
    });
    state.spaces = await client.spaces();
    $("spaceSelect").replaceChildren(...state.spaces.map(space => new Option(space.name, space.id)));
    $("spaceSelect").value = id;
    await selectSpace(id);
    $("spaceDialog").close();
    event.target.reset();
    notify("Your new space is ready. Invite your team to get started.");
  });
});
document.querySelectorAll("[data-section]").forEach(node => node.addEventListener("click", () => {
  state.section = node.dataset.section;
  state.folder = null;
  $("search").value = "";
  $("statusFilter").value = "";
  $("sidebar").classList.remove("open");
  $("menu").setAttribute("aria-expanded", "false");
  render();
  window.scrollTo(0, 0);
}));
$("menu").addEventListener("click", () => {
  $("menu").setAttribute("aria-expanded", String($("sidebar").classList.toggle("open")));
});
$("team").addEventListener("click", () => run(showTeam));
$("inviteForm").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    if (state.demo) throw new Error("Invitations are available after you log in to a shared space.");
    await client.rpc("invite_user", {
      target_space: state.space.id,
      invite_username: new FormData(event.target).get("username")
    });
    event.target.reset();
    $("teamDialog").close();
    await showTeam();
    notify("Invitation added. Share this app's URL with your collaborator.");
  });
});
$("create").addEventListener("click", () => {
  if (!state.space) {
    $("spaceDialog").showModal();
    return;
  }
  $("createDialog").showModal();
});
$("createForm").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const data = new FormData(event.target),
      kind = data.get("kind"),
      title = data.get("title").trim();
    if (!title) throw new Error("Give your item a name.");
    const content = kind === "spreadsheet" ? JSON.stringify(newWorkbook()) : kind === "presentation" ? JSON.stringify(newPresentation()) : kind === "svg" ? '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560" viewBox="0 0 800 560"><rect width="800" height="560" fill="#e1e9d8"/><circle cx="400" cy="280" r="160" fill="#276452"/></svg>' : kind === "document" ? "<p>Start your next great idea here.</p>" : "";
    const entry = await createEntry({
      title,
      kind,
      content,
      status: "draft",
      description: ""
    });
    $("createDialog").close();
    event.target.reset();
    if (kind !== "folder") await openEditor(entry);
  });
});
$("upload").addEventListener("click", () => {
  if (!state.space) $("spaceDialog").showModal();
  else $("fileInput").click();
});
async function uploadFiles(files, parentId = state.section === "desktop" ? state.folder : null) {
  let count = 0;
  try {
    for (const file of files) {
      if (!await importFile(file, parentId)) {
        notify(`Import cancelled for ${file.name}. No copy of this file was saved.${count ? ` ${count} earlier file(s) were uploaded successfully.` : ""}`);
        return;
      }
      count++;
    }
    if (count) notify(`${count} ${count === 1 ? "file" : "files"} added to your space.`);
  } catch (error) {
    throw new Error(`${error.message}${count ? ` ${count} earlier file(s) were uploaded successfully.` : ""}`);
  } finally {
    $("fileInput").value = "";
  }
}
$("fileInput").addEventListener("change", event => run(() => uploadFiles([...event.target.files])));

function bindFolderDropTarget(target, parentId, className) {
  bindFileDropTarget(target, {
    enabled: () => !state.busy && Boolean(state.space),
    className,
    onMove: id => run(async () => {
      const source = state.entries.find(item => item.id === id);
      if (!source) throw new Error("This item is no longer available. Refresh and try again.");
      await moveEntryTo(source, typeof parentId === "function" ? parentId() : parentId);
    }),
    onUpload: files => run(() => uploadFiles(files, typeof parentId === "function" ? parentId() : parentId)),
  });
}
bindFolderDropTarget($("workspaceMain"), () => state.section === "desktop" ? state.folder : null, "drag-over");
function clearDragFeedback() {
  document.querySelectorAll(".dragging, .drag-target, .drag-over").forEach(node => {
    node.classList.remove("dragging", "drag-target", "drag-over");
  });
}
document.addEventListener("drop", clearDragFeedback, true);
document.addEventListener("dragend", clearDragFeedback);
["search", "statusFilter", "sort"].forEach(id => $(id).addEventListener(id === "search" ? "input" : "change", render));
["grid", "list"].forEach(view => $(`${view}View`).addEventListener("click", () => {
  $("fileGrid").classList.toggle("list", view === "list");
  for (const mode of ["grid", "list"]) {
    $(`${mode}View`).classList.toggle("active", mode === view);
    $(`${mode}View`).setAttribute("aria-pressed", String(mode === view));
  }
}));
$("refresh").addEventListener("click", () => run(async () => {
  if (!state.demo) {
    await client.rpc("accept_invites");
    state.spaces = await client.spaces();
    const previous = state.space?.id;
    $("spaceSelect").replaceChildren(...state.spaces.map(space => new Option(space.name, space.id)));
    if (state.spaces.some(space => space.id === previous)) {
      $("spaceSelect").value = previous;
      await refreshEntries();
    } else {
      await selectSpace(state.spaces[0]?.id);
      $("spaceSelect").value = state.space?.id || "";
    }
  }
  notify(state.demo ? "You're exploring a local demo. Log in for collaboration." : "Your workspace is up to date.");
}));
document.querySelectorAll("[data-close]").forEach(node => node.addEventListener("click", () => node.closest("dialog").close()));

async function patchEntry(entry, patch) {
  const saved = state.demo ? { ...entry, ...patch, revision: entry.revision + 1, updated_at: new Date().toISOString() } : await client.save(entry, patch);
  state.generation++;
  state.entries = state.entries.map(item => item.id === saved.id ? saved : item);
  render();
  return saved;
}

async function moveEntryTo(entry, parentId) {
  if (!validateMove(state.entries, entry, parentId)) {
    notify("This item is already in that folder.");
    return;
  }
  try {
    await patchEntry(entry, { parent_id: parentId });
  } catch (error) {
    if (error.message !== "CONFLICT") throw error;
    throw new Error("Move stopped: another session changed or deleted this item. Refresh and try again.");
  }
  notify(`Moved ${entry.title}.`);
}

async function duplicateEntry(entry) {
  const copy = await createEntry({
    title: `${entry.title.replace(/( copy)?$/i, "")} (copy)`.slice(0, 160),
    kind: entry.kind,
    content: entry.kind === "folder" ? "" : entry.content,
    description: entry.description,
    status: entry.status,
    parent_id: entry.parent_id
  });
  return copy;
}

$("renameItem").addEventListener("click", () => run(async () => {
  if (!itemMenuEntry) return;
  $("itemMenuDialog").close();
  $("renameName").value = itemMenuEntry.title;
  $("renameDialog").showModal();
}));
$("renameForm").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const name = $("renameName").value.trim();
    if (!name) throw new Error("Give the item a name.");
    await patchEntry(itemMenuEntry, { title: name });
    $("renameDialog").close();
    notify("Item renamed.");
  });
});

$("duplicateItem").addEventListener("click", () => run(async () => {
  if (!itemMenuEntry) return;
  if (itemMenuEntry.kind === "folder") throw new Error("Folders cannot be duplicated. Rename or move this folder instead.");
  $("itemMenuDialog").close();
  await duplicateEntry(itemMenuEntry);
  render();
  notify("Item duplicated.");
}));

$("moveItem").addEventListener("click", () => run(async () => {
  if (!itemMenuEntry) return;
  $("itemMenuDialog").close();
  const destination = $("moveDestination");
  destination.replaceChildren(new Option("All files", ""));
  for (const folder of state.entries.filter(entry => entry.kind === "folder" && entry.id !== itemMenuEntry.id)) {
    destination.append(new Option(folder.title, folder.id));
  }
  destination.value = itemMenuEntry.parent_id || "";
  $("moveDialog").showModal();
}));
$("moveForm").addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const parentId = $("moveDestination").value || null;
    await moveEntryTo(itemMenuEntry, parentId);
    $("moveDialog").close();
  });
});

$("deleteItem").addEventListener("click", () => run(async () => {
  if (!itemMenuEntry) return;
  $("itemMenuDialog").close();
  if (itemMenuEntry.kind === "folder" && state.entries.some(entry => entry.parent_id === itemMenuEntry.id)) throw new Error("This folder is not empty. Move or delete its items first.");
  if (!await confirmAction("Delete this item?", "This permanently removes the item from the workspace.")) return;
  try {
    if (!state.demo) await client.remove(itemMenuEntry);
    state.generation++;
    state.entries = state.entries.filter(entry => entry.id !== itemMenuEntry.id);
    render();
    notify("Item deleted.");
  } catch (error) {
    if (error.message !== "CONFLICT") throw error;
    notify("Delete stopped: this item changed. Refresh and try again.", true);
  }
}));
$("closeEditor").addEventListener("click", () => run(closeEditor));
$("editorDialog").addEventListener("cancel", event => {
  event.preventDefault();
  if (!state.busy) run(closeEditor);
});
document.querySelectorAll("dialog:not(#confirmDialog)").forEach(dialog => dialog.addEventListener("cancel", event => {
  if (state.busy) event.preventDefault();
}));
$("save").addEventListener("click", () => run(save));
$("download").addEventListener("click", () => run(exportEntry));
$("createDownloadLink").addEventListener("click", () => run(async () => {
  if (state.demo) throw new Error("Log in to create a download link.");
  if (!await confirmAction("Create a public download link?", "Anyone with this link can download the latest saved version, even without a Folio account. You can turn the link off at any time.")) return;
  const token = await client.rpc("download_link", { target_entry: state.editor.id, action: "create" });
  if (!token) throw new Error("The server did not return a download link.");
  setDownloadLink(token);
  $("downloadLinkStatus").textContent = state.dirty ? "Link created. Unsaved changes are not included." : "Link created.";
}));
$("copyDownloadLink").addEventListener("click", () => run(async () => {
  if (!navigator.clipboard?.writeText) {
    $("downloadLink").select();
    throw new Error("Clipboard access is unavailable. The URL is selected; copy it manually.");
  }
  await navigator.clipboard.writeText($("downloadLink").value);
  $("downloadLinkStatus").textContent = "Link copied.";
}));
$("revokeDownloadLink").addEventListener("click", () => run(async () => {
  if (!await confirmAction("Turn off this download link?", "People using this link will no longer be able to download the file. A new link will be different.")) return;
  await client.rpc("download_link", { target_entry: state.editor.id, action: "revoke" });
  setDownloadLink(null);
  $("downloadLinkStatus").textContent = "Link turned off.";
}));
$("replaceFile").addEventListener("change", event => run(async () => {
  const file = event.target.files[0];
  if (!file) return;
  const content = await readFile(file);
  showFilePreview(content);
  fileContent = content;
  $("entryTitle").value = file.name.slice(0, 160);
  $("editorHeading").textContent = $("entryTitle").value;
  markDirty();
  $("editorFootnote").textContent = "Replacement selected. Check its title and save to keep the new file bytes.";
}));
$("trimMedia").addEventListener("click", () => run(async () => {
  const start = Number($("trimStart").value);
  const end = Number($("trimEnd").value);
  if (!$("trimStart").value || !$("trimEnd").value || !Number.isFinite(start) || !Number.isFinite(end)) throw new Error("Enter a start and end time.");
  const source = fileBlob(fileContent);
  const video = source.type.startsWith("video/");
  if (!await confirmAction(`Trim this ${video ? "video" : "audio"}?`, `The selected section will replace the file when you save. It will be converted to ${video ? "WebM in real time" : "uncompressed WAV"}; export the original first if you need to keep it.`)) return;
  const blob = video ? await trimVideo($("filePreview").querySelector("video"), start, end) : await trimAudio(source, start, end);
  const extension = video ? ".webm" : ".wav";
  const title = `${$("entryTitle").value.replace(/\.[^.]+$/, "").slice(0, 160 - extension.length)}${extension}`;
  const content = await readFile(new File([blob], title, { type: blob.type }));
  showFilePreview(content);
  fileContent = content;
  $("entryTitle").value = title;
  $("editorHeading").textContent = title;
  markDirty();
  $("editorFootnote").textContent = `${video ? "Video" : "Audio"} trimmed. Save to keep the new ${video ? "WebM" : "WAV"} file.`;
}));
$("convertIwork").addEventListener("click", () => run(async () => {
  if (!await confirmAction("Convert an editable copy?", "This conversion is lossy. Pages preserves basic text; Numbers imports cached cell values, not formulas, and converts each table to a separate worksheet; Keynote imports slide titles, body text, other text boxes, and notes. Layout, images, charts, tables, styling, and other features may be omitted. The original remains unchanged.")) return;
  if (state.dirty && !await discard()) return;
  const converted = await convertIwork(state.editor.content);
  const base = state.editor.title.replace(/\.(?:pages|numbers|key)$/i, "");
  const suffix = { document: "document", spreadsheet: "spreadsheet", presentation: "presentation" }[converted.kind];
  const entry = await createEntry({ title: `${base.slice(0, 130)} (${suffix} copy)`, kind: converted.kind, content: converted.content, description: "Converted from an Apple file; review for missing content.", status: "draft" });
  await openEditor(entry);
  notify("Editable copy created. Review it for missing content before exporting.");
}));
$("pagesPreview").addEventListener("error", () => {
  $("pagesPreview").hidden = true;
  $("pagesPreviewStatus").textContent = "The embedded Pages preview could not be displayed. Convert an editable copy to view supported text.";
});
["entryTitle", "entryDescription", "entryStatus", "richEditor", "textEditor"].forEach(id => $(id).addEventListener("input", () => {
  markDirty();
  if (id === "entryTitle") $("editorHeading").textContent = $("entryTitle").value || "Untitled";
  if (id === "textEditor" && state.editor.kind === "svg") {
    try {
      $("imagePreview").src = svgURL($("textEditor").value);
      $("editorFootnote").textContent = "Valid SVG · Unsaved changes";
    } catch (error) {
      $("editorFootnote").textContent = error.message;
    }
  }
}));
$("richEditor").addEventListener("paste", event => {
  event.preventDefault();
  const clipboard = event.clipboardData;
  const html = clipboard.getData("text/html");
  if (html) document.execCommand("insertHTML", false, sanitizeHTML(html));
  else document.execCommand("insertText", false, clipboard.getData("text/plain"));
  markDirty();
});
$("richEditor").addEventListener("drop", event => event.preventDefault());
$("richEditor").addEventListener("keyup", () => updateDocumentToolbar($("richEditor"), $("formatToolbar")));
$("richEditor").addEventListener("input", () => updateDocumentToolbar($("richEditor"), $("formatToolbar")));
document.addEventListener("selectionchange", () => {
  const selection = document.getSelection();
  if (selection?.rangeCount && $("richEditor").contains(selection.anchorNode) && $("richEditor").contains(selection.focusNode)) {
    editorSelection = selection.getRangeAt(0).cloneRange();
    updateDocumentToolbar($("richEditor"), $("formatToolbar"));
  } else if (!$("formatToolbar").contains(document.activeElement)) {
    updateDocumentToolbar($("richEditor"), $("formatToolbar"));
  }
});
function formatDocument(command, value = null) {
  const editor = $("richEditor");
  editor.focus();
  if (editorSelection && editor.contains(editorSelection.commonAncestorContainer)) {
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(editorSelection);
  }
  if (!document.execCommand(command, false, value)) {
    notify("Your browser could not apply this formatting.", true);
    return;
  }
  updateDocumentToolbar(editor, $("formatToolbar"));
  markDirty();
}
document.querySelectorAll("[data-command]").forEach(node => {
  node.addEventListener("mousedown", event => event.preventDefault());
  node.addEventListener("click", () => formatDocument(node.dataset.command, node.dataset.value || null));
});
$("applyFont").addEventListener("click", () => {
  const font = $("fontName").value.trim();
  if (!validFontName(font)) {
    notify("Enter a font name using letters, numbers, spaces, or . _ + ( ) & ' -.", true);
    return;
  }
  formatDocument("fontName", font);
});
$("fontSize").addEventListener("change", event => {
  if (event.target.value) formatDocument("fontSize", event.target.value);
  event.target.value = "";
});

function previewTransform() {
  $("imagePreview").style.transform = `scaleX(${flipped ? -1 : 1}) rotate(${rotation}deg)`;
  $("imagePreview").style.filter = `brightness(${brightness}%)`;
  markDirty();
}
document.querySelectorAll("[data-image]").forEach(node => node.addEventListener("click", () => {
  if (node.dataset.image === "rotate") rotation = (rotation + 90) % 360;
  else flipped = !flipped;
  previewTransform();
}));
$("brightness").addEventListener("input", () => {
  brightness = Number($("brightness").value);
  previewTransform();
});
$("reloadEntry").addEventListener("click", () => run(async () => {
  if (!await confirmAction("Load the latest version?", "This discards the version in your editor. Export first if you need to keep your edits.")) return;
  await refreshEntries();
  const latest = state.entries.find(entry => entry.id === state.editor.id);
  if (!latest) {
    state.dirty = false;
    await closeEditor();
    notify("This item has been deleted by another member.", true);
  } else await openEditor(latest);
}));
$("deleteEntry").addEventListener("click", () => run(async () => {
  if (state.entries.some(entry => entry.parent_id === state.editor.id)) throw new Error("This folder is not empty. Delete or export its items individually first.");
  if (!await confirmAction("Delete this item for everyone?", "This permanently removes the shared item. Export a copy first if you need to keep it.")) return;
  try {
    if (!state.demo) await client.remove(state.editor);
    state.generation++;
    state.entries = state.entries.filter(entry => entry.id !== state.editor.id);
    state.dirty = false;
    await closeEditor();
    render();
    notify("Item deleted.");
  } catch (error) {
    if (error.message !== "CONFLICT") throw error;
    $("conflict").hidden = false;
    notify("Delete stopped: this item changed. Load the latest version first.", true);
  }
}));
window.addEventListener("beforeunload", event => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && $("confirmDialog").open) {
    event.preventDefault();
    $("confirmDialog").close("cancel");
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && state.editor) {
    event.preventDefault();
    if (!$("confirmDialog").open) run(save);
  }
});
setInterval(async () => {
  if (document.hidden || state.busy || state.demo || !client.session || $("workspace").hidden) return;
  try {
    await refreshEntries();
  } catch (error) {
    $("syncStatus").textContent = "Sync unavailable";
    $("connectionNote").textContent = error.message;
  }
}, 12000);
$("setupNotice").hidden = client.configured;
try {
  await client.restore();
  if (client.session) run(() => start());
} catch (error) {
  $("authMessage").textContent = error.message;
}
