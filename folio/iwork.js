import { MAX_BYTES, validFontName } from "./client.js";
import { readArchive } from "./archive.js";
import { markdownFromHTML, markdownToHTML } from "./document-import.js";
import { formulaLibrary, validateWorkbook, workbookCalculator } from "./spreadsheet.js?v=6";
import { validatePresentation } from "./presentation.js";
import { documentModel } from "./document-export.js";

export const IWORK_TYPES = {
  pages: "application/vnd.apple.pages",
  numbers: "application/vnd.apple.numbers",
  key: "application/vnd.apple.keynote"
};

export function iworkBlob(content) {
  const match = /^data:(application\/vnd\.apple\.(?:pages|numbers|keynote));base64,([A-Za-z0-9+/]*={0,2})$/.exec(content);
  if (!match) throw new Error("This Apple file has an invalid stored format.");
  let binary;
  try { binary = atob(match[2]); }
  catch { throw new Error("This Apple file could not be decoded."); }
  if (binary.length > MAX_BYTES || !binary.startsWith("PK\x03\x04")) throw new Error("This Apple file is not a supported ZIP package or exceeds 5 MB.");
  return new Blob([Uint8Array.from(binary, character => character.charCodeAt(0))], { type: match[1] });
}

export async function readIwork(file, extension) {
  if (!Object.hasOwn(IWORK_TYPES, extension)) throw new Error("Unsupported Apple file type.");
  if (file.size > MAX_BYTES) throw new Error("Apple files must be smaller than 5 MB.");
  await readArchive(file, () => false);
  const content = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(new Blob([file], { type: IWORK_TYPES[extension] }));
  });
  iworkBlob(content);
  return content;
}

export function iworkExtension(content) {
  const type = iworkBlob(content).type;
  return Object.keys(IWORK_TYPES).find(extension => IWORK_TYPES[extension] === type);
}

export async function pagesPreview(content) {
  if (iworkExtension(content) !== "pages") throw new Error("A Pages file is required for this preview.");
  const parts = await readArchive(iworkBlob(content), name => name === "preview.jpg");
  const bytes = parts["preview.jpg"];
  if (!bytes) return null;
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error("The embedded Pages preview is not a valid JPEG.");
  return new Blob([bytes], { type: "image/jpeg" });
}

const conversionLimit = 10000;
let library;
function iworkLibrary() {
  if (!library) library = import("https://cdn.jsdelivr.net/npm/cupertino-files@0.7.0/dist/index.js").catch(error => {
    library = null;
    throw new Error(`Could not load Apple conversion support. Check your connection and try again. ${error.message}`);
  });
  return library;
}

async function preflightIwork(blob) {
  let expanded = 0, count = 0;
  const check = bytes => {
    let position = 0;
    while (position < bytes.length) {
      if (position + 4 > bytes.length || bytes[position] !== 0) throw new Error("This Apple file uses unsupported or invalid IWA compression.");
      const length = bytes[position + 1] + bytes[position + 2] * 256 + bytes[position + 3] * 65536;
      position += 4;
      const end = position + length;
      if (end > bytes.length) throw new Error("This Apple file has a truncated IWA component.");
      let size = 0, multiplier = 1, complete = false;
      for (let i = 0; i < 5 && position < end; i++) {
        const byte = bytes[position++];
        size += (byte & 127) * multiplier;
        if (!(byte & 128)) { complete = true; break; }
        multiplier *= 128;
      }
      if (!complete || size > 8 * 1024 * 1024 || (expanded += size) > 40 * 1024 * 1024) throw new Error("Apple file exceeds the safe IWA expansion limit.");
      position = end;
    }
    count++;
  };
  const parts = await readArchive(blob, name => /\.iwa$/i.test(name) || /(?:^|\/)index\.zip$/i.test(name));
  for (const [name, bytes] of Object.entries(parts)) {
    if (/\.iwa$/i.test(name)) check(bytes);
    else {
      const nested = await readArchive(new File([bytes], "Index.zip"), name => /\.iwa$/i.test(name));
      for (const component of Object.values(nested)) check(component);
    }
  }
  if (!count) throw new Error("This is not a supported modern Apple iWork file.");
}

function pagesTextPreserved(paragraphs, html) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const normalize = value => value.replace(/[\u0000-\u001f\u2029\ufffc\s]+/g, " ").trim();
  const blocks = parsed.body.querySelectorAll("p, h1, h2, h3, li, blockquote, pre");
  const output = normalize([...blocks].map(block => block.textContent).join(" "));
  let position = 0;
  for (const paragraph of paragraphs) {
    const text = normalize(paragraph.text);
    if (!text) continue;
    const index = output.indexOf(text, position);
    if (index < 0) return false;
    position = index + text.length;
  }
  return true;
}

function pagesTextBoxesPreserved(pages, api, html) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const normalize = value => value.replace(/[\u0000-\u001f\u2029\ufffc\s]+/g, " ").trim();
  const output = normalize(parsed.body.textContent);
  return pages.textStorages(api.STORAGE_KIND.TEXTBOX).every(storage =>
    storage.paragraphs().every(paragraph => {
      const text = normalize(paragraph.text);
      return !text || output.includes(text);
    })
  );
}

function pagesFont(format) {
  const faces = {
    "AvenirNext-Regular": ["Avenir Next", 400],
    "AvenirNext-Medium": ["Avenir Next", 500],
    "AvenirNext-DemiBold": ["Avenir Next", 600],
    "AvenirNext-Bold": ["Avenir Next", 700],
    "AvenirNext-UltraLight": ["Avenir Next", 100],
  };
  const face = faces[format.fontName];
  return face ? { name: face[0], weight: face[1] } : { name: format.fontName };
}

function pagesImageHTML(pages) {
  const figures = [];
  for (const image of pages.images()) {
    const bytes = image.data?.();
    if (!bytes?.length) continue;
    let mime = "image/png";
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = "image/jpeg";
    else if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) mime = "image/gif";
    else if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) mime = "image/webp";
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    const figure = document.createElement("figure");
    const img = document.createElement("img");
    img.src = `data:${mime};base64,${btoa(binary)}`;
    img.alt = image.accessibilityDescription || image.fileName || "Embedded Pages image";
    const geometry = image.geometry?.();
    if (geometry) {
      if (Number.isFinite(geometry.width) && geometry.width > 1) figure.style.width = `${geometry.width}pt`;
      if (Number.isFinite(geometry.height) && geometry.height > 1) img.style.height = `${geometry.height}pt`;
      if (Number.isFinite(geometry.x)) figure.style.marginLeft = `${geometry.x}pt`;
      if (Number.isFinite(geometry.y)) figure.style.marginTop = `${geometry.y}pt`;
    }
    figure.append(img);
    figures.push(figure);
  }
  return figures;
}

function pagesColor(color) {
  if (!color) return "";
  if (![color.r, color.g, color.b].every(value => Number.isFinite(value) && value >= 0 && value <= 1) ||
      (color.a !== undefined && (!Number.isFinite(color.a) || color.a < 0 || color.a > 1))) throw new Error("Pages text contains an unsupported color. Open the original in Pages instead.");
  const alpha = color.a === undefined || color.a === 1 ? "" : ` / ${color.a}`;
  if (color.space === "p3") return `color(display-p3 ${color.r} ${color.g} ${color.b}${alpha})`;
  if (color.space && color.space !== "srgb") throw new Error("Pages text contains an unsupported color space. Open the original in Pages instead.");
  const rgb = [color.r, color.g, color.b].map(value => Math.round(value * 255));
  return color.a === undefined || color.a === 1 ? `rgb(${rgb.join(", ")})` : `rgba(${rgb.join(", ")}, ${color.a})`;
}

function literalPagesHTML(pages, api, allowDrawables = false) {
  const storage = pages.bodyOrUndefined;
  if (!storage || storage.attachments().length || storage.footnotes().length || storage.comments().length ||
      pages.tables().length || (!allowDrawables && pages.drawables().length) ||
      pages.textStorages(api.STORAGE_KIND.HEADER).some(item => item.text.trim()) ||
      pages.textStorages(api.STORAGE_KIND.TEXTBOX).some(item => item.text.trim())) {
    throw new Error("Pages text cannot be converted without alteration. This document contains additional content that cannot safely use the text-preserving fallback. Export it from Pages instead; the original is unchanged.");
  }
  const paragraphs = pages.paragraphs();
  const runs = storage.characterStyleRuns();
  if (paragraphs.length > 30000 || runs.length > 30000 || paragraphs.length * Math.max(1, runs.length) > 1000000) throw new Error("This Pages document is too complex to convert safely.");
  const root = document.createElement("div");
  const setup = pages.pageSetup();
  const geometry = [setup.pageWidth, setup.leftMargin, setup.rightMargin, setup.topMargin, setup.bottomMargin];
  if (geometry.every(Number.isFinite) && setup.pageWidth >= 200 && setup.pageWidth <= 1440 &&
      geometry.slice(1).every(value => value >= 0 && value <= 288) && setup.leftMargin + setup.rightMargin < setup.pageWidth) {
    root.dataset.folioPage = "true";
    root.style.maxWidth = `${setup.pageWidth}pt`;
    root.style.padding = `${setup.topMargin}pt ${setup.rightMargin}pt ${setup.bottomMargin}pt ${setup.leftMargin}pt`;
  }
  let list = null, listTag = "";
  for (const paragraph of paragraphs) {
    const style = paragraph.styleName || "";
    const heading = /^title$/i.test(style) ? 1 : /^heading(?:\s*(\d))?$/i.exec(style);
    const level = typeof heading === "number" ? heading : heading ? Math.min(3, Number(heading[1] || 1) + 1) : 0;
    const listStyle = storage.paragraph(paragraph.index).listStyleName;
    const tag = listStyle && !/^none$/i.test(listStyle) ? (/number|harvard|letter/i.test(listStyle) ? "ol" : "ul") : "";
    if (tag !== listTag) {
      list = tag ? document.createElement(tag) : null;
      if (list) root.append(list);
      listTag = tag;
    }
    const block = document.createElement(tag ? "li" : level ? `h${level}` : "p");
    const styleId = storage.paragraph(paragraph.index).styleId;
    const resolved = styleId === undefined ? undefined : pages.stylesheet.style(styleId)?.resolved();
    const paragraphFormat = resolved?.paragraph || {};
    const base = resolved?.character || {};
    for (const [source, property] of [["spaceBefore", "marginTop"], ["spaceAfter", "marginBottom"], ["leftIndent", "marginLeft"], ["rightIndent", "marginRight"], ["firstLineIndent", "textIndent"]]) {
      const value = paragraphFormat[source];
      if (Number.isFinite(value) && value >= (source === "firstLineIndent" ? -144 : 0) && value <= 288) block.style[property] = `${value}pt`;
    }
    if (Number.isFinite(base.fontSize) && base.fontSize >= 6 && base.fontSize <= 144) block.style.fontSize = `${base.fontSize}pt`;
    block.style.fontWeight = "normal";
    if (Number.isFinite(paragraphFormat.lineSpacing) && paragraphFormat.lineSpacing >= .6 && paragraphFormat.lineSpacing <= 4) block.style.lineHeight = String(Math.round(paragraphFormat.lineSpacing * 1000) / 1000);
    else block.style.lineHeight = "1.2";
    const alignment = { 0: "left", 1: "right", 2: "center", 3: "justify", 4: "start" }[paragraphFormat.alignment];
    if (alignment) block.style.textAlign = alignment;
    block.style.whiteSpace = "pre-wrap";
    const boundaries = [paragraph.start, paragraph.end];
    for (const run of runs) {
      if (run.start > paragraph.start && run.start < paragraph.end) boundaries.push(run.start);
      if (run.end > paragraph.start && run.end < paragraph.end) boundaries.push(run.end);
    }
    boundaries.sort((a, b) => a - b);
    for (let i = 0; i < boundaries.length - 1; i++) {
      const start = boundaries[i], end = boundaries[i + 1];
      if (end <= start) continue;
      const format = storage.characterFormattingAt(start);
      const font = pagesFont(format);
      const bold = Boolean(format.bold || font.weight === 700);
      const fragment = document.createDocumentFragment();
      const pieces = storage.text.slice(start, end).split(/\r\n|[\n\r\u000b\u2028\u2029]/);
      pieces.forEach((piece, index) => {
        if (index) fragment.append(document.createElement("br"));
        fragment.append(document.createTextNode(piece));
      });
      let node = fragment;
      if ((format.fontName && validFontName(format.fontName)) || (format.fontSize >= 6 && format.fontSize <= 144) || format.fontColor || format.capitalization) {
        const span = document.createElement("span");
        if (font.name && validFontName(font.name)) span.style.fontFamily = `"${font.name}"`;
        if (font.weight && !bold) span.style.fontWeight = String(font.weight);
        if (format.fontSize >= 6 && format.fontSize <= 144) span.style.fontSize = `${format.fontSize}pt`;
        const color = pagesColor(format.fontColor);
        if (color) span.style.color = color;
        if (format.capitalization === 1) span.style.textTransform = "uppercase";
        span.append(node);
        node = span;
      }
      for (const [enabled, name] of [[bold, "b"], [format.italic, "i"], [format.underline, "u"], [format.strikethru, "s"]]) {
        if (enabled) { const wrapper = document.createElement(name); wrapper.append(node); node = wrapper; }
      }
      block.append(node);
    }
    if (!block.hasChildNodes()) block.append(document.createElement("br"));
    (list || root).append(block);
  }
  for (const figure of pagesImageHTML(pages)) root.append(figure);
  return root.hasAttribute("data-folio-page") ? root.outerHTML : root.innerHTML;
}

export async function convertIwork(content) {
  const extension = iworkExtension(content);
  const blob = iworkBlob(content);
  await preflightIwork(blob);
  const api = await iworkLibrary();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const document = api.IWorkDocument.open(bytes);
  if (document.app !== (extension === "key" ? "keynote" : extension)) throw new Error("The Apple file type does not match its extension.");
  if (document.compatibility().probe.opaqueComponents.length) throw new Error("This Apple file contains components that cannot be converted safely.");
  if (extension === "pages") {
    const pages = api.PagesDocument.load(bytes);
    const body = pages.bodyOrUndefined;
    const simpleText = body && !body.attachments().length && !body.footnotes().length && !body.comments().length &&
      !pages.tables().length && !pages.images().length &&
      !pages.textStorages(api.STORAGE_KIND.HEADER).some(item => item.text.trim()) &&
      !pages.textStorages(api.STORAGE_KIND.TEXTBOX).some(item => item.text.trim()) &&
      pages.paragraphs().every(paragraph => !body.paragraph(paragraph.index).listStyleName || /^none$/i.test(body.paragraph(paragraph.index).listStyleName));
    if (simpleText) {
      const content = literalPagesHTML(pages, api, true);
      if (new Blob([content]).size > 2 * 1024 * 1024) throw new Error("Converted document exceeds 2 MB.");
      return { kind: "document", content };
    }
    const text = pages.toMarkdown();
    if (new Blob([text]).size > 2 * 1024 * 1024) throw new Error("Converted document exceeds 2 MB.");
    const html = await markdownToHTML(text);
    if (!html.trim() && (pages.images().length || pages.drawables().length || pages.tables().length)) throw new Error("This Pages document contains visual content but no convertible text. Export it from Pages instead; the original is unchanged.");
    const content = pagesTextPreserved(pages.paragraphs(), html) && pagesTextBoxesPreserved(pages, api, html) ? html : literalPagesHTML(pages, api);
    if (new Blob([content]).size > 2 * 1024 * 1024) throw new Error("Converted document exceeds 2 MB.");
    return { kind: "document", content };
  }
  if (extension === "key") {
    const deck = api.KeynoteDocument.load(bytes);
    const slides = deck.slides().map(slide => {
      const placeholders = new Set(["title", "body", "slideNumber"].map(role => slide.placeholder(role)?.id).filter(id => id !== undefined));
      const extra = slide.textStorages().filter(storage => !placeholders.has(storage.id))
        .map(storage => storage.text.replace(/\ufffc/g, "").replace(/[\u000e\u2029]/g, "\n"))
        .filter(text => text.trim());
      return { title: slide.title || "", body: [slide.body || "", ...extra].filter(Boolean).join("\n\n"), notes: slide.notes || "" };
    });
    return { kind: "presentation", content: JSON.stringify(validatePresentation({ version: 1, kind: "presentation", theme: "sage", slides })) };
  }
  const book = api.NumbersDocument.load(bytes);
  const sheets = [], names = new Set();
  let cells = 0;
  for (const sheet of book.sheets()) {
    const tables = book.tablesOnSheet(sheet.id);
    if (!tables.length) throw new Error(`Sheet "${sheet.name}" has no tables. Export from Numbers instead.`);
    for (const table of tables) {
      if (table.rowCount > 2000 || table.columnCount > 100 || (cells += table.rowCount * table.columnCount) > conversionLimit) throw new Error("Apple spreadsheet conversion supports at most 10,000 cells, 2,000 rows and 100 columns per table.");
      if (table.undecodedPreBncCells()) throw new Error("Some Numbers cells cannot be decoded; export from Numbers instead.");
      const grid = table.grid();
      for (const formula of table.formulas()) {
        const cached = grid[formula.row]?.[formula.column];
        if (!cached || cached.type === "empty") throw new Error(`Table "${table.name || sheet.name}" contains a formula without a cached value at row ${formula.row + 1}, column ${formula.column + 1}. Open and recalculate it in Numbers before converting; the original is unchanged.`);
      }
      const rows = grid.map(row => row.map(cell => {
        if (!cell || cell.type === "empty") return null;
        if (cell.type === "error") return "#ERROR!";
        if (cell.type === "date") return cell.value.toISOString();
        if (cell.type === "duration") return cell.seconds;
        return cell.value;
      }));
      const base = (tables.length === 1 ? sheet.name : `${sheet.name} - ${table.name}`).replace(/[\\/?*[\]:]/g, "_").trim() || "Table";
      let name = base.slice(0, 31), number = 2;
      while (names.has(name.toLowerCase())) {
        const suffix = ` (${number++})`;
        name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
      }
      names.add(name.toLowerCase());
      sheets.push({ name, rows });
    }
  }
  return { kind: "spreadsheet", content: JSON.stringify(validateWorkbook({ version: 1, kind: "spreadsheet", sheets })) };
}

export async function exportIwork(kind, value) {
  const api = await iworkLibrary();
  let result, extension, verify;
  if (kind === "document") {
    extension = "pages";
    const model = documentModel(value);
    if (model.some(node => node.type === "list")) {
      result = api.PagesDocument.fromMarkdown(await markdownFromHTML(value));
      const text = nodes => nodes.map(node => node.type === "list" ? node.items.map(text).join("\n") : node.runs.map(run => run.text).join("")).join("\n");
      const normalize = text => text.replace(/\s+/g, " ").trim();
      const expected = normalize(text(model));
      verify = saved => {
        if (normalize(api.PagesDocument.load(saved).body.text) !== expected) throw new Error("Pages export would alter document text. Export as DOCX or HTML instead.");
      };
    } else {
      result = api.PagesDocument.blank();
      const text = model.map(node => node.runs.map(run => run.text).join("")).join("\n");
      if (text) result.insertText(0, text);
      let offset = 0, paragraphIndex = 0;
      const paragraphTotal = result.paragraphs().length;
      for (const node of model) {
        const paragraphCount = node.runs.reduce((count, run) => count + (run.text.match(/\n/g)?.length || 0), 1);
        for (let i = 0; i < paragraphCount && paragraphIndex < paragraphTotal; i++, paragraphIndex++) {
          if (node.heading) result.setParagraphStyle(paragraphIndex, ["Heading", "Heading 2", "Heading 3"][node.heading - 1]);
        }
        for (const run of node.runs) {
          const end = offset + run.text.length;
          const formatting = {
            bold: Boolean(run.bold || node.heading), italic: Boolean(run.italics),
            underline: run.underline ? 1 : 0, strikethru: run.strike ? 1 : 0,
            ...(run.fontName ? { fontName: run.fontName } : {}), ...(run.fontSize ? { fontSize: run.fontSize } : {}),
          };
          if (end > offset) result.applyCharacterFormatting(offset, end, formatting);
          offset = end;
        }
        offset++;
      }
      verify = saved => {
        const body = api.PagesDocument.load(saved).body;
        if (body.text !== text) throw new Error("Pages export could not preserve the document text. Export as DOCX or HTML instead.");
        let position = 0;
        for (const node of model) {
          for (const run of node.runs) {
            const character = run.text.search(/[^\n]/);
            if (character >= 0) {
              const actual = body.characterFormattingAt(position + character);
              if (actual.bold !== Boolean(run.bold || node.heading) || actual.italic !== Boolean(run.italics) ||
                  Boolean(actual.underline) !== Boolean(run.underline) || Boolean(actual.strikethru) !== Boolean(run.strike) ||
                  (run.fontName && actual.fontName !== run.fontName) || (run.fontSize && actual.fontSize !== run.fontSize)) {
                throw new Error("Pages export could not preserve character formatting. Export as DOCX or HTML instead.");
              }
            }
            position += run.text.length;
          }
          position++;
        }
      };
    }
  } else if (kind === "presentation") {
    extension = "key";
    validatePresentation(value);
    result = api.KeynoteDocument.blank();
    for (let i = 0; i < value.slides.length; i++) {
      if (i) result.addSlide();
      const slide = result.slides()[i];
      slide.title = value.slides[i].title;
      slide.body = value.slides[i].body;
      slide.notes = value.slides[i].notes;
    }
    verify = saved => {
      const slides = api.KeynoteDocument.load(saved).slides();
      if (slides.length !== value.slides.length || slides.some((slide, i) => (slide.title || "") !== value.slides[i].title || (slide.body || "") !== value.slides[i].body || slide.notes !== value.slides[i].notes)) throw new Error("Keynote export could not preserve slide text or notes. Export as PPTX or Folio JSON instead.");
    };
  } else if (kind === "spreadsheet") {
    extension = "numbers";
    validateWorkbook(value);
    const cellCount = value.sheets.reduce((sum, sheet) => sum + sheet.rows.reduce((n, row) => n + row.length, 0), 0);
    if (cellCount > conversionLimit) throw new Error("Apple spreadsheet conversion supports at most 10,000 cells.");
    const formulas = await formulaLibrary();
    result = api.NumbersDocument.blank();
    result.renameSheet(0, value.sheets[0].name);
    for (const sheet of value.sheets.slice(1)) result.addSheet({ name: sheet.name });
    const expected = [];
    let tableCells = 0;
    for (let i = 0; i < value.sheets.length; i++) {
      const sheet = value.sheets[i], table = result.tablesOnSheet(result.sheets()[i].id)[0];
      const columns = Math.max(1, ...sheet.rows.map(row => row.length));
      const rows = Math.max(table.rowCount, sheet.rows.length), width = Math.max(table.columnCount, columns);
      if (rows > 2000 || width > 100 || (tableCells += rows * width) > conversionLimit) throw new Error("Apple spreadsheet conversion supports at most 10,000 table cells, 2,000 rows and 100 columns per table.");
      if (sheet.rows.length > table.rowCount) table.insertRows(table.rowCount, sheet.rows.length - table.rowCount);
      if (columns > table.columnCount) table.insertColumns(table.columnCount, columns - table.columnCount);
      const calculate = workbookCalculator(sheet, formulas);
      const cells = [];
      for (let r = 0; r < sheet.rows.length; r++) for (let c = 0; c < sheet.rows[r].length; c++) {
        const cell = sheet.rows[r][c];
        if (cell === null) continue;
        const computed = calculate(r, c);
        if (computed.error) throw new Error(`Cannot export ${sheet.name}: cell has a formula error (${computed.error}).`);
        if (computed.value !== null) table.setCell(r, c, computed.value);
        cells.push({ row: r, column: c, value: computed.value });
      }
      expected.push(cells);
    }
    verify = saved => {
      const book = api.NumbersDocument.load(saved);
      const sheets = book.sheets();
      if (sheets.length !== value.sheets.length) throw new Error("Numbers export could not preserve all worksheets.");
      for (let i = 0; i < sheets.length; i++) {
        const tables = book.tablesOnSheet(sheets[i].id);
        if (sheets[i].name !== value.sheets[i].name || tables.length !== 1) throw new Error("Numbers export could not preserve worksheet names or tables.");
        const grid = tables[0].grid();
        for (const cell of expected[i]) {
          const actual = grid[cell.row]?.[cell.column];
          const exported = !actual || actual.type === "empty" ? null : actual.value;
          if (exported !== cell.value) throw new Error(`Numbers export could not preserve a value in "${sheets[i].name}" at row ${cell.row + 1}, column ${cell.column + 1}.`);
        }
      }
    };
  } else throw new Error("Unsupported Apple export type.");
  const bytes = result.save();
  if (bytes.length > MAX_BYTES) throw new Error("Converted Apple file exceeds 5 MB.");
  verify(bytes);
  return new Blob([bytes], { type: IWORK_TYPES[extension] });
}
