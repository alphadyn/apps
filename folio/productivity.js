import { validateWorkbook, SHEET_EXPORTS } from "./spreadsheet.js?v=9";
import { validatePresentation, SLIDE_EXPORTS } from "./presentation.js";

export function parseProductivity(content, kind) {
  if (new Blob([content]).size > 5 * 1024 * 1024) throw new Error("Productivity documents are limited to 5 MB.");
  let value;
  try { value = JSON.parse(content); }
  catch { throw new Error("This is not valid Folio JSON. Use a workbook or presentation exported by Folio."); }
  if (kind && value?.kind !== kind) throw new Error(`This file is not a ${kind}.`);
  if (value?.kind === "spreadsheet") return validateWorkbook(value);
  if (value?.kind === "presentation") return validatePresentation(value);
  throw new Error("JSON imports require a Folio spreadsheet or presentation with version 1.");
}

export function importProductivityHTML(content) {
  const parsed = new DOMParser().parseFromString(content, "text/html");
  const kind = parsed.querySelector('meta[name="folio-kind"]')?.getAttribute("content");
  if (!kind) return null;
  if (!["spreadsheet", "presentation"].includes(kind)) throw new Error("Unsupported Folio HTML document type.");
  const data = parsed.querySelector('script[type="application/json"][data-folio]');
  if (!data) throw new Error("This Folio HTML export has no editable backup data. Use its original workbook or presentation.");
  return parseProductivity(data.textContent, kind);
}
export function productivityFilename(title, format, kind) {
  const formats = kind === "spreadsheet" ? SHEET_EXPORTS : SLIDE_EXPORTS;
  if (!Object.hasOwn(formats, format)) throw new Error("Unsupported export format.");
  const base = title.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/(?:\.folio)?\.json$/i, "").replace(/(?:\.slides)?\.(?:xlsx?|xls[mb]|xltx|ods|ots|fods|csv|tsv|dif|sylk|slk|pptx|ppsx|potx|odp|otp|fodp|numbers|key|md|pdf|html?|txt)$/i, "").trim() || (kind === "spreadsheet" ? "Workbook" : "Presentation");
  return `${base}${format === "json" ? ".folio.json" : kind === "presentation" && format === "md" ? ".slides.md" : `.${format}`}`;
}
