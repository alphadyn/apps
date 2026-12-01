import { browserLibrary, embeddedJSON } from "./libraries.js";
import { zipLibrary, readArchive, parseXML, escapeXML as x } from "./archive.js";
import { pdfFromDefinition } from "./document-export.js";

export const SLIDE_IMPORTS = ["pptx", "ppsx", "potx", "odp", "otp", "fodp"];
export const SLIDE_EXPORTS = { pptx: "PPTX (PowerPoint)", odp: "ODP (OpenDocument)", key: "Keynote (basic conversion)", fodp: "FODP (flat OpenDocument)", pdf: "PDF (one page per slide)", html: "HTML slide deck", md: "Markdown slide deck", txt: "Plain text outline", json: "Folio JSON (lossless)" };
export const SLIDE_WARNING = "Slides are converted into editable titles, body text, and speaker notes. Original layouts, images, charts, tables, animations, embedded media, and themes are not preserved. Export creates a new, simple 16:9 deck. Legacy binary PPT is not supported. Keep your original presentation.";
const NS = {
  p: "http://schemas.openxmlformats.org/presentationml/2006/main",
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  office: "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
  draw: "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0",
  text: "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
  presentation: "urn:oasis:names:tc:opendocument:xmlns:presentation:1.0",
};
const all = (node, ns, name) => [...node.getElementsByTagNameNS(NS[ns], name)];
const pptParagraph = paragraph => [...paragraph.children].flatMap(child =>
  child.namespaceURI === NS.a && child.localName === "br" ? ["\n"] : all(child, "a", "t").map(text => text.textContent)
).join("");
const colors = { sage: ["EFF3E9", "264D3E"], cream: ["FFFAEF", "3D3B33"], midnight: ["20382F", "F4F4E9"] };
export const slideColors = theme => colors[theme];

function odfText(node) {
  let count = 0, size = 0;
  const consume = value => {
    size += value.length;
    if (size > 20000) throw new Error("Slide text exceeds 20,000 characters.");
    return value;
  };
  function text(source, depth = 0) {
    if (depth > 64 || ++count > 30000) throw new Error("Slide text is too complex.");
    if (source.nodeType === Node.TEXT_NODE) return consume(source.textContent);
    if (source.namespaceURI === NS.text) {
      if (source.localName === "s") {
        const length = Number(source.getAttributeNS(NS.text, "c") || 1);
        if (!Number.isInteger(length) || length < 1 || length > 10000) throw new Error("Invalid OpenDocument space count.");
        return consume(" ".repeat(length));
      }
      if (source.localName === "tab") return consume("\t");
      if (source.localName === "line-break") return consume("\n");
    }
    return [...source.childNodes].map(child => text(child, depth + 1)).join("");
  }
  const result = all(node, "text", "p").map(p => text(p)).join("\n");
  if (result.length > 20000) throw new Error("Slide text exceeds 20,000 characters.");
  return result;
}

export function newPresentation() {
  return { version: 1, kind: "presentation", theme: "sage", slides: [{ title: "A new perspective", body: "Make room for your next great idea.", notes: "" }] };
}

export function validatePresentation(value) {
  if (!value || value.version !== 1 || value.kind !== "presentation" || !Object.hasOwn(colors, value.theme) || !Array.isArray(value.slides) || !value.slides.length || value.slides.length > 200) throw new Error("Invalid presentation. Use 1–200 slides and a supported theme.");
  for (const slide of value.slides) {
    if (!slide || typeof slide.title !== "string" || typeof slide.body !== "string" || typeof slide.notes !== "string" || slide.title.length > 300 || slide.body.length > 20000 || slide.notes.length > 20000) throw new Error("Slides support a 300-character title and up to 20,000 characters each of body text and notes.");
  }
  if (new Blob([JSON.stringify(value)]).size > 5 * 1024 * 1024) throw new Error("Presentation content exceeds 5 MB.");
  return value;
}

function partPath(base, target) {
  if (!target || target.includes("\\") || /^[a-z]+:/i.test(target)) throw new Error("Invalid presentation part reference.");
  const resolved = target.startsWith("/") ? target.slice(1).split("/") : [...base.split("/").slice(0, -1), ...target.split("/")];
  const parts = [];
  for (const segment of resolved) {
    if (segment === "..") { if (!parts.length) throw new Error("Invalid presentation part path."); parts.pop(); }
    else if (segment && segment !== ".") parts.push(segment);
  }
  return parts.join("/");
}

export async function importPresentation(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("Presentation uploads must be smaller than 5 MB.");
  const extension = file.name.split(".").pop().toLowerCase();
  const value = { version: 1, kind: "presentation", theme: "sage", slides: [] };
  if (["odp", "otp", "fodp"].includes(extension)) {
    let source;
    if (extension === "fodp") source = await file.text();
    else {
      const parts = await readArchive(file, name => ["mimetype", "content.xml", "META-INF/manifest.xml"].includes(name));
      if (!parts["content.xml"] || !parts.mimetype) throw new Error("This is not an OpenDocument presentation.");
      const mime = new TextDecoder().decode(parts.mimetype);
      if (!["application/vnd.oasis.opendocument.presentation", "application/vnd.oasis.opendocument.presentation-template"].includes(mime)) throw new Error("This OpenDocument file is not a presentation.");
      if (parts["META-INF/manifest.xml"] && /encryption-data/.test(new TextDecoder().decode(parts["META-INF/manifest.xml"]))) throw new Error("Encrypted presentations are not supported.");
      source = new TextDecoder().decode(parts["content.xml"]);
    }
    const parsed = parseXML(source, "OpenDocument presentation");
    if (!all(parsed, "office", "presentation").length) throw new Error("This file has no presentation content.");
    for (const page of all(parsed, "draw", "page")) {
      const frames = all(page, "draw", "frame");
      const text = odfText;
      const titleFrame = frames.find(frame => ["title", "subtitle"].includes(frame.getAttributeNS(NS.presentation, "class")));
      const notes = all(page, "presentation", "notes")[0];
      const bodyFrames = frames.filter(frame => frame !== titleFrame && !all(page, "presentation", "notes").some(note => note.contains(frame)));
      const content = bodyFrames.map(text).filter(Boolean);
      value.slides.push({ title: titleFrame ? text(titleFrame) : content.shift() || "Untitled slide", body: content.join("\n\n"), notes: notes ? text(notes) : "" });
    }
  } else {
    const parts = await readArchive(file, name => /^ppt\/.*\.(?:xml|rels)$/.test(name));
    const xml = name => {
      if (!parts[name]) throw new Error(`Missing presentation part: ${name}`);
      return parseXML(new TextDecoder().decode(parts[name]), name);
    };
    const main = xml("ppt/presentation.xml");
    const rels = xml("ppt/_rels/presentation.xml.rels");
    const relationships = new Map([...rels.documentElement.children].filter(rel => rel.getAttribute("TargetMode") !== "External").map(rel => [rel.getAttribute("Id"), rel.getAttribute("Target")]));
    for (const id of all(main, "p", "sldId")) {
      const path = partPath("ppt/presentation.xml", relationships.get(id.getAttributeNS(NS.r, "id")));
      const slide = xml(path);
      let title = "", body = [], hasTitle = false;
      const shapes = all(slide, "p", "sp");
      const folioShapes = ["Folio title", "Folio body"].every(name => shapes.some(shape => all(shape, "p", "cNvPr")[0]?.getAttribute("name") === name));
      for (const shape of shapes) {
        const paragraphs = all(shape, "a", "p").map(pptParagraph).join("\n");
        const placeholder = all(shape, "p", "ph")[0];
        if (!hasTitle && (["title", "ctrTitle"].includes(placeholder?.getAttribute("type")) || (folioShapes && all(shape, "p", "cNvPr")[0]?.getAttribute("name") === "Folio title"))) { title = paragraphs; hasTitle = true; }
        else if (paragraphs) body.push(paragraphs);
      }
      for (const table of all(slide, "a", "tbl")) {
        const rows = [...table.children].filter(child => child.namespaceURI === NS.a && child.localName === "tr")
          .map(row => [...row.children].filter(child => child.namespaceURI === NS.a && child.localName === "tc")
            .map(cell => all(cell, "a", "p").map(pptParagraph).join("\n")).join(" | "));
        if (rows.length) body.push(rows.join("\n"));
      }
      if (!hasTitle) title = body.shift() || "Untitled slide";
      let notes = "";
      const relName = `${path.slice(0, path.lastIndexOf("/") + 1)}_rels/${path.split("/").pop()}.rels`;
      if (parts[relName]) {
        const notesRel = [...xml(relName).documentElement.children].find(rel => rel.getAttribute("Type")?.endsWith("/notesSlide") && rel.getAttribute("TargetMode") !== "External");
        if (notesRel) {
          const note = xml(partPath(path, notesRel.getAttribute("Target")));
          notes = all(note, "p", "sp").filter(shape => all(shape, "p", "ph")[0]?.getAttribute("type") === "body").flatMap(shape => all(shape, "a", "p").map(pptParagraph)).join("\n");
        }
      }
      value.slides.push({ title, body: body.join("\n\n"), notes });
    }
  }
  return validatePresentation(value);
}

function odfPresentation(value, flat) {
  const namespaces = `xmlns:office="${NS.office}" xmlns:draw="${NS.draw}" xmlns:text="${NS.text}" xmlns:presentation="${NS.presentation}" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"`;
  const paragraphs = (text, style) => text.split("\n").map(line => `<text:p text:style-name="${style}">${x(line).replace(/ {2,}/g, space => `<text:s text:c="${space.length}"/>`).replace(/\t/g, "<text:tab/>")}</text:p>`).join("");
  const slides = value.slides.map((slide, i) => `<draw:page draw:name="Slide ${i + 1}" draw:style-name="Slide" draw:master-page-name="Default"><draw:frame presentation:class="title" svg:x="1cm" svg:y="1cm" svg:width="25.4cm" svg:height="2.5cm"><draw:text-box>${paragraphs(slide.title, "Title")}</draw:text-box></draw:frame><draw:frame presentation:class="outline" svg:x="1cm" svg:y="4cm" svg:width="25.4cm" svg:height="10cm"><draw:text-box>${paragraphs(slide.body, "Body")}</draw:text-box></draw:frame><presentation:notes><draw:frame presentation:class="notes"><draw:text-box>${paragraphs(slide.notes, "Notes")}</draw:text-box></draw:frame></presentation:notes></draw:page>`).join("");
  const textStyles = [["Title", 30], ["Body", 20], ["Notes", 12]].map(([name, size]) => `<style:style style:name="${name}" style:family="paragraph"><style:text-properties fo:color="#${name === "Notes" ? "243E35" : colors[value.theme][1]}" fo:font-size="${size}pt"${name === "Title" ? ' fo:font-weight="bold"' : ""}/></style:style>`).join("");
  const styles = `<office:automatic-styles><style:page-layout style:name="Wide"><style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm" style:print-orientation="landscape"/></style:page-layout><style:style style:name="Slide" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="#${colors[value.theme][0]}"/></style:style>${textStyles}</office:automatic-styles>`;
  const masters = '<office:master-styles><style:master-page style:name="Default" style:page-layout-name="Wide"/></office:master-styles>';
  return `<?xml version="1.0" encoding="UTF-8"?><office:${flat ? "document" : "document-content"} ${namespaces} office:version="1.2"${flat ? ' office:mimetype="application/vnd.oasis.opendocument.presentation"' : ""}>${styles}${flat ? masters : ""}<office:body><office:presentation>${slides}</office:presentation></office:body></office:${flat ? "document" : "document-content"}>`;
}

export async function exportPresentation(value, format, title = "Presentation") {
  validatePresentation(value);
  if (!Object.hasOwn(SLIDE_EXPORTS, format)) throw new Error("Unsupported presentation export format.");
  if (format === "key") return (await import("./iwork.js")).exportIwork("presentation", value);
  if (format === "json") return new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  if (format === "md" || format === "txt") return new Blob([value.slides.map(slide => `${format === "md" ? "# " : ""}${slide.title}\n\n${slide.body}`).join("\n\n---\n\n")], { type: format === "md" ? "text/markdown" : "text/plain" });
  const [background, foreground] = colors[value.theme];
  if (format === "html") {
    return new Blob([`<!doctype html><meta charset="utf-8"><meta name="folio-kind" content="presentation"><title>${x(title)}</title><style>body{margin:0;background:#ddd;font-family:Arial,sans-serif}section{box-sizing:border-box;aspect-ratio:16/9;max-width:1100px;margin:2rem auto;padding:5%;background:#${background};color:#${foreground};overflow:auto}h1{font-size:clamp(22px,4vw,48px)}p{white-space:pre-wrap;font-size:clamp(16px,2vw,28px)}@media print{section{margin:0;break-after:page}details{display:none}}</style>${value.slides.map(slide => `<section><h1>${x(slide.title)}</h1><p>${x(slide.body)}</p><details><summary>Speaker notes</summary><p>${x(slide.notes)}</p></details></section>`).join("")}${embeddedJSON(value)}`], { type: "text/html" });
  }
  if (format === "pdf") {
    if (value.slides.some(slide => slide.title.length > 160 || slide.body.split("\n").reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / 80)), 0) > 20)) throw new Error("Slide PDF export requires titles up to 160 characters and body text fitting 20 lines (about 80 characters per line). Split long slides, or use PPTX/HTML.");
    return pdfFromDefinition({
      info: { title }, pageSize: { width: 960, height: 540 }, pageMargins: [48, 36, 48, 36],
      background: (_page, size) => ({ canvas: [{ type: "rect", x: 0, y: 0, w: size.width, h: size.height, color: `#${background}` }] }),
      pageBreakBefore: node => {
        if (node.id?.startsWith("folio-slide-") && node.pageNumbers.length > 1) throw new Error("A slide is too long to fit on one PDF page. Split it or use PPTX/HTML.");
        return false;
      },
      content: value.slides.map((slide, i) => ({
        id: `folio-slide-${i}`,
        stack: [{ text: slide.title || " ", fontSize: 24, bold: true, color: `#${foreground}`, margin: [0, 0, 0, 20] }, { text: slide.body || " ", fontSize: 14, color: `#${foreground}` }],
        ...(i ? { pageBreak: "before" } : {}),
      })),
    });
  }
  if (format === "pptx") {
    for (const slide of value.slides) for (const text of [slide.title, slide.body, slide.notes]) x(text);
    const Pptx = await browserLibrary("https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js", "PptxGenJS", "PowerPoint export support");
    const deck = new Pptx();
    deck.layout = "LAYOUT_WIDE";
    deck.title = title;
    deck.author = "Folio";
    deck.subject = "Basic text presentation exported from Folio";
    for (const source of value.slides) {
      const slide = deck.addSlide();
      slide.background = { color: background };
      slide.addText(source.title, { objectName: "Folio title", x: .6, y: .45, w: 12.1, h: 1.1, fontSize: 30, bold: true, color: foreground, breakLine: false, fit: "shrink", margin: 0 });
      slide.addText(source.body, { objectName: "Folio body", x: .6, y: 1.9, w: 12.1, h: 4.9, fontSize: 22, color: foreground, valign: "top", fit: "shrink", margin: 0 });
      if (source.notes) slide.addNotes(source.notes);
    }
    return deck.write({ outputType: "blob", compression: true });
  }
  const content = odfPresentation(value, format === "fodp");
  if (format === "fodp") return new Blob([content], { type: "application/vnd.oasis.opendocument.presentation-flat-xml" });
  const { zipSync, strToU8 } = await zipLibrary();
  const flat = parseXML(odfPresentation(value, true));
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles xmlns:office="${NS.office}" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">${new XMLSerializer().serializeToString(all(flat, "office", "automatic-styles")[0])}${new XMLSerializer().serializeToString(all(flat, "office", "master-styles")[0])}</office:document-styles>`;
  return new Blob([zipSync({
    mimetype: [strToU8("application/vnd.oasis.opendocument.presentation"), { level: 0 }],
    "content.xml": strToU8(content),
    "styles.xml": strToU8(styles),
    "META-INF/manifest.xml": strToU8('<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation" manifest:version="1.2"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/></manifest:manifest>'),
  })], { type: "application/vnd.oasis.opendocument.presentation" });
}
