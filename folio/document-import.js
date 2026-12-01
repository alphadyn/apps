import { MAX_BYTES, sanitizeHTML } from "./client.js";
import { readArchive, parseXML } from "./archive.js";
import { browserLibrary } from "./libraries.js";
import { importODT, odtToHTML } from "./odt.js";

export const DOCUMENT_IMPORTS = ["docx", "dotx", "odt", "ott", "fodt", "rtf", "md", "markdown", "html", "htm"];
export const DOCUMENT_WARNING = "Conversion keeps basic text, headings, emphasis, and lists. Tables, images, links, comments, tracked changes, page layout, and advanced formatting may be lost or simplified. The original file is not retained. Keep a backup and review the imported content.";

export async function markdownFromHTML(html) {
  const Turndown = await browserLibrary("https://cdn.jsdelivr.net/npm/turndown@7.2.0/dist/turndown.js", "TurndownService", "Markdown export support");
  return new Turndown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" }).turndown(sanitizeHTML(html));
}

export async function markdownToHTML(text) {
  const { marked } = await import("https://cdn.jsdelivr.net/npm/marked@15.0.12/lib/marked.esm.js");
  return sanitizeHTML(marked.parse(text, { async: false }));
}

export async function importDocument(file) {
  if (file.size > MAX_BYTES) throw new Error("Document uploads must be smaller than 5 MB.");
  const extension = file.name.split(".").pop().toLowerCase();
  let html;
  const warnings = [];
  if (["odt", "ott"].includes(extension)) {
    html = await importODT(file, extension === "ott");
  } else if (extension === "fodt") {
    const parsed = parseXML(await file.text(), "FODT");
    const office = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
    if (parsed.documentElement.namespaceURI !== office || parsed.documentElement.localName !== "document") throw new Error("This is not a flat OpenDocument text file.");
    const root = parsed.createElementNS(office, "office:document-content");
    for (const attribute of parsed.documentElement.attributes) root.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value);
    root.append(...parsed.documentElement.childNodes);
    parsed.replaceChild(root, parsed.documentElement);
    html = odtToHTML(new XMLSerializer().serializeToString(parsed));
  } else if (["docx", "dotx"].includes(extension)) {
    const parts = await readArchive(file, name => /^(?:word\/.*\.(?:xml|rels)|\[Content_Types\]\.xml)$/.test(name));
    if (!parts["word/document.xml"]) throw new Error("This is not a supported DOCX document.");
    const mammoth = await browserLibrary("https://cdn.jsdelivr.net/npm/mammoth@1.11.0/mammoth.browser.min.js", "mammoth", "Word document import support");
    const converted = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
      externalFileAccess: false,
      styleMap: ["u => u", "strike => s"],
      convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: "" })),
    });
    const root = document.createElement("div");
    root.innerHTML = converted.value;
    const tables = [...root.querySelectorAll("table")];
    for (const table of tables.reverse()) {
      const replacement = document.createElement("div");
      for (const row of table.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr, :scope > tr")) {
        const paragraph = document.createElement("p");
        paragraph.textContent = [...row.children].filter(cell => ["TD", "TH"].includes(cell.tagName))
          .map(cell => [...cell.querySelectorAll("p")].map(p => p.textContent).join(" / ") || cell.textContent).join(" | ");
        replacement.append(paragraph);
      }
      table.replaceWith(replacement);
    }
    if (tables.length) warnings.push("Word tables were converted to text rows; cell formatting, merges, and layout were not retained.");
    html = root.innerHTML;
    warnings.push(...converted.messages.map(message => message.message));
  } else if (extension === "rtf") {
    const bytes = await file.arrayBuffer();
    if (!new TextDecoder().decode(bytes.slice(0, 20)).trimStart().startsWith("{\\rtf")) throw new Error("This is not an RTF document.");
    const api = await browserLibrary("https://cdn.jsdelivr.net/npm/rtf.js@3.0.9/dist/RTFJS.bundle.js", "RTFJS", "RTF import support");
    api.loggingEnabled(false);
    const rendered = await new api.Document(bytes, { onImport: (_rel, callback) => callback(null) }).render();
    const root = document.createElement("div");
    root.append(...rendered);
    for (const span of [...root.querySelectorAll("span")].reverse()) {
      let inner = document.createDocumentFragment();
      inner.append(...span.childNodes);
      for (const [enabled, tag] of [[Number(span.style.fontWeight) >= 600 || span.style.fontWeight === "bold", "b"], [span.style.fontStyle === "italic", "i"], [span.style.textDecoration.includes("underline"), "u"], [span.style.textDecoration.includes("line-through"), "s"]]) {
        if (enabled) { const wrapper = document.createElement(tag); wrapper.append(inner); inner = wrapper; }
      }
      span.replaceChildren(inner);
    }
    html = root.innerHTML;
  } else if (["md", "markdown"].includes(extension)) html = await markdownToHTML(await file.text());
  else if (["html", "htm"].includes(extension)) html = await file.text();
  else throw new Error(`Unsupported document import: .${extension}`);
  const content = sanitizeHTML(html);
  if (new Blob([content]).size > 2 * 1024 * 1024) throw new Error("Converted document exceeds 2 MB.");
  return { kind: "document", content, warnings };
}
