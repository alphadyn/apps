let library;

export async function zipLibrary() {
  if (!library) library = import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js").catch(error => {
    library = null;
    throw new Error(`Could not load document ZIP support. Check your connection and try again. ${error.message}`);
  });
  return library;
}

export function parseXML(source, label = "Document") {
  if (new Blob([source]).size > 8 * 1024 * 1024) throw new Error(`${label}: XML exceeds 8 MB.`);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error(`${label}: XML entities and document types are not supported.`);
  const parsed = new DOMParser().parseFromString(source, "application/xml");
  if (parsed.querySelector("parsererror")) throw new Error(`${label}: invalid XML.`);
  if (parsed.getElementsByTagName("*").length > 100000) throw new Error(`${label}: XML is too complex.`);
  return parsed;
}

export async function readArchive(file, wanted = () => true) {
  if (file.size > 5 * 1024 * 1024) throw new Error("Uploads must be smaller than 5 MB.");
  const { unzipSync } = await zipLibrary();
  let count = 0, expanded = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
    expanded += entry.originalSize;
    if (++count > 2048 || expanded > 40 * 1024 * 1024 || entry.originalSize > 8 * 1024 * 1024) throw new Error("Archive exceeds the safe expansion limit (40 MB total, 8 MB per part).");
    if (/(?:^|\/)\.\.(?:\/|$)|^\/|\\/.test(entry.name)) throw new Error("Archive contains an invalid part name.");
    return wanted(entry.name);
  } });
  for (const [name, data] of Object.entries(files)) {
    if (data.length > 8 * 1024 * 1024) throw new Error("An expanded archive part exceeds 8 MB.");
    if (/\.(?:xml|rels)$/.test(name)) parseXML(new TextDecoder().decode(data), name);
  }
  return files;
}

export function escapeXML(value) {
  const text = String(value);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(text)) throw new Error("This content contains control characters that XML office formats cannot represent.");
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
