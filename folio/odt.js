import { MAX_BYTES, sanitizeHTML } from "./client.js";

export const ODT_MIME = "application/vnd.oasis.opendocument.text";
export const ODT_WARNING = "Folio converts basic text, headings, emphasis, and lists. Page layout, tables, images, links, comments, tracked changes, and other advanced features may be lost or simplified. The original ODT is not retained. Keep a backup before continuing.";
const NS = {
  office: "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
  text: "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
  style: "urn:oasis:names:tc:opendocument:xmlns:style:1.0",
  fo: "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0",
  manifest: "urn:oasis:names:tc:opendocument:xmlns:manifest:1.0",
};
const XML_LIMIT = 2 * 1024 * 1024;
let library;
async function zipLibrary() {
  if (!library) library = import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js").catch(error => {
    library = null;
    throw new Error(`Could not load ODT support. Check your connection and try again. ${error.message}`);
  });
  return library;
}

function parseXML(source, label) {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error(`${label}: XML entities and document types are not supported.`);
  const xml = new DOMParser().parseFromString(source, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error(`${label}: invalid XML.`);
  return xml;
}
const attr = (node, namespace, name) => node.getAttributeNS(NS[namespace], name);
const nodes = (root, namespace, name) => [...root.getElementsByTagNameNS(NS[namespace], name)];
const escapeXML = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function odtToHTML(contentXML, stylesXML = "") {
  const content = parseXML(contentXML, "content.xml");
  if (content.documentElement.namespaceURI !== NS.office || content.documentElement.localName !== "document-content") {
    throw new Error("This ODT has no valid document content.");
  }
  const body = nodes(content, "office", "text")[0];
  if (!body) throw new Error("This file is not an ODT text document.");
  const styles = new Map(), listStyles = new Map();
  for (const xml of [stylesXML ? parseXML(stylesXML, "styles.xml") : null, content].filter(Boolean)) {
    for (const style of nodes(xml, "style", "style")) styles.set(attr(style, "style", "name"), style);
    for (const style of nodes(xml, "text", "list-style")) {
      listStyles.set(attr(style, "style", "name"), nodes(style, "text", "list-level-style-number").length > 0);
    }
  }
  function emphasis(name, seen = new Set()) {
    if (!name || seen.has(name)) return {};
    if (seen.size > 32) throw new Error("This ODT has excessively nested styles.");
    seen.add(name);
    const style = styles.get(name);
    if (!style) return {};
    const result = emphasis(attr(style, "style", "parent-style-name"), seen);
    const props = nodes(style, "style", "text-properties")[0];
    if (props) {
      const values = {
        b: attr(props, "fo", "font-weight"),
        i: attr(props, "fo", "font-style"),
        u: attr(props, "style", "text-underline-style"),
        s: attr(props, "style", "text-line-through-style"),
      };
      for (const [key, value] of Object.entries(values)) if (value) {
        result[key] = key === "b" ? value === "bold" || Number(value) >= 600 : key === "i" ? ["italic", "oblique"].includes(value) : value !== "none";
      }
    }
    return result;
  }
  const output = document.createElement("div");
  let count = 0, textSize = 0;
  function appendText(target, text) {
    textSize += text.length;
    if (textSize > XML_LIMIT) throw new Error("Expanded ODT text exceeds the 2 MB limit.");
    target.append(document.createTextNode(text));
  }
  function convert(source, target, depth = 0) {
    if (depth > 80 || ++count > 50000) throw new Error("This ODT is too complex to import.");
    if (source.nodeType === Node.TEXT_NODE) {
      // Formatting whitespace outside text paragraphs is not document content.
      if (source.parentElement?.namespaceURI === NS.text && ["p", "h", "span", "a"].includes(source.parentElement.localName)) appendText(target, source.textContent);
      return;
    }
    if (source.nodeType !== Node.ELEMENT_NODE) return;
    const name = source.localName, namespace = source.namespaceURI;
    if (namespace === NS.office && ["scripts", "annotation", "annotation-end", "forms"].includes(name)) return;
    if (namespace === NS.text && ["tracked-changes", "change-start", "change-end", "change", "sequence-decls"].includes(name)) return;
    if (namespace === NS.text && ["s", "tab", "line-break"].includes(name)) {
      if (name === "line-break") target.append(document.createElement("br"));
      else {
        const spaces = name === "tab" ? 4 : Number(attr(source, "text", "c") || 1);
        if (!Number.isInteger(spaces) || spaces < 1 || spaces > 10000) throw new Error("This ODT contains an invalid space count.");
        appendText(target, "\u00a0".repeat(spaces));
      }
      return;
    }
    if (name === "frame" && namespace === "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0") {
      const placeholder = document.createElement("p");
      placeholder.textContent = "[Image or drawing omitted]";
      target.append(placeholder);
      return;
    }
    let tag = null;
    if (namespace === NS.text) {
      if (name === "p") tag = "p";
      if (name === "h") tag = `h${Math.min(3, Math.max(1, Number(attr(source, "text", "outline-level")) || 1))}`;
      if (name === "list") tag = listStyles.get(attr(source, "text", "style-name")) ? "ol" : "ul";
      if (name === "list-item") tag = "li";
    }
    const child = tag ? document.createElement(tag) : document.createDocumentFragment();
    let inner = child;
    const flags = emphasis(attr(source, "text", "style-name"));
    for (const key of ["b", "i", "u", "s"]) if (flags[key]) {
      const wrapper = document.createElement(key);
      inner.append(wrapper);
      inner = wrapper;
    }
    for (const node of source.childNodes) convert(node, inner, depth + 1);
    target.append(child);
  }
  for (const node of body.childNodes) convert(node, output);
  const html = sanitizeHTML(output.innerHTML);
  if (new Blob([html]).size > XML_LIMIT) throw new Error("Converted ODT content exceeds the 2 MB text limit.");
  return html || "<p></p>";
}

export async function importODT(file) {
  if (file.size > MAX_BYTES) throw new Error("ODT uploads must be smaller than 5 MB.");
  const { unzipSync, strFromU8 } = await zipLibrary();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let entries = 0, expanded = 0;
  let files;
  try {
    files = unzipSync(bytes, { filter: entry => {
      expanded += entry.originalSize;
      if (++entries > 256 || expanded > 20 * 1024 * 1024) throw new Error("ODT archive exceeds the safe expansion limit.");
      const needed = ["mimetype", "content.xml", "styles.xml", "META-INF/manifest.xml"].includes(entry.name);
      if (needed && entry.originalSize > XML_LIMIT) throw new Error("ODT XML exceeds the 2 MB limit.");
      return needed;
    } });
  } catch (error) {
    throw new Error(`Could not open this ODT archive: ${error.message}`);
  }
  for (const data of Object.values(files)) if (data.length > XML_LIMIT) throw new Error("ODT XML exceeds the 2 MB limit.");
  if (!files.mimetype || strFromU8(files.mimetype) !== ODT_MIME || !files["content.xml"] || !files["META-INF/manifest.xml"]) {
    throw new Error("This file is not a supported ODT package.");
  }
  const manifest = parseXML(strFromU8(files["META-INF/manifest.xml"]), "manifest.xml");
  if (nodes(manifest, "manifest", "encryption-data").length) throw new Error("Encrypted ODT files are not supported. Save an unencrypted copy first.");
  return odtToHTML(strFromU8(files["content.xml"]), files["styles.xml"] ? strFromU8(files["styles.xml"]) : "");
}

export async function exportODT(html) {
  const { zipSync, strToU8 } = await zipLibrary();
  const source = document.createElement("div");
  source.innerHTML = sanitizeHTML(html);
  const styles = new Map();
  function blocks(parent, depth) {
    let output = "", inline = "";
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE && ["P", "DIV", "H1", "H2", "H3", "UL", "OL", "PRE", "BLOCKQUOTE"].includes(child.nodeName)) {
        if (inline) { output += `<text:p>${inline}</text:p>`; inline = ""; }
        output += convert(child, depth + 1);
      } else inline += convert(child, depth + 1);
    }
    if (inline || !output) output += `<text:p>${inline}</text:p>`;
    return output;
  }
  function styleName(flags) {
    const name = `T${flags.join("")}`;
    if (!styles.has(name)) {
      const properties = flags.map(flag => ({ b: 'fo:font-weight="bold"', i: 'fo:font-style="italic"', u: 'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"', s: 'style:text-line-through-style="solid"' }[flag])).join(" ");
      styles.set(name, `<style:style style:name="${name}" style:family="text"><style:text-properties ${properties}/></style:style>`);
    }
    return name;
  }
  function convert(node, depth = 0) {
    if (depth > 80) throw new Error("This document is too deeply nested to export.");
    if (node.nodeType === Node.TEXT_NODE) return escapeXML(node.textContent).replace(/\u00a0| {2,}/g, match => `<text:s text:c="${match.length}"/>`).replace(/\t/g, "<text:tab/>").replace(/\r?\n/g, "<text:line-break/>");
    const name = node.nodeName.toLowerCase();
    if (["div", "blockquote"].includes(name)) return blocks(node, depth);
    if (name === "li") return `<text:list-item>${blocks(node, depth)}</text:list-item>`;
    const children = [...node.childNodes].map(child => convert(child, depth + 1)).join("");
    if (name === "br") return "<text:line-break/>";
    if (["h1", "h2", "h3"].includes(name)) return `<text:h text:outline-level="${name.slice(1)}">${children}</text:h>`;
    if (["p", "pre"].includes(name)) return `<text:p>${children}</text:p>`;
    if (["ul", "ol"].includes(name)) return `<text:list text:style-name="${name === "ol" ? "Numbered" : "Bullets"}">${children}</text:list>`;
    const flag = { b: "b", strong: "b", i: "i", em: "i", u: "u", s: "s" }[name];
    return flag ? `<text:span text:style-name="${styleName([flag])}">${children}</text:span>` : children;
  }
  const body = blocks(source, 0);
  const declarations = Object.entries(NS).filter(([key]) => key !== "manifest").map(([key, value]) => `xmlns:${key}="${value}"`).join(" ");
  const lists = ["Bullets", "Numbered"].map(name => `<text:list-style style:name="${name}">${Array.from({ length: 10 }, (_, index) => name === "Bullets" ? `<text:list-level-style-bullet text:level="${index + 1}" text:bullet-char="•"/>` : `<text:list-level-style-number text:level="${index + 1}" style:num-format="1"/>`).join("")}</text:list-style>`).join("");
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${declarations} office:version="1.2"><office:automatic-styles>${[...styles.values()].join("")}${lists}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`;
  if (strToU8(content).length > XML_LIMIT) throw new Error("The exported ODT exceeds the 2 MB text limit.");
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="${NS.manifest}" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${ODT_MIME}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`;
  const zip = zipSync({
    mimetype: [strToU8(ODT_MIME), { level: 0 }],
    "content.xml": strToU8(content),
    "META-INF/manifest.xml": strToU8(manifest),
  });
  return new Blob([zip], { type: ODT_MIME });
}
