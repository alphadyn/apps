import { MAX_BYTES } from "./client.js";

export function pdfBlob(content) {
  const prefix = "data:application/pdf;base64,";
  if (!content.startsWith(prefix) || !/^[A-Za-z0-9+/]*={0,2}$/.test(content.slice(prefix.length))) {
    throw new Error("This PDF has an invalid stored format.");
  }
  let binary;
  try {
    binary = atob(content.slice(prefix.length));
  } catch {
    throw new Error("This PDF could not be decoded.");
  }
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n ]/.test(binary.slice(0, 10))) {
    throw new Error("This file does not have a supported PDF signature.");
  }
  if (binary.length > MAX_BYTES) throw new Error("PDF files must be smaller than 5 MB.");
  return new Blob([Uint8Array.from(binary, character => character.charCodeAt(0))], { type: "application/pdf" });
}

export async function readPDF(file) {
  if (file.size > MAX_BYTES) throw new Error("PDF files must be smaller than 5 MB.");
  const content = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(new Blob([file], { type: "application/pdf" }));
  });
  pdfBlob(content);
  return content;
}

export class PDFPreview {
  url = null;
  generation = 0;
  task = null;
  document = null;
  rendering = false;
  page = 1;

  constructor(canvas, link, controls, load = loadPDF) {
    this.canvas = canvas;
    this.link = link;
    this.controls = controls;
    this.load = load;
    controls.previous.addEventListener("click", () => this.turn(-1));
    controls.next.addEventListener("click", () => this.turn(1));
  }

  show(content) {
    const blob = pdfBlob(content);
    this.clear();
    this.url = URL.createObjectURL(blob);
    this.link.href = this.url;
    const generation = this.generation;
    this.controls.status.textContent = "Loading PDF preview...";
    this.ready = this.open(blob, generation).catch(error => {
      if (generation !== this.generation) return;
      if (this.passwordRequired) return;
      this.controls.status.textContent = `PDF preview unavailable: ${error.message}. Use Export to download the original.`;
      this.controls.previous.disabled = this.controls.next.disabled = true;
      console.error("PDF preview failed:", error);
    });
  }

  async open(blob, generation) {
    const data = new Uint8Array(await blob.arrayBuffer());
    const api = await this.load();
    if (generation !== this.generation) return;
    const task = api.getDocument({
      data, isEvalSupported: false, useSystemFonts: true,
      cMapUrl: `${PDFJS_BASE}/cmaps/`, cMapPacked: true,
      standardFontDataUrl: `${PDFJS_BASE}/standard_fonts/`,
      wasmUrl: `${PDFJS_BASE}/wasm/`,
      useWorkerFetch: false,
    });
    this.task = task;
    task.onPassword = () => {
      if (generation !== this.generation) return;
      this.passwordRequired = true;
      this.controls.status.textContent = "This PDF requires a password. Export it and open it in a trusted PDF reader.";
      this.dispose();
    };
    const document = await task.promise;
    if (generation !== this.generation) return;
    this.document = document;
    await this.render(generation);
  }

  async turn(direction) {
    if (!this.document || this.rendering) return;
    const next = this.page + direction;
    if (next < 1 || next > this.document.numPages) return;
    this.page = next;
    const generation = this.generation;
    try { await this.render(generation); }
    catch (error) {
      if (generation !== this.generation) return;
      this.canvas.width = this.canvas.height = 0;
      this.controls.label.textContent = `Page ${this.page} of ${this.document.numPages}`;
      this.controls.status.textContent = `Could not render this page: ${error.message}. Export the PDF to view it in another reader.`;
      console.error("PDF page rendering failed:", error);
    }
  }

  async render(generation) {
    this.rendering = true;
    this.controls.previous.disabled = this.controls.next.disabled = true;
    try {
      const page = await this.document.getPage(this.page);
      try {
        if (generation !== this.generation) return;
        const size = page.getViewport({ scale: 1 });
        if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) throw new Error("This PDF page has invalid dimensions");
        const scale = Math.min(1.75, Math.sqrt(4000000 / (size.width * size.height)), 8192 / size.width, 8192 / size.height);
        const viewport = page.getViewport({ scale });
        const buffer = document.createElement("canvas");
        buffer.width = Math.max(1, Math.floor(viewport.width));
        buffer.height = Math.max(1, Math.floor(viewport.height));
        const context = buffer.getContext("2d");
        if (!context) throw new Error("Your browser cannot create a PDF canvas");
        await page.render({ canvasContext: context, canvas: buffer, viewport }).promise;
        if (generation !== this.generation) return;
        this.canvas.width = buffer.width;
        this.canvas.height = buffer.height;
        this.canvas.getContext("2d").drawImage(buffer, 0, 0);
        this.controls.label.textContent = `Page ${this.page} of ${this.document.numPages}`;
        this.controls.status.textContent = "Read-only preview. PDF content is unchanged.";
      } finally {
        page.cleanup();
      }
    } finally {
      if (generation === this.generation) {
        this.rendering = false;
        this.controls.previous.disabled = this.page <= 1;
        this.controls.next.disabled = !this.document || this.page >= this.document.numPages;
      }
    }
  }

  dispose() {
    if (this.task) this.task.destroy().catch(error => console.error("Could not release PDF preview:", error));
    this.task = null;
    this.document = null;
  }

  clear() {
    this.generation++;
    this.dispose();
    this.page = 1;
    this.passwordRequired = false;
    this.rendering = false;
    this.canvas.width = this.canvas.height = 0;
    this.link.removeAttribute("href");
    this.controls.previous.disabled = this.controls.next.disabled = true;
    this.controls.label.textContent = "";
    this.controls.status.textContent = "";
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
}

const PDFJS_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438";
let library;
export async function loadPDF() {
  if (!library) library = import(`${PDFJS_BASE}/build/pdf.mjs`).catch(error => { library = null; throw error; });
  const api = await library;
  api.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/build/pdf.worker.mjs`;
  return api;
}
