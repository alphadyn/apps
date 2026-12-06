import { MAX_BYTES } from "./client.js";

export async function readFile(file) {
  if (file.size > MAX_BYTES) throw new Error(`${file.name}: uploads must be smaller than 5 MB.`);
  const type = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(file.type)
    ? file.type.toLowerCase() : "application/octet-stream";
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onabort = () => reject(new Error(`Reading ${file.name} was cancelled.`));
    reader.readAsDataURL(new Blob([file], { type }));
  });
}

export function fileBlob(content) {
  const match = /^data:([a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(content);
  if (!match) throw new Error("This file has an invalid stored format.");
  let bytes;
  try {
    bytes = atob(match[2]);
  } catch {
    throw new Error("This file could not be decoded.");
  }
  if (bytes.length > MAX_BYTES) throw new Error("Files must be smaller than 5 MB.");
  return new Blob([Uint8Array.from(bytes, character => character.charCodeAt(0))], { type: match[1] });
}
