import {
  Client,
  sanitizeHTML,
  svgURL,
  imageURL
} from "../client.js";
import {
  config
} from "../supabase-config.js";
import { PDFPreview, pdfBlob, readPDF } from "../pdf.js";
import { ODT_MIME, exportODT, importODT, odtToHTML } from "../odt.js";

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

// Run in a local browser, never against a real backend.
export async function runWorkspaceTests() {
  const clean = sanitizeHTML('<h2 onclick="alert(1)">Hello</h2><script>bad()</script><img src=x onerror=bad()><p style="color:red">World <b>bold</b></p><svg><script>bad()</script></svg>');
  assert(clean === "<h2>Hello</h2><p>World <b>bold</b></p>", "Rich text sanitization failed");
  assert(sanitizeHTML(clean) === clean, "Sanitization must be stable");
  assert(svgURL('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>').startsWith("data:image/svg+xml;"), "SVG must use an isolated image URL");
  for (const invalid of ["<svg>", "<p>Not an SVG</p>", '<svg xmlns="https://invalid.example"/>']) {
    let failed = false;
    try {
      svgURL(invalid);
    } catch {
      failed = true;
    }
    assert(failed, "Invalid SVG accepted");
  }
  let rejectedURL = false;
  try {
    imageURL({
      kind: "image",
      content: "https://untrusted.example/pixel"
    });
  } catch {
    rejectedURL = true;
  }
  assert(rejectedURL, "External image URLs must be rejected");

  const odtHTML = '<h1>Launch &amp; learn</h1><p>Café <b>bold <i>and italic</i></b> <u>underlined</u> <s>removed</s><br>Next&nbsp;&nbsp;line</p><ol><li>First<ul><li>Nested</li></ul></li><li><p>Second</p></li></ol><div><p>Grouped paragraph</p></div>';
  const odt = await exportODT(odtHTML);
  assert(odt.type === ODT_MIME, "ODT MIME type is incorrect");
  const odtRoundTrip = await importODT(new File([odt], "roundtrip.odt"));
  const converted = document.createElement("div");
  converted.innerHTML = odtRoundTrip;
  assert(converted.querySelector("h1")?.textContent === "Launch & learn", "ODT heading or escaping lost");
  assert(converted.querySelector("b i")?.textContent === "and italic", "ODT nested emphasis lost");
  assert(converted.querySelector("u")?.textContent === "underlined" && converted.querySelector("s")?.textContent === "removed", "ODT underline/strikethrough lost");
  assert(converted.querySelector("ol > li > ul > li")?.textContent === "Nested", "ODT nested list lost");
  assert(converted.textContent.includes("Café") && converted.textContent.includes("Next\u00a0\u00a0line"), "ODT Unicode or spaces lost");
  assert(!converted.querySelector("p p"), "ODT export created nested paragraphs");
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js");
  const zipBytes = new Uint8Array(await odt.arrayBuffer());
  const packageFiles = unzipSync(zipBytes);
  const header = new DataView(zipBytes.buffer);
  assert(header.getUint16(8, true) === 0 && strFromU8(zipBytes.slice(30, 38)) === "mimetype", "ODT mimetype must be first and uncompressed");
  const exportedXML = new DOMParser().parseFromString(strFromU8(packageFiles["content.xml"]), "application/xml");
  assert(!exportedXML.querySelector("parsererror"), "Exported ODT XML is malformed");
  const malicious = strFromU8(packageFiles["content.xml"]).replace("<office:body>", "<!DOCTYPE x [<!ENTITY x 'unsafe'>]><office:body>");
  let entitiesRejected = false;
  try { odtToHTML(malicious); } catch { entitiesRejected = true; }
  assert(entitiesRejected, "ODT entities must be rejected");
  const spaceOverflow = strFromU8(packageFiles["content.xml"]).replace(/text:c="\d+"/, 'text:c="10001"');
  let spacesRejected = false;
  try { odtToHTML(spaceOverflow); } catch { spacesRejected = true; }
  assert(spacesRejected, "ODT expanded space counts must be bounded");
  const expandedText = strFromU8(packageFiles["content.xml"]).replace(/<office:text>[\s\S]*?<\/office:text>/, `<office:text><text:p>${'<text:s text:c="10000"/>'.repeat(210)}</text:p></office:text>`);
  let expansionRejected = false;
  try { odtToHTML(expandedText); } catch { expansionRejected = true; }
  assert(expansionRejected, "ODT total text expansion must be bounded");
  for (const invalid of [
    new File(["not a zip"], "broken.odt"),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], "oversized.odt"),
    new File([zipSync({ ...packageFiles, mimetype: strToU8("application/vnd.oasis.opendocument.spreadsheet") })], "spreadsheet.odt"),
    new File([zipSync({ ...packageFiles, "content.xml": strToU8("<not-valid-xml") })], "broken-xml.odt"),
    new File([zipSync({ ...packageFiles, "META-INF/manifest.xml": strToU8('<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:encryption-data/></manifest:manifest>') })], "encrypted.odt"),
    new File([zipSync({ ...packageFiles, "content.xml": strToU8("x".repeat(2 * 1024 * 1024 + 1)) })], "large-xml.odt"),
  ]) {
    let failed = false;
    try { await importODT(invalid); } catch { failed = true; }
    assert(failed, "Invalid, encrypted, or excessive ODT input was accepted");
  }

  const pdfFile = new File(["%PDF-1.7\n%binary\n", new Uint8Array([0, 128, 255]), "\n%%EOF\n"], "proof.PDF", { type: "application/octet-stream" });
  const pdfContent = await readPDF(pdfFile);
  const restored = pdfBlob(pdfContent);
  assert(restored.type === "application/pdf", "PDF downloads must have the correct MIME type");
  assert([...new Uint8Array(await restored.arrayBuffer())].join() === [...new Uint8Array(await pdfFile.arrayBuffer())].join(), "PDF bytes changed during import/export");
  for (const invalid of ["https://untrusted.example/file.pdf", "data:application/pdf;base64,%%", `data:application/pdf;base64,${btoa("<html>not a PDF</html>")}`]) {
    let rejected = false;
    try { pdfBlob(invalid); } catch { rejected = true; }
    assert(rejected, "Invalid PDF content was accepted");
  }
  let oversized = false;
  try { await readPDF(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.pdf")); }
  catch { oversized = true; }
  assert(oversized, "Oversized PDF was accepted");
  const canvas = document.createElement("canvas");
  const link = document.createElement("a");
  const controls = { status: document.createElement("p"), previous: document.createElement("button"), next: document.createElement("button"), label: document.createElement("span") };
  const preview = new PDFPreview(canvas, link, controls, async () => ({
    getDocument: () => ({
      destroy: async () => {},
      promise: Promise.resolve({
        numPages: 2,
        getPage: async () => ({
          getViewport: ({ scale }) => ({ width: 100 * scale, height: 150 * scale }),
          render: () => ({ promise: Promise.resolve() }),
          cleanup: () => {},
        }),
      }),
    }),
  }));
  preview.show(pdfContent);
  await preview.ready;
  const oldURL = preview.url;
  assert(canvas.width > 0 && link.href === oldURL && oldURL.startsWith("blob:"), "PDF preview must render locally with a Blob link to the original");
  await preview.turn(1);
  assert(controls.label.textContent === "Page 2 of 2" && controls.next.disabled, "PDF page navigation is incorrect");
  preview.show(pdfContent);
  await preview.ready;
  let revoked = false;
  try { await fetch(oldURL); } catch { revoked = true; }
  assert(revoked, "Opening another PDF must release the old Blob URL");
  preview.clear();
  assert(preview.url === null && canvas.width === 0 && !link.hasAttribute("href"), "Closing PDF preview must release references");

  const originalFetch = window.fetch;
  const originalConfig = {
    ...config
  };
  const requests = [];
  let revision = 1;
  let refreshing = 0;
  const client = new Client();
  client.configured = true;
  client.session = {
    access_token: "test-access",
    refresh_token: "test-refresh",
    user: {
      id: "member-a"
    }
  };
  const savedSession = sessionStorage.getItem("folio.session.v1");
  config.url = "https://folio.test";
  config.key = "public-test";
  window.fetch = async (url, options) => {
    requests.push({
      url,
      options
    });
    const parsed = new URL(url);
    if (parsed.pathname === "/auth/v1/token") {
      refreshing++;
      return Response.json({
        access_token: "refreshed",
        refresh_token: "new-refresh",
        user: {
          id: "member-a"
        }
      });
    }
    if (parsed.pathname.endsWith("/folio_entries") && options.method === "PATCH") {
      const expected = Number(parsed.searchParams.get("revision").replace("eq.", ""));
      return Response.json(expected === revision ? [{
        id: "entry",
        revision: ++revision,
        ...JSON.parse(options.body)
      }] : []);
    }
    if (parsed.pathname.endsWith("/folio_entries") && options.method === "DELETE") return Response.json([]);
    if (parsed.pathname === "/auth/v1/logout") return new Response(null, {
      status: 204
    });
    if (parsed.pathname === "/expired") return options.headers.Authorization === "Bearer refreshed" ? Response.json({
      ok: true
    }) : Response.json({
      message: "Expired"
    }, {
      status: 401
    });
    if (parsed.pathname === "/failure") return Response.json({
      message: "Database unavailable"
    }, {
      status: 503
    });
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const saved = await client.save({
      id: "entry",
      revision: 1
    }, {
      title: "First edit"
    });
    assert(saved.revision === 2, "Save must return the server revision");
    let conflict = false;
    try {
      await client.save({
        id: "entry",
        revision: 1
      }, {
        title: "Stale edit"
      });
    } catch (error) {
      conflict = error.message === "CONFLICT";
    }
    assert(conflict && revision === 2, "A stale save overwrote shared work");
    let deleteConflict = false;
    try {
      await client.remove({
        id: "entry",
        revision: 1
      });
    } catch (error) {
      deleteConflict = error.message === "CONFLICT";
    }
    assert(deleteConflict, "A stale delete must be rejected");
    let failure = false;
    try {
      await client.request("/failure");
    } catch (error) {
      failure = error.message === "Database unavailable";
    }
    assert(failure, "Server errors must not become success-shaped defaults");
    assert((await client.request("/expired")).ok && refreshing === 1, "Expired session was not refreshed and retried");
    assert(requests[0].options.headers.Authorization === "Bearer test-access", "Requests must use the user's token");
    await client.logout();
    assert(client.session === null && sessionStorage.getItem("folio.session.v1") === null, "Logout must clear the local session");
  } finally {
    window.fetch = originalFetch;
    Object.assign(config, originalConfig);
    if (savedSession === null) sessionStorage.removeItem("folio.session.v1");
    else sessionStorage.setItem("folio.session.v1", savedSession);
  }
  return "Folio ODT round trips and validation, sanitization, image/PDF validation, PDF byte preservation and preview cleanup, revision conflicts, error handling, token refresh, and logout checks passed";
}
