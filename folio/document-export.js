import { sanitizeHTML, validFontName } from "./client.js";
import { zipLibrary, escapeXML } from "./archive.js";
import { exportODT } from "./odt.js";
import { markdownFromHTML } from "./document-import.js";
import { browserLibrary } from "./libraries.js";
import { loadPDF } from "./pdf.js";

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const xml = escapeXML;
const blockTags = new Set(["P", "DIV", "H1", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "PRE"]);

// All exporters share a small semantic model, rather than flattening rich text.
export function documentModel(html) {
  if (new Blob([html]).size > 2 * 1024 * 1024) throw new Error("Document exports are limited to 2 MB of rich text.");
  const root = document.createElement("div");
  root.innerHTML = sanitizeHTML(html);
  let count = 0;
  function visit(parent, inherited = {}, depth = 0) {
    if (depth > 64 || ++count > 30000) throw new Error("This document is too complex to export.");
    const result = [];
    let runs = [];
    const flush = () => {
      if (runs.length) { result.push({ type: "paragraph", runs }); runs = []; }
    };
    function inline(node, flags, level) {
      if (level > 64 || ++count > 30000) throw new Error("This document is too complex to export.");
      if (node.nodeType === Node.TEXT_NODE) {
        runs.push({ text: node.textContent, ...flags });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.tagName === "BR") { runs.push({ text: "\n", ...flags }); return; }
      const property = { B: "bold", STRONG: "bold", I: "italics", EM: "italics", U: "underline", S: "strike" }[node.tagName];
      const next = { ...flags, ...(property ? { [property]: true } : {}) };
      if (node.tagName === "SPAN") {
        const family = node.style.fontFamily.replace(/^["']|["']$/g, "");
        const size = /^(\d+(?:\.\d+)?)(pt|px)$/.exec(node.style.fontSize);
        if (validFontName(family)) next.fontName = family;
        if (size) next.fontSize = Number(size[1]) * (size[2] === "px" ? .75 : 1);
      }
      for (const child of node.childNodes) inline(child, next, level + 1);
    }
    for (const node of parent.childNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE || !blockTags.has(node.tagName)) {
        inline(node, inherited, depth);
        continue;
      }
      flush();
      if (["UL", "OL"].includes(node.tagName)) {
        result.push({
          type: "list", ordered: node.tagName === "OL",
          items: [...node.children].filter(child => child.tagName === "LI").map(child => visit(child, inherited, depth + 1)),
        });
      } else {
        const children = visit(node, inherited, depth + 1);
        if (node.tagName === "BLOCKQUOTE") {
          for (const child of children) if (child.type === "paragraph") child.indent = (child.indent || 0) + 1;
        }
        const heading = /^H[1-3]$/.test(node.tagName) ? Number(node.tagName.slice(1)) : 0;
        if (heading) {
          for (const child of children) if (child.type === "paragraph") child.heading = heading;
        }
        result.push(...(children.length ? children : [{ type: "paragraph", runs: [] }]));
      }
    }
    flush();
    return result;
  }
  const result = visit(root);
  return result.length ? result : [{ type: "paragraph", runs: [] }];
}

export async function exportDOCX(html) {
  const model = documentModel(html);
  const { zipSync, strToU8 } = await zipLibrary();
  let nextNumber = 0;
  const numbers = [];
  function run(value) {
    const font = value.fontName ? `<w:rFonts w:ascii="${xml(value.fontName)}" w:hAnsi="${xml(value.fontName)}" w:cs="${xml(value.fontName)}"/>` : "";
    const size = value.fontSize ? `<w:sz w:val="${Math.round(value.fontSize * 2)}"/><w:szCs w:val="${Math.round(value.fontSize * 2)}"/>` : "";
    const properties = `${font}${size}${value.bold ? "<w:b/>" : ""}${value.italics ? "<w:i/>" : ""}${value.underline ? '<w:u w:val="single"/>' : ""}${value.strike ? "<w:strike/>" : ""}`;
    return `<w:r><w:rPr>${properties}</w:rPr>${value.text.split(/(\n|\t)/).map(text => text === "\n" ? "<w:br/>" : text === "\t" ? "<w:tab/>" : `<w:t xml:space="preserve">${xml(text)}</w:t>`).join("")}</w:r>`;
  }
  function paragraph(node, list) {
    const heading = node.heading ? `<w:pStyle w:val="Heading${node.heading}"/>` : "";
    const numbering = list?.numbered ? `<w:numPr><w:ilvl w:val="${list.level}"/><w:numId w:val="${list.id}"/></w:numPr>` : "";
    const left = (list && !list.numbered ? 720 * (list.level + 1) : 0) + (node.indent || 0) * 720;
    const indent = left && !list?.numbered ? `<w:ind w:left="${left}"/>` : "";
    return `<w:p><w:pPr>${heading}${numbering}${indent}</w:pPr>${node.runs.map(run).join("")}</w:p>`;
  }
  function blocks(nodes, level = 0) {
    if (level > 8) throw new Error("Word export supports up to nine nested list levels.");
    return nodes.map(node => {
      if (node.type !== "list") return paragraph(node);
      const id = ++nextNumber;
      numbers.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${node.ordered ? 1 : 0}"/></w:num>`);
      return node.items.map(item => {
        let first = true;
        let output = "";
        for (const child of item) {
          if (child.type === "list") {
            if (first) { output += paragraph({ runs: [] }, { id, level, numbered: true }); first = false; }
            output += blocks([child], level + 1);
          } else {
            output += paragraph(child, { id, level, numbered: first });
            first = false;
          }
        }
        return output || paragraph({ runs: [] }, { id, level, numbered: true });
      }).join("");
    }).join("");
  }
  const body = blocks(model);
  const w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const styles = `<w:styles xmlns:w="${w}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>${[1, 2, 3].map((level, index) => `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${index}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[40, 32, 27][index]}"/></w:rPr></w:style>`).join("")}</w:styles>`;
  const abstracts = [false, true].map((ordered, id) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="multilevel"/>${Array.from({ length: 9 }, (_, level) => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${ordered ? "decimal" : "bullet"}"/><w:lvlText w:val="${ordered ? `%${level + 1}.` : "•"}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join("")}</w:abstractNum>`).join("");
  const relationships = "http://schemas.openxmlformats.org/package/2006/relationships";
  const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const parts = {
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>',
    "_rels/.rels": `<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${officeRel}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `<w:document xmlns:w="${w}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`,
    "word/_rels/document.xml.rels": `<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${officeRel}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${officeRel}/numbering" Target="numbering.xml"/></Relationships>`,
    "word/styles.xml": styles,
    "word/numbering.xml": `<w:numbering xmlns:w="${w}">${abstracts}${numbers.join("")}</w:numbering>`,
  };
  return new Blob([zipSync(Object.fromEntries(Object.entries(parts).map(([name, value]) => [name, strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${value}`)])))], { type: DOCX_MIME });
}

function rtfText(text) {
  let result = "";
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index), character = text[index];
    if ("\\{}".includes(character)) result += `\\${character}`;
    else if (character === "\n") result += "\\line ";
    else if (character === "\t") result += "\\tab ";
    else if (code > 126 || code < 32) result += `\\u${code > 32767 ? code - 65536 : code}?`;
    else result += character;
  }
  return result;
}

export function exportRTF(html) {
  function blocks(nodes, level = 0) {
    return nodes.map(node => {
      if (node.type === "list") return node.items.map((item, index) => {
        const prefix = node.ordered ? `${index + 1}. ` : "\u2022 ";
        const paragraphs = item.length ? item : [{ type: "paragraph", runs: [] }];
        return paragraphs.map((child, position) => child.type === "list" ? blocks([child], level + 1) : paragraph(child, level + 1, position === 0 ? prefix : "")).join("");
      }).join("");
      return paragraph(node, level);
    }).join("");
  }
  function paragraph(node, level, prefix = "") {
    const size = node.heading ? [40, 32, 27][node.heading - 1] : 22;
    const text = node.runs.map(run => `{${run.bold || node.heading ? "\\b " : ""}${run.italics ? "\\i " : ""}${run.underline ? "\\ul " : ""}${run.strike ? "\\strike " : ""}${rtfText(run.text)}}`).join("");
    return `\\pard\\sa140\\li${level * 480}\\fs${size} ${rtfText(prefix)}${text}\\par\n`;
  }
  return new Blob([`{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0 Arial;}}\\f0\n${blocks(documentModel(html))}}`], { type: "application/rtf" });
}

let pdfLibrary;
async function pdfMake() {
  if (!pdfLibrary) pdfLibrary = (async () => {
    await browserLibrary("https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/pdfmake.min.js", "pdfMake", "PDF export support");
    await browserLibrary("https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/vfs_fonts.js", "pdfMake", "PDF export fonts");
    if (!window.pdfMake?.createPdf) throw new Error("PDF export library did not initialize.");
    return window.pdfMake;
  })().catch(error => { pdfLibrary = null; throw error; });
  return pdfLibrary;
}

export async function exportPDF(html, title) {
  function blocks(nodes) {
    return nodes.map(node => {
      if (node.type === "list") return {
        [node.ordered ? "ol" : "ul"]: node.items.map(item => ({ stack: blocks(item.length ? item : [{ type: "paragraph", runs: [] }]) })),
        margin: [0, 0, 0, 8],
      };
      return {
        text: node.runs.length ? node.runs.map(run => ({
          text: run.text, bold: Boolean(run.bold || node.heading), italics: Boolean(run.italics),
          decoration: [...(run.underline ? ["underline"] : []), ...(run.strike ? ["lineThrough"] : [])],
        })) : " ",
        fontSize: node.heading ? [22, 18, 15][node.heading - 1] : 11,
        margin: [0, node.heading ? 12 : 0, 0, 8],
      };
    });
  }
  const content = blocks(documentModel(html));
  return pdfFromDefinition({ info: { title }, content });
}

export async function pdfFromDefinition(definition) {
  const api = await pdfMake();
  // The synchronous stream API propagates layout errors; stream errors also reject.
  const stream = api.createPdf({ pageSize: "A4", pageMargins: [48, 48, 48, 48], defaultStyle: { font: "Roboto", fontSize: 11, lineHeight: 1.25 }, ...definition }).getStream();
  const blob = await new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", chunk => chunks.push(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(new Blob(chunks, { type: "application/pdf" })));
    stream.end();
  });
  const required = new Map();
  function collect(value) {
    if (typeof value === "string") {
      for (const character of value) if (character.codePointAt(0) > 0x7f && !/\s/u.test(character)) required.set(character, (required.get(character) || 0) + 1);
    } else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") {
      if (value.text !== undefined) collect(value.text);
      for (const key of ["stack", "columns", "ul", "ol", "table", "body"]) if (value[key] !== undefined) collect(value[key]);
    }
  }
  collect(definition.content);
  if (required.size) {
    const pdf = await loadPDF();
    const task = pdf.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
    try {
      const doc = await task.promise;
      for (let pageNumber = 1; pageNumber <= doc.numPages && required.size; pageNumber++) {
        const page = await doc.getPage(pageNumber);
        const content = await page.getTextContent();
        for (const item of content.items) for (const character of item.str || "") {
          if (required.has(character)) {
            const remaining = required.get(character) - 1;
            if (remaining) required.set(character, remaining);
            else required.delete(character);
          }
        }
        page.cleanup();
      }
      if (required.size) {
        const character = required.keys().next().value;
        throw new Error(`PDF export could not preserve character U+${character.codePointAt(0).toString(16).toUpperCase()}. Use another export format for this text.`);
      }
    } finally {
      await task.destroy();
    }
  }
  return blob;
}

export async function exportDocument(html, title, format) {
  if (format === "pages") return (await import("./iwork.js")).exportIwork("document", html);
  if (format === "docx") return exportDOCX(html);
  if (format === "odt") return exportODT(html);
  if (format === "pdf") return exportPDF(html, title);
  if (format === "rtf") return exportRTF(html);
  if (format === "md") return new Blob([await markdownFromHTML(html)], { type: "text/markdown" });
  if (format === "txt") {
    const model = documentModel(html);
    function text(nodes) {
      return nodes.map(node => node.type === "list" ? node.items.map((item, index) => `${node.ordered ? `${index + 1}.` : "-"} ${text(item)}`).join("\n") : node.runs.map(run => run.text).join("")).join("\n\n");
    }
    return new Blob([text(model)], { type: "text/plain" });
  }
  if (format === "fodt") {
    const { unzipSync, strFromU8 } = await zipLibrary();
    const parts = unzipSync(new Uint8Array(await (await exportODT(html)).arrayBuffer()));
    const flat = strFromU8(parts["content.xml"]).replace(/office:document-content/g, "office:document").replace('office:version="1.2"', `office:version="1.2" office:mimetype="application/vnd.oasis.opendocument.text"`);
    return new Blob([flat], { type: "application/vnd.oasis.opendocument.text-flat-xml" });
  }
  if (format === "html") return new Blob([`<!doctype html><html lang="en"><meta charset="utf-8"><title>${xml(title)}</title><style>[data-folio-page="true"]{box-sizing:border-box;width:100%;margin:0 auto}</style><body>${sanitizeHTML(html)}</body></html>`], { type: "text/html" });
  throw new Error(`Unsupported document export format: ${format}`);
}

export function documentFilename(title, format) {
  if (!["docx", "odt", "fodt", "pages", "pdf", "rtf", "html", "md", "txt"].includes(format)) throw new Error("Unsupported document export format.");
  return `${title.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/\.(?:docx?|dotx|od[ft]|fodt|pages|pdf|rtf|html?|md|markdown|txt)$/i, "").trim() || "Document"}.${format}`;
}
