import { MAX_BYTES } from "./client.js";
import { readArchive } from "./archive.js";
import { markdownFromHTML, markdownToHTML } from "./document-import.js";
import { formulaLibrary, validateWorkbook, workbookCalculator } from "./spreadsheet.js";
import { validatePresentation } from "./presentation.js";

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
    const text = document.toMarkdown();
    if (new Blob([text]).size > 2 * 1024 * 1024) throw new Error("Converted document exceeds 2 MB.");
    return { kind: "document", content: await markdownToHTML(text) };
  }
  if (extension === "key") {
    const deck = api.KeynoteDocument.load(bytes);
    const slides = deck.slides().map(slide => ({ title: slide.title || "", body: slide.body || "", notes: slide.notes || "" }));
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
      const rows = table.grid().map(row => row.map(cell => {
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
  let result, extension;
  if (kind === "document") {
    extension = "pages";
    result = api.PagesDocument.fromMarkdown(await markdownFromHTML(value));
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
  } else if (kind === "spreadsheet") {
    extension = "numbers";
    validateWorkbook(value);
    const cellCount = value.sheets.reduce((sum, sheet) => sum + sheet.rows.reduce((n, row) => n + row.length, 0), 0);
    if (cellCount > conversionLimit) throw new Error("Apple spreadsheet conversion supports at most 10,000 cells.");
    const formulas = await formulaLibrary();
    result = api.NumbersDocument.blank();
    result.renameSheet(0, value.sheets[0].name);
    for (const sheet of value.sheets.slice(1)) result.addSheet({ name: sheet.name });
    for (let i = 0; i < value.sheets.length; i++) {
      const sheet = value.sheets[i], table = result.tablesOnSheet(result.sheets()[i].id)[0];
      const columns = Math.max(1, ...sheet.rows.map(row => row.length));
      if (sheet.rows.length > table.rowCount) table.insertRows(table.rowCount, sheet.rows.length - table.rowCount);
      if (columns > table.columnCount) table.insertColumns(table.columnCount, columns - table.columnCount);
      const calculate = workbookCalculator(sheet, formulas);
      for (let r = 0; r < sheet.rows.length; r++) for (let c = 0; c < sheet.rows[r].length; c++) {
        const cell = sheet.rows[r][c];
        if (cell === null) continue;
        const computed = calculate(r, c);
        if (computed.error) throw new Error(`Cannot export ${sheet.name}: cell has a formula error (${computed.error}).`);
        table.setCell(r, c, computed.value);
      }
    }
  } else throw new Error("Unsupported Apple export type.");
  const bytes = result.save();
  if (bytes.length > MAX_BYTES) throw new Error("Converted Apple file exceeds 5 MB.");
  return new Blob([bytes], { type: IWORK_TYPES[extension] });
}
