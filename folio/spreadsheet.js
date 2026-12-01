import { browserLibrary, embeddedJSON } from "./libraries.js";
import { readArchive, parseXML } from "./archive.js";
import { pdfFromDefinition } from "./document-export.js";

export const SHEET_IMPORTS = ["xlsx", "xls", "xlsb", "xlsm", "xltx", "ods", "ots", "fods", "csv", "tsv", "dif", "sylk", "slk"];
export const SHEET_EXPORTS = { xlsx: "XLSX (Excel)", ods: "ODS (OpenDocument)", numbers: "Numbers (values only)", xls: "XLS (values only)", xlsb: "XLSB (values only)", fods: "FODS (flat OpenDocument)", csv: "CSV (current sheet)", tsv: "TSV (current sheet)", dif: "DIF (current sheet)", sylk: "SYLK (current sheet)", html: "HTML (all sheets)", pdf: "PDF (all sheets)", json: "Folio JSON (lossless)" };
export const SHEET_WARNING = "Imports retain sheet names, cell values, formulas, and row/column dimensions where supported. Imported cell styling, merged cells, charts, macros, links, validation, and advanced features are not retained. Font formatting added in Folio is retained in Folio JSON, but other export formats may not preserve it. Formula calculation supports common same-sheet functions only; unsupported formulas show errors. XLS/XLSB exports retain calculated values, not formulas. CSV/TSV/DIF/SYLK export only the selected sheet's values; legacy formats may lose Unicode. Keep your original file.";
export const SHEET_LIMITS = { sheets: 20, rows: 2000, columns: 100, cells: 50000 };
export const SHEET_DIMENSIONS = { column: { property: "columnWidths", min: 48, max: 480, default: 124, limit: SHEET_LIMITS.columns }, row: { property: "rowHeights", min: 24, max: 240, default: 34, limit: SHEET_LIMITS.rows } };
const scalar = value => value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
export const SPREADSHEET_FUNCTION_GROUPS = {
  Math: [["SUM", "SUM(A1:A10)"], ["AVERAGE", "AVERAGE(A1:A10)"], ["MIN", "MIN(A1:A10)"], ["MAX", "MAX(A1:A10)"], ["ROUND", "ROUND(A1,2)"], ["ROUNDUP", "ROUNDUP(A1,2)"], ["ROUNDDOWN", "ROUNDDOWN(A1,2)"], ["ABS", "ABS(A1)"], ["INT", "INT(A1)"], ["MOD", "MOD(A1,B1)"], ["POWER", "POWER(A1,2)"], ["SQRT", "SQRT(A1)"], ["CEILING", "CEILING(A1,1)"], ["FLOOR", "FLOOR(A1,1)"], ["VALUE", "VALUE(A1)"]],
  Count: [["COUNT", "COUNT(A1:A10)"], ["COUNTA", "COUNTA(A1:A10)"], ["ISNUMBER", "ISNUMBER(A1)"], ["ISTEXT", "ISTEXT(A1)"]],
  Logic: [["AND", "AND(A1,B1)"], ["OR", "OR(A1,B1)"], ["NOT", "NOT(A1)"]],
  Text: [["CONCATENATE", "CONCATENATE(A1,B1)"], ["LEN", "LEN(A1)"], ["LEFT", "LEFT(A1,1)"], ["RIGHT", "RIGHT(A1,1)"], ["MID", "MID(A1,1,1)"], ["TRIM", "TRIM(A1)"], ["LOWER", "LOWER(A1)"], ["UPPER", "UPPER(A1)"]],
};
const formulaFunctions = new Set(Object.values(SPREADSHEET_FUNCTION_GROUPS).flat().map(([name]) => name));

export function newWorkbook() {
  return { version: 1, kind: "spreadsheet", sheets: [{ name: "Sheet 1", rows: Array.from({ length: 20 }, () => Array(8).fill(null)) }] };
}

export function validateWorkbook(value) {
  if (!value || value.version !== 1 || value.kind !== "spreadsheet" || !Array.isArray(value.sheets) || !value.sheets.length || value.sheets.length > SHEET_LIMITS.sheets) throw new Error("Invalid workbook or more than 20 sheets.");
  let count = 0;
  const names = new Set();
  for (const sheet of value.sheets) {
    if (!sheet || typeof sheet.name !== "string" || !sheet.name.trim() || sheet.name.length > 31 || /[\\/?*[\]:]/.test(sheet.name) || names.has(sheet.name.toLowerCase())) throw new Error("Sheet names must be unique, 1–31 characters, without \\ / ? * [ ] :.");
    names.add(sheet.name.toLowerCase());
    if (!Array.isArray(sheet.rows) || sheet.rows.length > SHEET_LIMITS.rows) throw new Error("Each sheet is limited to 2,000 rows.");
    for (const dimension of Object.values(SHEET_DIMENSIONS)) {
      const sizes = sheet[dimension.property];
      if (sizes === undefined) continue;
      if (!sizes || typeof sizes !== "object" || Array.isArray(sizes)) throw new Error("Invalid worksheet dimensions.");
      for (const [index, size] of Object.entries(sizes)) {
        if (!/^(0|[1-9]\d*)$/.test(index) || Number(index) >= dimension.limit || !Number.isInteger(size) || size < dimension.min || size > dimension.max) throw new Error("Invalid worksheet dimensions.");
      }
    }
    for (const row of sheet.rows) {
      if (!Array.isArray(row) || row.length > SHEET_LIMITS.columns) throw new Error("Each sheet is limited to 100 columns.");
      count += row.length;
      if (count > SHEET_LIMITS.cells) throw new Error("Workbooks are limited to 50,000 cells.");
      for (const cell of row) {
        if (scalar(cell)) {
          if (typeof cell === "string" && cell.length > 32767) throw new Error("Cell text is limited to 32,767 characters.");
        } else if (!cell || typeof cell !== "object" || Array.isArray(cell) || Object.keys(cell).some(key => !["formula", "value", "style"].includes(key))) {
          throw new Error("Invalid cell value, formula, or style.");
        } else {
          const hasFormula = Object.hasOwn(cell, "formula");
          const hasValue = Object.hasOwn(cell, "value");
          if ((hasFormula && (typeof cell.formula !== "string" || !cell.formula || cell.formula.length > 4096)) || (hasValue && !scalar(cell.value))) throw new Error("Invalid cell value or formula.");
          if (cell.style !== undefined) {
            const style = cell.style;
            if (!style || typeof style !== "object" || Array.isArray(style) || !Object.keys(style).length || Object.keys(style).some(key => !["fontName", "fontSize", "bold", "italic", "underline"].includes(key))) throw new Error("Invalid cell font style.");
            if (style.fontName !== undefined && (typeof style.fontName !== "string" || style.fontName.length > 120 || !/^[\p{L}\p{N} ._+()&'-]+$/u.test(style.fontName))) throw new Error("Invalid cell typeface.");
            if (style.fontSize !== undefined && (!Number.isInteger(style.fontSize) || style.fontSize < 6 || style.fontSize > 144)) throw new Error("Invalid cell font size.");
            if (["bold", "italic", "underline"].some(key => style[key] !== undefined && typeof style[key] !== "boolean")) throw new Error("Invalid cell font style.");
          }
          if (!hasFormula && !hasValue && cell.style === undefined) throw new Error("Invalid cell value or formula.");
          if (typeof cell.value === "string" && cell.value.length > 32767) throw new Error("Cell text is limited to 32,767 characters.");
        }
      }
    }
  }
  if (new Blob([JSON.stringify(value)]).size > 5 * 1024 * 1024) throw new Error("Workbook content exceeds 5 MB.");
  return value;
}

export function sheetLibrary() {
  return browserLibrary("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js", "XLSX", "spreadsheet format support");
}

export function formulaLibrary() {
  return browserLibrary("https://cdn.jsdelivr.net/npm/hot-formula-parser@4.0.0/dist/formula-parser.min.js", "formulaParser", "spreadsheet formula support");
}

export function columnName(index) {
  let label = "";
  for (index++; index > 0; index = Math.floor((index - 1) / 26)) label = String.fromCharCode(65 + (index - 1) % 26) + label;
  return label;
}

export function expandFormula(formula, rowOffset, columnOffset) {
  if (!rowOffset && !columnOffset) return formula;
  let result = "", quoted = false;
  for (let i = 0; i < formula.length;) {
    if (formula[i] === '"') { quoted = !quoted; result += formula[i++]; continue; }
    if (!quoted && /[$A-Za-z0-9]/.test(formula[i])) {
      const match = formula.slice(i).match(/^(([$]?)([A-Za-z]{1,3})([$]?)([0-9]+))/);
      if (match) {
        const reference = match[1], columnDollar = match[2] === "$", column = match[3], rowDollar = match[4] === "$", row = Number(match[5]);
        const shiftedRow = rowDollar ? row : row + rowOffset;
        const fromColumn = (() => { let value = 0; for (const character of column.toUpperCase()) value = value * 26 + character.charCodeAt(0) - 64; return value - 1; })();
        const shiftedColumn = columnDollar ? fromColumn : fromColumn + columnOffset;
        if (shiftedRow < 1 || shiftedColumn < 0) result += "#REF!";
        else result += `${columnDollar ? "$" : ""}${columnName(shiftedColumn)}${rowDollar ? "$" : ""}${shiftedRow}`;
        i += reference.length;
        continue;
      }
    }
    result += formula[i++];
  }
  return result;
}

export function cellInput(value) {
  if (value && typeof value === "object") return typeof value.formula === "string" ? `=${value.formula}` : value.value === null || value.value === undefined ? "" : String(value.value);
  return value === null || value === undefined ? "" : String(value);
}

export function inputCell(text) {
  if (!text) return null;
  if (text.startsWith("'")) return text.slice(1);
  if (text.startsWith("=")) {
    if (!text.slice(1).trim()) throw new Error("Enter a formula after =, or prefix with ' for literal text.");
    return { formula: text.slice(1) };
  }
  if (/^(true|false)$/i.test(text)) return text.toLowerCase() === "true";
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text) && Number.isFinite(Number(text))) return Number(text);
  return text;
}

export function workbookCalculator(sheet, api) {
  const cache = new Map(), active = new Set();
  let calls = 0;
  function value(row, column) {
    if (row < 0 || column < 0 || row >= SHEET_LIMITS.rows || column >= SHEET_LIMITS.columns) return { error: "#REF!" };
    const key = `${row}:${column}`;
    if (cache.has(key)) return cache.get(key);
    if (active.has(key) || active.size > 100) return { error: "#CYCLE!" };
    if (++calls > 100000) return { error: "#LIMIT!" };
    const cell = sheet.rows[row]?.[column] ?? null;
    if (!cell || typeof cell !== "object") return { value: cell };
    if (typeof cell.formula !== "string") return { value: cell.value ?? null };
    const expression = cell.formula.replace(/"(?:[^"]|"")*"/g, '""');
    let depth = 0;
    for (const character of expression) {
      if (character === "(" && ++depth > 64) return { error: "#LIMIT!" };
      if (character === ")") depth--;
    }
    if (/[!\[\]{}]/.test(expression) || [...expression.matchAll(/([A-Z_][A-Z_0-9.]*)\s*\(/gi)].some(match => !formulaFunctions.has(match[1].toUpperCase()))) return { error: "#UNSUPPORTED!" };
    active.add(key);
    let dependencyError;
    const parser = new api.Parser();
    const reference = (row, column, blank = 0) => {
      const result = value(row, column);
      if (result.error) dependencyError = result.error;
      return result.value ?? blank;
    };
    parser.on("callCellValue", (coordinate, done) => done(reference(coordinate.row.index, coordinate.column.index)));
    parser.on("callRangeValue", (start, end, done) => {
      const rows = end.row.index - start.row.index + 1, columns = end.column.index - start.column.index + 1;
      if (rows < 0 || columns < 0 || rows * columns > SHEET_LIMITS.cells) { dependencyError = "#LIMIT!"; done([]); return; }
      const range = [];
      for (let row = start.row.index; row <= end.row.index; row++) {
        const values = [];
        for (let column = start.column.index; column <= end.column.index; column++) values.push(reference(row, column, null));
        range.push(values);
      }
      done(range);
    });
    const parsed = parser.parse(cell.formula);
    active.delete(key);
    const result = dependencyError || parsed.error ? { error: dependencyError || parsed.error } : typeof parsed.result === "string" && parsed.result.length > 32767 ? { error: "#LIMIT!" } : scalar(parsed.result) ? { value: parsed.result } : { error: "#UNSUPPORTED!" };
    cache.set(key, result);
    return result;
  }
  return value;
}

export async function importWorkbook(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("Spreadsheet uploads must be smaller than 5 MB.");
  const extension = file.name.split(".").pop().toLowerCase();
  if (["xlsx", "xlsb", "xlsm", "xltx", "ods", "ots"].includes(extension)) await readArchive(file, () => false);
  if (extension === "fods") parseXML(await file.text(), "FODS");
  const api = await sheetLibrary();
  const source = api.read(await file.arrayBuffer(), { type: "array", raw: ["csv", "tsv"].includes(extension), cellDates: false, cellFormula: true, sheetStubs: true, cellHTML: false, cellStyles: false, bookVBA: false, WTF: true, ...(extension === "tsv" ? { FS: "\t" } : {}) });
  if (!source.SheetNames.length || source.SheetNames.length > SHEET_LIMITS.sheets) throw new Error("Import requires between 1 and 20 worksheets.");
  const workbook = { version: 1, kind: "spreadsheet", sheets: [] };
  for (const name of source.SheetNames) {
    const sheet = source.Sheets[name];
    const range = sheet["!ref"] ? api.utils.decode_range(sheet["!ref"]) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
    if (range.e.r >= SHEET_LIMITS.rows || range.e.c >= SHEET_LIMITS.columns) throw new Error("This workbook exceeds 2,000 rows or 100 columns per sheet. Split it before importing.");
    const rows = [];
    for (let row = 0; row <= range.e.r; row++) {
      const cells = [];
      for (let column = 0; column <= range.e.c; column++) {
        const cell = sheet[api.utils.encode_cell({ r: row, c: column })];
        if (cell?.F) throw new Error(`Sheet "${name}" contains an array formula at ${api.utils.encode_cell({ r: row, c: column })}, which Folio cannot import without losing formula information.`);
        if (cell?.f) cells.push({ formula: cell.f, ...(cell.t !== "e" && scalar(cell.v) ? { value: cell.v } : {}) });
        else if (cell?.t === "e") cells.push(cell.w || `#ERROR(${cell.v})`);
        else cells.push(cell?.v ?? null);
      }
      rows.push(cells);
    }
    const columnWidths = Object.fromEntries((sheet["!cols"] || []).flatMap((column, index) => Number.isFinite(column?.wpx) ? [[index, Math.max(SHEET_DIMENSIONS.column.min, Math.min(SHEET_DIMENSIONS.column.max, Math.round(column.wpx)))]] : []));
    const rowHeights = Object.fromEntries((sheet["!rows"] || []).flatMap((row, index) => Number.isFinite(row?.hpx) ? [[index, Math.max(SHEET_DIMENSIONS.row.min, Math.min(SHEET_DIMENSIONS.row.max, Math.round(row.hpx)))]] : []));
    workbook.sheets.push({ name, rows, ...(Object.keys(columnWidths).length ? { columnWidths } : {}), ...(Object.keys(rowHeights).length ? { rowHeights } : {}) });
  }
  return validateWorkbook(workbook);
}

export async function exportWorkbook(workbook, format, activeSheet = 0, title = "Workbook") {
  validateWorkbook(workbook);
  if (!Object.hasOwn(SHEET_EXPORTS, format)) throw new Error("Unsupported spreadsheet export format.");
  if (format === "numbers") return (await import("./iwork.js")).exportIwork("spreadsheet", workbook);
  if (format === "json") return new Blob([JSON.stringify(workbook, null, 2)], { type: "application/json" });
  const [api, formulaAPI] = await Promise.all([sheetLibrary(), formulaLibrary()]);
  const book = api.utils.book_new();
  const display = [];
  for (const sheet of workbook.sheets) {
    const calculate = workbookCalculator(sheet, formulaAPI);
    const output = {};
    const rows = sheet.rows.map((row, r) => row.map((cell, c) => {
      const calculated = calculate(r, c);
      const value = calculated.error || calculated.value;
      const address = api.utils.encode_cell({ r, c });
      if (cell !== null) output[address] = {
        t: calculated.error ? "e" : typeof value === "number" ? "n" : typeof value === "boolean" ? "b" : "s",
        v: calculated.error ? ({ "#DIV/0!": 7, "#REF!": 23, "#NAME?": 29, "#NUM!": 36, "#N/A": 42, "#NULL!": 0 }[calculated.error] ?? 15) : value ?? "",
        ...(cell && typeof cell === "object" && typeof cell.formula === "string" ? { f: cell.formula } : {}),
      };
      return value ?? "";
    }));
    output["!ref"] = `A1:${columnName(Math.max(0, ...sheet.rows.map(row => row.length - 1)))}${Math.max(1, sheet.rows.length)}`;
    if (sheet.columnWidths) output["!cols"] = Array.from({ length: Math.max(1, ...sheet.rows.map(row => row.length)) }, (_, index) => Number.isInteger(sheet.columnWidths[index]) ? { wpx: sheet.columnWidths[index] } : undefined);
    if (sheet.rowHeights) output["!rows"] = Array.from({ length: Math.max(1, sheet.rows.length) }, (_, index) => Number.isInteger(sheet.rowHeights[index]) ? { hpx: sheet.rowHeights[index] } : undefined);
    api.utils.book_append_sheet(book, output, sheet.name);
    display.push(rows);
  }
  if (["csv", "tsv", "dif", "sylk"].includes(format)) {
    if (!workbook.sheets[activeSheet]) throw new Error("Select a worksheet before exporting.");
    const safe = display[activeSheet].map(row => row.map(value => typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value));
    const sheet = api.utils.aoa_to_sheet(safe);
    if (format === "csv" || format === "tsv") return new Blob(["\ufeff", api.utils.sheet_to_csv(sheet, { FS: format === "tsv" ? "\t" : ",", blankrows: false })], { type: format === "csv" ? "text/csv;charset=utf-8" : "text/tab-separated-values;charset=utf-8" });
    const single = api.utils.book_new();
    api.utils.book_append_sheet(single, sheet, workbook.sheets[activeSheet].name);
    return new Blob([api.write(single, { type: "array", bookType: format })], { type: "text/plain" });
  }
  if (format === "pdf") {
    if (workbook.sheets.some(sheet => Math.max(0, ...sheet.rows.map(row => row.length)) > 12)) throw new Error("PDF export supports up to 12 columns per sheet. Use XLSX or split wide sheets.");
    return pdfFromDefinition({ info: { title }, pageOrientation: "landscape", content: workbook.sheets.flatMap((sheet, i) => [
      { text: sheet.name, fontSize: 18, bold: true, ...(i ? { pageBreak: "before" } : {}) },
      { table: { body: display[i].length ? display[i].map(row => Array.from({ length: Math.max(1, ...display[i].map(row => row.length)) }, (_, c) => ({ text: String(row[c] ?? ""), fontSize: 8 }))) : [["Empty sheet"]] }, layout: "lightHorizontalLines" },
    ]) });
  }
  if (format === "html") {
    const root = document.createElement("main");
    for (let i = 0; i < workbook.sheets.length; i++) {
      const heading = document.createElement("h1"); heading.textContent = workbook.sheets[i].name;
      const table = document.createElement("table");
      for (const values of display[i]) {
        const row = table.insertRow();
        for (const value of values) row.insertCell().textContent = String(value);
      }
      root.append(heading, table);
    }
    return new Blob([`<!doctype html><meta charset="utf-8"><meta name="folio-kind" content="spreadsheet"><style>body{font-family:system-ui;margin:2rem}table{border-collapse:collapse}td{border:1px solid #ccc;padding:6px;white-space:pre-wrap}</style>${root.outerHTML}${embeddedJSON(workbook)}`], { type: "text/html" });
  }
  const types = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel", xlsb: "application/vnd.ms-excel.sheet.binary.macroEnabled.12", ods: "application/vnd.oasis.opendocument.spreadsheet", fods: "application/vnd.oasis.opendocument.spreadsheet-flat-xml" };
  return new Blob([api.write(book, { type: "array", bookType: format === "xls" ? "biff8" : format, compression: true })], { type: types[format] });
}
