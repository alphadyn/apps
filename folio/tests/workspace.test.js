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
import { DOCX_MIME, documentFilename, documentModel, exportDocument } from "../document-export.js";
import { importDocument } from "../document-import.js";
import { newWorkbook, validateWorkbook, exportWorkbook, importWorkbook, expandFormula, SPREADSHEET_FUNCTION_GROUPS, workbookCalculator, formulaLibrary } from "../spreadsheet.js";
import { newPresentation, validatePresentation, exportPresentation, importPresentation } from "../presentation.js";
import { parseProductivity, productivityFilename, importProductivityHTML } from "../productivity.js";
import { SpreadsheetEditor, PresentationEditor } from "../productivity-editors.js";
import { readArchive, parseXML } from "../archive.js";
import { convertIwork, exportIwork, iworkBlob, iworkExtension, pagesPreview, readIwork } from "../iwork.js";
import { updateDocumentToolbar } from "../document-toolbar.js";
import { runFileMoveTests } from "./file-move.test.js";

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

// Run in a local browser, never against a real backend.
export async function runWorkspaceTests() {
  runFileMoveTests();
  assert(document.querySelector("#auth .brand")?.getAttribute("href") === "./", "The Folio header logo must navigate to Folio rather than the app catalog");
  const toolbarFixture = document.createElement("div");
  toolbarFixture.innerHTML = '<div contenteditable="true"><p><b><i><u><s>Styled</s></u></i></b> plain</p><ul><li>List</li></ul></div><div>' +
    ["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"].map(command => `<button data-command="${command}" aria-pressed="false"></button>`).join("") + "</div>";
  document.body.append(toolbarFixture);
  const [fixtureEditor, fixtureToolbar] = toolbarFixture.children;
  const placeCaret = node => {
    fixtureEditor.focus();
    const range = document.createRange();
    range.setStart(node, 2);
    range.collapse(true);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    updateDocumentToolbar(fixtureEditor, fixtureToolbar);
  };
  const pressed = command => fixtureToolbar.querySelector(`[data-command="${command}"]`).getAttribute("aria-pressed") === "true";
  try {
    placeCaret(fixtureEditor.querySelector("s").firstChild);
    assert(["bold", "italic", "underline", "strikeThrough"].every(pressed), "Toolbar must reflect combined text styles");
    placeCaret(fixtureEditor.querySelector("p").lastChild);
    assert(!["bold", "italic", "underline", "strikeThrough"].some(pressed), "Toolbar must clear styles in plain text");
    assert(document.execCommand("bold"), "Bold command must be supported by the test browser");
    updateDocumentToolbar(fixtureEditor, fixtureToolbar);
    assert(pressed("bold"), "Toolbar must reflect a collapsed-caret formatting toggle");
    placeCaret(fixtureEditor.querySelector("li").firstChild);
    assert(pressed("insertUnorderedList") && !pressed("insertOrderedList"), "Toolbar must reflect the current list type");
    placeCaret(fixtureEditor.querySelector("p").lastChild);
    assert(document.execCommand("indent") && document.execCommand("indent"), "Paragraph indentation commands must succeed");
    fixtureEditor.innerHTML = sanitizeHTML(fixtureEditor.innerHTML);
    assert(fixtureEditor.querySelector("blockquote blockquote p"), "Paragraph indentation must survive sanitization");
    placeCaret(fixtureEditor.querySelector("p").lastChild);
    assert(document.execCommand("outdent") && !fixtureEditor.querySelector("blockquote blockquote"), "Paragraph outdent must decrease the saved indentation");
    assert(document.execCommand("outdent") && !fixtureEditor.querySelector("blockquote"), "Paragraph outdent must restore the original level");
    placeCaret(fixtureEditor.querySelector("li").firstChild);
    assert(document.execCommand("indent") && fixtureEditor.querySelector("ul ul li"), "List indentation must create a nested list");
    fixtureEditor.innerHTML = sanitizeHTML(fixtureEditor.innerHTML);
    placeCaret(fixtureEditor.querySelector("ul ul li").firstChild);
    assert(document.execCommand("outdent") && !fixtureEditor.querySelector("ul ul"), "List outdent must decrease the saved nesting");
    document.getSelection().removeAllRanges();
    updateDocumentToolbar(fixtureEditor, fixtureToolbar);
    assert(!["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"].some(pressed), "Toolbar must reset without an editor selection");
  } finally {
    toolbarFixture.remove();
  }
  const clean = sanitizeHTML('<h2 onclick="alert(1)">Hello</h2><script>bad()</script><img src=x onerror=bad()><p style="color:red">World <b>bold</b></p><svg><script>bad()</script></svg>');
  assert(sanitizeHTML(clean) === clean, "Sanitization must be stable");
  const fontHTML = sanitizeHTML('<p><font face="Times New Roman" size="5">Styled</font><span style="font-family: Georgia; font-size: 24pt; color: red">More</span></p>');
  const fontRoot = document.createElement("div");
  fontRoot.innerHTML = fontHTML;
  assert(fontRoot.querySelector("span")?.style.fontFamily.includes("Times New Roman") && fontRoot.querySelector("span")?.style.fontSize === "18pt", "Legacy font formatting was lost");
  assert(fontRoot.querySelectorAll("span")[1]?.style.fontSize === "24pt" && !fontHTML.includes("color"), "Font styles were not safely retained");
  assert(sanitizeHTML(fontHTML) === fontHTML, "Font sanitization must be stable");
  assert(sanitizeHTML("<strike>Removed</strike>") === "<s>Removed</s>", "Browser strikethrough must be preserved");
  const unsafeFont = sanitizeHTML('<font face="bad; color:red" size="100" onclick="bad()">Text</font><span style="font-family: url(https://example.com/font); font-size: 9999px">More</span>');
  assert(unsafeFont === "TextMore", "Unsafe font attributes must be discarded");
  const unsafePage = sanitizeHTML('<div data-folio-page="true" style="max-width:99999pt;padding:9999pt"><p style="line-height:999; margin-left:9999pt; color:red">Text</p></div>');
  assert(!unsafePage.includes("data-folio-page") && !unsafePage.includes("style="), "Unsafe page layout properties must be discarded");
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
  const appleBytes = zipSync({ "Index/Document.iwa": strToU8("test content") });
  for (const extension of ["pages", "numbers", "key"]) {
    const stored = await readIwork(new File([appleBytes], `Test.${extension}`), extension);
    const restored = new Uint8Array(await iworkBlob(stored).arrayBuffer());
    assert(iworkExtension(stored) === extension && restored.length === appleBytes.length && restored.every((byte, index) => byte === appleBytes[index]), `Apple ${extension} original bytes were not preserved`);
  }
  let badApple = false;
  try { await readIwork(new File(["not a package"], "bad.pages"), "pages"); } catch { badApple = true; }
  assert(badApple, "Invalid Apple package was accepted");
  const previewJPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const previewPackage = zipSync({ "Index/Document.iwa": strToU8("test content"), "preview.jpg": previewJPEG });
  const previewStored = await readIwork(new File([previewPackage], "preview.pages"), "pages");
  const embeddedPreview = await pagesPreview(previewStored);
  assert(embeddedPreview?.type === "image/jpeg" && [...new Uint8Array(await embeddedPreview.arrayBuffer())].join() === [...previewJPEG].join(), "Pages embedded preview must retain its original bytes");
  assert(await pagesPreview(await readIwork(new File([appleBytes], "no-preview.pages"), "pages")) === null, "Missing Pages previews must be explicit");
  const invalidPreview = zipSync({ "Index/Document.iwa": strToU8("test content"), "preview.jpg": strToU8("<html>") });
  let invalidPreviewRejected = false;
  try { await pagesPreview(await readIwork(new File([invalidPreview], "invalid.pages"), "pages")); } catch (error) { invalidPreviewRejected = error.message.includes("JPEG"); }
  assert(invalidPreviewRejected, "Invalid embedded Pages previews must be rejected");
  const appleCases = [
    { kind: "document", extension: "pages", format: "odt", value: "<h1>Apple proof</h1><p>Unicode café <b>bold</b></p>" },
    { kind: "spreadsheet", extension: "numbers", format: "ods", value: { version: 1, kind: "spreadsheet", sheets: [{ name: "First", rows: [[3, { formula: "A1*2" }], ["hello", true]] }, { name: "Second", rows: [["separate"]] }] } },
    { kind: "presentation", extension: "key", format: "odp", value: { version: 1, kind: "presentation", theme: "sage", slides: [{ title: "First", body: "Slide body", notes: "Presenter note" }, { title: "Second", body: "More", notes: "" }] } }
  ];
  for (const test of appleCases) {
    const native = await exportIwork(test.kind, test.value);
    const stored = await readIwork(new File([native], `Proof.${test.extension}`), test.extension);
    const converted = await convertIwork(stored);
    assert(converted.kind === test.kind, `Apple ${test.extension} conversion kind mismatch`);
    if (test.kind === "document") {
      const open = await exportDocument(converted.content, "Proof", test.format);
      const roundTrip = await importDocument(new File([open], "Proof.odt"));
      assert(roundTrip.content.includes("Apple proof") && roundTrip.content.includes("bold"), "Pages to ODT lost basic text");
    } else if (test.kind === "spreadsheet") {
      const model = JSON.parse(converted.content);
      assert(model.sheets[0].rows[0][1] === 6 && model.sheets[1].rows[0][0] === "separate", "Numbers values or sheets lost");
      const open = await exportWorkbook(model, test.format);
      const roundTrip = await importWorkbook(new File([open], "Proof.ods"));
      assert(roundTrip.sheets[0].rows[0][1] === 6 && roundTrip.sheets[1].rows[0][0] === "separate", "Numbers to ODS lost values");
    } else {
      const model = JSON.parse(converted.content);
      const open = await exportPresentation(model, test.format);
      const roundTrip = await importPresentation(new File([open], "Proof.odp"));
      assert(roundTrip.slides[0].notes === "Presenter note" && roundTrip.slides[1].title === "Second", "Keynote to ODP lost slides or notes");
    }
  }
  let formulaRejected = false;
  try { await exportIwork("spreadsheet", { version: 1, kind: "spreadsheet", sheets: [{ name: "Errors", rows: [[{ formula: "UNKNOWN(1)" }]] }] }); } catch { formulaRejected = true; }
  assert(formulaRejected, "Numbers export must reject formula errors");
  const appleLibrary = await import("https://cdn.jsdelivr.net/npm/cupertino-files@0.7.0/dist/index.js");
  const pagesExport = await exportIwork("document", '<h1>Title</h1><p>Literal &lt;script&gt; *stars*<br>Second</p><p><br></p><p><span style="font-family: Georgia; font-size: 24pt"><u>Styled</u></span> plain</p>');
  const exportedPages = appleLibrary.PagesDocument.load(new Uint8Array(await pagesExport.arrayBuffer()));
  assert(exportedPages.body.text === "Title\nLiteral <script> *stars*\nSecond\n\n\nStyled plain", "Pages export must preserve literal text, breaks, and empty paragraphs");
  const pagesFormatting = exportedPages.body.characterFormattingAt(exportedPages.body.text.indexOf("Styled"));
  const pagesPlain = exportedPages.body.characterFormattingAt(exportedPages.body.text.indexOf("plain"));
  assert(pagesFormatting.underline && pagesFormatting.fontName === "Georgia" && pagesFormatting.fontSize === 24 && !pagesPlain.bold, "Pages export must preserve character formatting without adding bold");
  let corruptListRejected = false;
  try { await exportIwork("document", "<ul><li>literal [test](url)</li></ul>"); } catch (error) { corruptListRejected = error.message.includes("alter document text"); }
  assert(corruptListRejected, "Pages list conversion must reject altered literal text");
  const edgeNumbers = { version: 1, kind: "spreadsheet", sheets: [{ name: "Values", rows: [["", false, 0, " text ", { formula: "1+2" }]] }] };
  const edgeApple = await exportIwork("spreadsheet", edgeNumbers);
  const edgeBook = appleLibrary.NumbersDocument.load(new Uint8Array(await edgeApple.arrayBuffer()));
  assert(edgeBook.tables()[0].grid()[0].slice(0, 5).map(cell => cell.value).join("|") === "|false|0| text |3", "Numbers export must preserve scalar values and calculated results");
  let wideNumbersRejected = false;
  const raggedNumbers = { version: 1, kind: "spreadsheet", sheets: [{ name: "Ragged", rows: [Array(100).fill(null), ...Array.from({ length: 100 }, () => [])] }] };
  try { await exportIwork("spreadsheet", raggedNumbers); } catch (error) { wideNumbersRejected = error.message.includes("10,000 table cells"); }
  assert(wideNumbersRejected, "Numbers export must enforce the full rectangular table limit");
  const edgeDeck = { version: 1, kind: "presentation", theme: "sage", slides: [{ title: "", body: "Line 1\nLine 2", notes: "Note\nnext" }, { title: "Title", body: "", notes: "" }] };
  const keyExport = await exportIwork("presentation", edgeDeck);
  const savedSlides = appleLibrary.KeynoteDocument.load(new Uint8Array(await keyExport.arrayBuffer())).slides();
  assert(savedSlides.length === 2 && savedSlides[0].title === "" && savedSlides[0].body === edgeDeck.slides[0].body && savedSlides[0].notes === edgeDeck.slides[0].notes, "Keynote export must preserve empty titles, line breaks, and notes");
  const literalPages = appleLibrary.PagesDocument.blank();
  const literalText = "Literal <script>hello</script> and *stars*";
  literalPages.appendParagraph(literalText);
  literalPages.appendParagraph("# This is not a heading");
  literalPages.appendParagraph("1. This is not a list");
  literalPages.applyCharacterFormatting(0, 7, { bold: true, underline: 1 });
  const literalStored = await readIwork(new File([literalPages.save()], "literal.pages"), "pages");
  const literalContent = (await convertIwork(literalStored)).content;
  const literalRoot = document.createElement("div");
  literalRoot.innerHTML = sanitizeHTML(literalContent);
  const literalParagraphs = [...literalRoot.querySelectorAll("p")];
  assert(literalParagraphs[0].textContent === literalText && literalParagraphs[1].textContent === "# This is not a heading" && literalParagraphs[2].textContent === "1. This is not a list", "Pages import reinterpreted literal Markdown or HTML");
  assert(literalParagraphs[0].querySelector("b u, u b"), "Pages fallback lost basic character formatting");
  assert(!literalRoot.querySelector("script, h1, ol"), "Pages text must not be interpreted as markup");
  const styledPages = appleLibrary.PagesDocument.blank();
  styledPages.appendParagraph("Styled paragraph");
  styledPages.appendParagraph("Plain paragraph");
  styledPages.setPageSetup({ pageWidth: 612, leftMargin: 110, rightMargin: 90, topMargin: 100, bottomMargin: 90 });
  styledPages.body.paragraph(0).format({ spaceAfter: 10, lineSpacing: 1.2, alignment: "center" });
  styledPages.applyCharacterFormatting(0, 6, { fontName: "Georgia", fontSize: 24, italic: true, fontColor: { r: .5, g: .5, b: .5, space: "srgb" }, capitalization: 1 });
  const styledPagesHTML = (await convertIwork(await readIwork(new File([styledPages.save()], "styled.pages"), "pages"))).content;
  const styledPagesRoot = document.createElement("div");
  styledPagesRoot.innerHTML = sanitizeHTML(styledPagesHTML);
  const styledSpan = [...styledPagesRoot.querySelectorAll("span")].find(span => span.textContent === "Styled");
  assert(styledSpan?.style.fontFamily.includes("Georgia") && styledSpan.style.fontSize === "24pt" && styledSpan.closest("i"), "Pages import must retain supported character fonts, sizes and emphasis");
  const styledPage = styledPagesRoot.querySelector('[data-folio-page="true"]');
  const styledParagraph = styledPage?.querySelector("p");
  assert(styledPage?.style.maxWidth === "612pt" && styledPage.style.paddingLeft === "110pt" && styledParagraph?.style.marginBottom === "10pt" && styledParagraph.style.textAlign === "center", "Pages import must retain safe page and paragraph layout after sanitization");
  assert(styledSpan.style.color === "rgb(128, 128, 128)" && styledSpan.style.textTransform === "uppercase", "Pages import must retain supported text color and capitalization");
  assert(sanitizeHTML(styledPagesRoot.innerHTML) === styledPagesRoot.innerHTML, "Imported Pages formatting must survive repeated saves");
  const styledHTMLExport = await (await exportDocument(styledPagesHTML, "Styled", "html")).text();
  assert(styledHTMLExport.includes('data-folio-page="true"') && styledHTMLExport.includes("text-transform: uppercase"), "HTML export must retain Pages layout and styling");
  const facePages = appleLibrary.PagesDocument.blank();
  facePages.appendParagraph("Medium Bold Color");
  facePages.setParagraphStyle(0, "Heading 2");
  facePages.applyCharacterFormatting(0, 6, { fontName: "AvenirNext-Medium", bold: false, fontColor: { r: .4, g: .2, b: .1, space: "p3" } });
  facePages.applyCharacterFormatting(7, 11, { fontName: "AvenirNext-Bold", bold: true, fontColor: { r: .2, g: .3, b: .4, a: .5, space: "srgb" } });
  const faceHTML = (await convertIwork(await readIwork(new File([facePages.save()], "faces.pages"), "pages"))).content;
  const faceRoot = document.createElement("div");
  faceRoot.innerHTML = sanitizeHTML(faceHTML);
  const faceSpans = [...faceRoot.querySelectorAll("span")];
  const medium = faceSpans.find(span => span.textContent === "Medium");
  const bold = faceSpans.find(span => span.textContent === "Bold");
  assert(medium?.style.fontFamily === '"Avenir Next"' && medium.style.fontWeight === "500" && medium.style.color.startsWith("color(display-p3"), "Pages import must preserve Avenir Next medium and Display P3 color");
  assert(bold?.style.fontFamily === '"Avenir Next"' && !bold.style.fontWeight && bold.closest("b") && bold.style.color.startsWith("rgba("), "Pages import must preserve the bold face and transparent color without blocking bold editing");
  faceRoot.className = "rich-editor";
  faceRoot.style.position = "fixed";
  faceRoot.style.left = "-10000px";
  document.body.append(faceRoot);
  assert(getComputedStyle(bold).fontWeight === "700", "Pages bold text must not be made heavier by its paragraph style");
  faceRoot.remove();
  assert(sanitizeHTML(faceRoot.innerHTML) === faceRoot.innerHTML, "Imported face weights and wide-gamut colors must survive saving");
  literalPages.body.addComment(0, 7, "A comment");
  const complexStored = await readIwork(new File([literalPages.save()], "complex.pages"), "pages");
  let complexRejected = false;
  try { await convertIwork(complexStored); } catch (error) { complexRejected = error.message.includes("cannot be converted without alteration"); }
  assert(complexRejected, "Pages conversion must reject unsafe fallback when additional content exists");
  const multiTable = appleLibrary.NumbersDocument.blank();
  multiTable.tables()[0].setCell(0, 0, "First table");
  multiTable.addTable(multiTable.sheets()[0].id, { name: "Second" }).setCell(0, 0, "Second table");
  const multiStored = await readIwork(new File([multiTable.save()], "multi.numbers"), "numbers");
  const multiConverted = JSON.parse((await convertIwork(multiStored)).content);
  assert(multiConverted.sheets.length === 2 && multiConverted.sheets[0].rows[0][0] === "First table" && multiConverted.sheets[1].rows[0][0] === "Second table", "Numbers tables must become separate worksheets");
  const uncachedNumbers = appleLibrary.NumbersDocument.blank();
  uncachedNumbers.tables()[0].setFormula(0, 0, "=1+2");
  let uncachedNumbersRejected = false;
  try { await convertIwork(await readIwork(new File([uncachedNumbers.save()], "uncached.numbers"), "numbers")); } catch (error) { uncachedNumbersRejected = error.message.includes("without a cached value") && error.message.includes("row 1, column 1"); }
  assert(uncachedNumbersRejected, "Numbers formulas without cached values must be rejected");
  const extraKeynote = appleLibrary.KeynoteDocument.blank();
  extraKeynote.slides()[0].title = "Title";
  extraKeynote.slides()[0].body = "Body";
  extraKeynote.slides()[0].addTextBox("Extra text");
  const extraSlides = JSON.parse((await convertIwork(await readIwork(new File([extraKeynote.save()], "extra.key"), "key"))).content).slides;
  assert(extraSlides[0].title === "Title" && extraSlides[0].body === "Body\n\nExtra text", "Keynote extra text boxes must be retained without duplicating placeholders");
  const bomb = zipSync({ "Index/Document.iwa": new Uint8Array([0, 5, 0, 0, 0xff, 0xff, 0xff, 0xff, 0x0f]) });
  let bombRejected = false;
  try { await convertIwork(await readIwork(new File([bomb], "bomb.pages"), "pages")); } catch { bombRejected = true; }
  assert(bombRejected, "Oversized IWA expansion must be rejected");
  const exportHTML = '<h1>Export &amp; proof</h1><p>Café <b>bold <i>nested</i></b> <u>underlined</u> <s>removed</s><br>Second\tline {safe}\\</p><ol><li>First<ul><li>Nested bullet</li></ul></li><li>Second</li></ol><p>日本語 😀</p>';
  const model = documentModel(exportHTML);
  assert(model[0].heading === 1 && model[2].ordered && model[2].items[0][1].type === "list", "Shared export model lost document structure");
  const docx = await exportDocument(exportHTML, "Proof", "docx");
  assert(docx.type === DOCX_MIME, "DOCX MIME type is incorrect");
  const wordParts = unzipSync(new Uint8Array(await docx.arrayBuffer()));
  for (const required of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels"]) {
    assert(wordParts[required], `DOCX package is missing ${required}`);
    assert(!new DOMParser().parseFromString(strFromU8(wordParts[required]), "application/xml").querySelector("parsererror"), `Invalid DOCX XML: ${required}`);
  }
  const wordXML = strFromU8(wordParts["word/document.xml"]);
  const numberingXML = strFromU8(wordParts["word/numbering.xml"]);
  assert(wordXML.includes('w:pStyle w:val="Heading1"') && wordXML.includes("<w:b/><w:i/>"), "DOCX heading or nested formatting lost");
  assert(wordXML.includes("日本語 😀") && wordXML.includes("<w:br/>") && wordXML.includes("<w:tab/>"), "DOCX Unicode, line break, or tab lost");
  assert(wordXML.includes('w:ilvl w:val="1"') && numberingXML.includes('w:numId="2"'), "DOCX nested list numbering lost");
  const styledWord = unzipSync(new Uint8Array(await (await exportDocument('<blockquote><p><span style="font-family: Georgia; font-size: 24pt">Styled</span></p></blockquote>', "Styled", "docx")).arrayBuffer()));
  const styledXML = strFromU8(styledWord["word/document.xml"]);
  assert(styledXML.includes('w:ascii="Georgia"') && styledXML.includes('w:sz w:val="48"') && styledXML.includes('w:ind w:left="720"'), "DOCX must retain typeface, size, and paragraph indentation");
  const tableXML = '<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>First cell</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph</w:t></w:r></w:p></w:tc><w:tc><w:tcPr/><w:p><w:r><w:t>Next cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
  const tableParts = { ...wordParts, "word/document.xml": strToU8(wordXML.replace("</w:body>", `${tableXML}</w:body>`)) };
  const tableImport = await importDocument(new File([zipSync(tableParts)], "table.docx"));
  assert(tableImport.content.includes("First cell / Second paragraph | Next cell") && tableImport.warnings.some(warning => warning.includes("tables")), "DOCX table text and its loss warning must be retained");
  const rtf = await exportDocument(exportHTML, "Proof", "rtf");
  const rtfSource = await rtf.text();
  assert(rtf.type === "application/rtf" && rtfSource.startsWith("{\\rtf1"), "RTF export is not an RTF file");
  assert(rtfSource.includes("\\u26085?") && rtfSource.includes("\\u-10179?\\u-8704?"), "RTF Unicode/surrogate encoding lost");
  assert(rtfSource.includes("\\{safe\\}\\\\") && rtfSource.includes("\\line ") && rtfSource.includes("\\tab "), "RTF escaping or line breaks lost");
  assert(documentFilename("Report.docx", "pdf") === "Report.pdf" && documentFilename("Bad/name.ODT", "rtf") === "Bad_name.rtf", "Export filenames have the wrong extension");
  let docRejected = false;
  try { await exportDocument("<p>Test</p>", "Test", "doc"); } catch { docRejected = true; }
  assert(docRejected, "Binary DOC must not be silently substituted");
  let invalidXMLRejected = false;
  try { await exportDocument("<p>Invalid &#1; XML</p>", "Test", "docx"); } catch { invalidXMLRejected = true; }
  assert(invalidXMLRejected, "DOCX must reject XML-incompatible control characters");
  for (const format of ["docx", "odt", "fodt", "rtf", "md", "html"]) {
    const blob = await exportDocument("<h1>Import proof</h1><p>Café <b>bold</b> 日本語</p>", "Proof", format);
    const imported = await importDocument(new File([blob], `Proof.${format}`));
    const root = document.createElement("div"); root.innerHTML = imported.content;
    assert(root.textContent.includes("Café") && root.textContent.includes("日本語") && [...root.querySelectorAll("b, strong")].some(node => node.textContent.includes("bold")), `Document ${format} round trip lost text or emphasis`);
  }
  const workbook = newWorkbook();
  workbook.sheets[0].rows = [[2, 3, { formula: "SUM(A1:B1)" }], ["Café", "=literal", true]];
  workbook.sheets.push({ name: "Second", rows: [[7]] });
  const formulas = await formulaLibrary();
  assert(workbookCalculator(workbook.sheets[0], formulas)(0, 2).value === 5, "SUM formula calculation failed");
  assert(expandFormula("A1+$B1+$C$2", 1, 2) === "C2+$B2+$C$2", "Formula fill must shift relative references and preserve absolute references");
  assert(Object.keys(SPREADSHEET_FUNCTION_GROUPS).join() === "Math,Count,Logic,Text", "Spreadsheet functions must be organized into named groups");
  assert(workbookCalculator({ rows: [[2, null], [null, { formula: "COUNT(A1:B1)" }]] }, formulas)(1, 1).value === 1, "COUNT ranges must not treat blank cells as zero values");
  assert(workbookCalculator({ rows: [[{ formula: "IF(TRUE,1,1/0)" }]] }, formulas)(0, 0).error === "#UNSUPPORTED!", "Unsupported lazy functions must not produce misleading calculation results");
  assert(workbookCalculator({ rows: [[{ formula: "A1" }]] }, formulas)(0, 0).error === "#CYCLE!", "Formula cycles must be explicit");
  assert(workbookCalculator({ rows: [[{ formula: "'Other'!A1" }]] }, formulas)(0, 0).error === "#UNSUPPORTED!", "Unsupported cross-sheet formulas must be explicit");
  assert(workbookCalculator({ rows: [[{ formula: 'REPT("x",1000000000)' }]] }, formulas)(0, 0).error === "#UNSUPPORTED!", "Unbounded text-expansion formulas must not execute");
  for (const format of ["xlsx", "xls", "xlsb", "ods", "fods", "csv", "tsv", "dif", "sylk"]) {
    const blob = await exportWorkbook(workbook, format);
    const imported = await importWorkbook(new File([blob], `Proof.${format}`));
    assert(String(imported.sheets[0].rows[0][0]) === "2", `${format} workbook value lost`);
    if (["xlsx", "xls", "xlsb", "ods", "fods"].includes(format)) assert(imported.sheets.length === 2, `${format} dropped a worksheet`);
    if (["xlsx", "ods", "fods"].includes(format)) assert(imported.sheets[0].rows[0][2].formula === "SUM(A1:B1)", `${format} formula lost`);
    if (["xls", "xlsb"].includes(format)) assert(imported.sheets[0].rows[0][2] === 5, `${format} calculated value lost`);
    if (["csv", "tsv"].includes(format)) assert((await blob.text()).includes("'=literal"), `${format} must neutralize literal spreadsheet-formula injection`);
  }
  const workbookJSON = await (await exportWorkbook(workbook, "json")).text();
  const noCacheParts = unzipSync(new Uint8Array(await (await exportWorkbook(workbook, "xlsx")).arrayBuffer()));
  noCacheParts["xl/worksheets/sheet1.xml"] = strToU8(strFromU8(noCacheParts["xl/worksheets/sheet1.xml"]).replace(/(<f>[^<]+<\/f>)<v>[^<]*<\/v>/g, "$1<v></v>"));
  const noCacheWorkbook = await importWorkbook(new File([zipSync(noCacheParts)], "uncalculated.xlsx"));
  assert(noCacheWorkbook.sheets[0].rows[0][2]?.formula === "SUM(A1:B1)", "XLSX formulas without cached values must be retained");
  const errorWorkbook = { version: 1, kind: "spreadsheet", sheets: [{ name: "Errors", rows: [[{ formula: "1/0" }]] }] };
  const errorParts = unzipSync(new Uint8Array(await (await exportWorkbook(errorWorkbook, "xlsx")).arrayBuffer()));
  const errorXML = strFromU8(errorParts["xl/worksheets/sheet1.xml"]);
  assert(errorXML.includes("<v>#DIV/0!</v>") && errorXML.includes("<f>1/0</f>"), "XLSX must retain the formula and its actual cached error");
  const arrayParts = unzipSync(new Uint8Array(await (await exportWorkbook(workbook, "xlsx")).arrayBuffer()));
  arrayParts["xl/worksheets/sheet1.xml"] = strToU8(strFromU8(arrayParts["xl/worksheets/sheet1.xml"]).replace("<f>SUM(A1:B1)</f>", '<f t="array" ref="C1:C2">SUM(A1:B1)</f>'));
  let arrayRejected = false;
  try { await importWorkbook(new File([zipSync(arrayParts)], "array.xlsx")); } catch (error) { arrayRejected = error.message.includes("array formula"); }
  assert(arrayRejected, "XLSX array formulas must not silently become scalar formulas or values");
  let unsafeArchiveRejected = false;
  try { await readArchive(new File([zipSync({ "../unsafe.xml": strToU8("<root/>") })], "unsafe.xlsx")); } catch { unsafeArchiveRejected = true; }
  assert(unsafeArchiveRejected, "Archive traversal part names must be rejected");
  let unsafeXMLRejected = false;
  try { parseXML('<!DOCTYPE root [<!ENTITY x "unsafe">]><root>&x;</root>'); } catch { unsafeXMLRejected = true; }
  assert(unsafeXMLRejected, "Productivity XML must reject entities");
  assert(JSON.stringify(parseProductivity(workbookJSON)) === JSON.stringify(workbook), "Workbook JSON backup is not lossless");
  assert(JSON.stringify(importProductivityHTML(await (await exportWorkbook(workbook, "html")).text())) === JSON.stringify(workbook), "Workbook HTML backup is not lossless");
  assert(productivityFilename("Budget.xlsx", "json", "spreadsheet") === "Budget.folio.json", "Native backup filename is incorrect");
  let invalidWorkbook = false;
  try { validateWorkbook({ ...workbook, sheets: [{ name: "Too wide", rows: [Array(101).fill(null)] }] }); } catch { invalidWorkbook = true; }
  assert(invalidWorkbook, "Oversized worksheet dimensions must be rejected");
  const deck = newPresentation();
  deck.slides.push({ title: "Second slide", body: "Café  & 日本語\ttext", notes: "Private speaker notes" });
  for (const format of ["pptx", "odp", "fodp"]) {
    const blob = await exportPresentation(deck, format);
    const imported = await importPresentation(new File([blob], `Proof.${format}`));
    assert(imported.slides.length === 2 && imported.slides[1].title === "Second slide", `${format} slide order or title lost`);
    assert(imported.slides[1].body === deck.slides[1].body && imported.slides[1].notes === "Private speaker notes", `${format} body, whitespace, or notes lost`);
    if (format !== "fodp") {
      const parts = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      for (const [name, data] of Object.entries(parts)) if (/\.(xml|rels)$/.test(name)) {
        assert(!new DOMParser().parseFromString(strFromU8(data), "application/xml").querySelector("parsererror"), `${format} contains invalid XML: ${name}`);
      }
      const emptyTitlePPT = await exportPresentation(edgeDeck, "pptx");
      const emptyTitleImport = await importPresentation(new File([emptyTitlePPT], "empty-title.pptx"));
      assert(emptyTitleImport.slides[0].title === "" && emptyTitleImport.slides[0].body === edgeDeck.slides[0].body && emptyTitleImport.slides[0].notes === edgeDeck.slides[0].notes, "PPTX must preserve an empty title and multiline content");
      let invalidPPTRejected = false;
      try { await exportPresentation({ ...edgeDeck, slides: [{ title: "Bad\u0001", body: "", notes: "" }] }, "pptx"); } catch (error) { invalidPPTRejected = error.message.includes("control characters"); }
      assert(invalidPPTRejected, "PPTX must reject XML-incompatible control characters");
    }
    const pptParts = unzipSync(new Uint8Array(await (await exportPresentation(deck, "pptx")).arrayBuffer()));
    const pptTable = '<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Left cell</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Right cell</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
    pptParts["ppt/slides/slide2.xml"] = strToU8(strFromU8(pptParts["ppt/slides/slide2.xml"]).replace("</p:spTree>", `${pptTable}</p:spTree>`));
    pptParts["ppt/notesSlides/notesSlide2.xml"] = strToU8(strFromU8(pptParts["ppt/notesSlides/notesSlide2.xml"]).replace("<a:t>Private speaker notes</a:t></a:r>", "<a:t>Private</a:t></a:r><a:br/><a:r><a:t>speaker notes</a:t></a:r>"));
    const pptImport = await importPresentation(new File([zipSync(pptParts)], "table.pptx"));
    assert(pptImport.slides[1].body.includes("Left cell | Right cell") && pptImport.slides[1].notes === "Private\nspeaker notes", "PPTX table text or note line breaks were lost");
  }
  assert(JSON.stringify(importProductivityHTML(await (await exportPresentation(deck, "html")).text())) === JSON.stringify(deck), "Presentation HTML backup is not lossless");
  let invalidDeck = false;
  try { validatePresentation({ ...deck, slides: [] }); } catch { invalidDeck = true; }
  assert(invalidDeck, "Empty presentations must be rejected");
  let unknownBackupRejected = false;
  try { parseProductivity('{"version":1,"kind":"unknown"}'); } catch { unknownBackupRejected = true; }
  assert(unknownBackupRejected, "Unrecognized native backup types must be rejected");
  const editorRoot = document.createElement("section");
  document.body.append(editorRoot);
  const editorErrors = [];
  const grid = new SpreadsheetEditor(editorRoot, workbook, formulas, () => {}, error => editorErrors.push(error), async () => true);
  const cell = editorRoot.querySelector('[aria-label="A1"]');
  cell.value = "="; cell.dispatchEvent(new Event("input"));
  let invalidCellBlocked = false;
  try { grid.value(); } catch { invalidCellBlocked = true; }
  assert(invalidCellBlocked, "An invalid draft cell must block saving/exporting rather than use its previous value");
  cell.value = "9"; cell.dispatchEvent(new Event("input"));
  assert(grid.value().sheets[0].rows[0][0] === 9, "Correcting a cell must update the workbook");
  grid.selectedRow = 0; grid.selectedColumn = 0;
  grid.insertRow();
  assert(grid.value().sheets[0].rows[0].every(value => value === null), "Insert row must add a blank row at the selected position");
  grid.selectedRow = 0; grid.selectedColumn = 0;
  grid.insertColumn();
  assert(grid.value().sheets[0].rows[0].length === 9, "Insert column must add a column at the selected position");
  grid.deleteColumn();
  assert(grid.value().sheets[0].rows[0].length === 8, "Delete column must remove the selected column");
  grid.duplicateRow();
  assert(grid.value().sheets[0].rows.length === 22 && grid.value().sheets[0].rows[1].every(value => value === null), "Duplicate row must add a copy after the selected row");
  grid.clearSelected();
  assert(grid.value().sheets[0].rows[0][0] === null, "Clear cell must clear the selected cell");
  assert(editorRoot.querySelectorAll(".productivity-toolbar-group").length === 3 && [...editorRoot.querySelectorAll(".spreadsheet-toolbar .productivity-toolbar-group-label")].map(label => label.textContent).join(",") === "Font,Cells,Worksheet", "Spreadsheet toolbar must expose clearly named font, cell, and worksheet groups");
  assert(!editorRoot.querySelector('[aria-label="Row operations"], [aria-label="Column operations"]'), "Spreadsheet toolbar must not show redundant row or column operation menus");
  const editorHelp = editorRoot.querySelector("details.productivity-help");
  assert(editorHelp?.querySelector("summary")?.textContent === "Spreadsheet tips" && !editorHelp.open, "Spreadsheet instructions must stay compact until the user expands them");
  assert(editorRoot.querySelectorAll(".spreadsheet-toolbar .toolbar-icon-button svg").length === 8 && ["B", "I", "U"].every((glyph, index) => editorRoot.querySelectorAll("[data-font-style]")[index].textContent === glyph), "Spreadsheet toolbar actions must use mini-icons and accessible font-style controls");
  assert(["Cut selection", "Copy selection", "Paste from clipboard", "Clear selection", "Delete selection"].every(label => editorRoot.querySelector(`.spreadsheet-toolbar [aria-label="${label}"]`)), "Clipboard, clear, and delete actions must be available from the spreadsheet toolbar");
  grid.selectCell(0, 0);
  const typeface = editorRoot.querySelector('[aria-label="Typeface"]');
  typeface.value = "Georgia"; typeface.dispatchEvent(new Event("change"));
  editorRoot.querySelector('[data-font-style="bold"]').click();
  const formattedBlank = grid.value().sheets[0].rows[0][0];
  assert(formattedBlank.style.fontName === "Georgia" && formattedBlank.style.bold === true, "Font toolbar styles must apply to blank cells and persist in the workbook");
  assert(parseProductivity(JSON.stringify(grid.value()), "spreadsheet").sheets[0].rows[0][0].style.fontName === "Georgia", "Font formatting must survive a Folio JSON save and reopen");
  assert(editorRoot.querySelector('[aria-label="A1"]').style.fontFamily.includes("Georgia") && editorRoot.querySelector('[data-font-style="bold"]').getAttribute("aria-pressed") === "true", "Formatted cells and toolbar state must update together");
  const formattedCell = editorRoot.querySelector('[aria-label="A1"]');
  formattedCell.value = "42"; formattedCell.dispatchEvent(new Event("input"));
  assert(grid.value().sheets[0].rows[0][0].value === 42 && grid.value().sheets[0].rows[0][0].style.fontName === "Georgia", "Editing a formatted cell must preserve its formatting");
  formattedCell.value = ""; formattedCell.dispatchEvent(new Event("input"));
  const clipboardEvent = (type, text = "") => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const clipboard = new Map([["text/plain", text]]);
    Object.defineProperty(event, "clipboardData", { value: {
      getData: format => clipboard.get(format) || "",
      setData: (format, value) => clipboard.set(format, value),
    } });
    return event;
  };
  grid.model.sheets[0].rows[0][0] = "copy me";
  grid.model.sheets[0].rows[0][1] = 3;
  grid.selectCell(0, 0);
  grid.selectCell(0, 1, true);
  const copyEvent = clipboardEvent("copy");
  editorRoot.querySelector('[aria-label="B1"]').dispatchEvent(copyEvent);
  assert(copyEvent.defaultPrevented && copyEvent.clipboardData.getData("text/plain") === "copy me\t3", "Copy must place the selected cells on the clipboard as tab-delimited text");
  const cutEvent = clipboardEvent("cut");
  editorRoot.querySelector('[aria-label="B1"]').dispatchEvent(cutEvent);
  assert(cutEvent.clipboardData.getData("text/plain") === "copy me\t3" && grid.value().sheets[0].rows[0][0] === null && grid.value().sheets[0].rows[0][1] === null, "Cut must copy and clear the selected cells");
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  let systemClipboard = "";
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
    writeText: async value => { systemClipboard = value; },
    readText: async () => systemClipboard,
  } });
  try {
    grid.model.sheets[0].rows[0][0] = "toolbar copy";
    grid.selectCell(0, 0);
    editorRoot.querySelector('[aria-label="Copy selection"]').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert(systemClipboard === "toolbar copy", "Toolbar copy must write the selected cell to the system clipboard");
    editorRoot.querySelector('[aria-label="Cut selection"]').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert(grid.value().sheets[0].rows[0][0] === null, "Toolbar cut must clear the copied cell only after writing it");
    grid.selectCell(4, 4);
    editorRoot.querySelector('[aria-label="Paste from clipboard"]').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert(grid.value().sheets[0].rows[4][4] === "toolbar copy", "Toolbar paste must restore a copied cell at the current selection");
  } finally {
    if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
    else delete navigator.clipboard;
  }
  const pasteEvent = clipboardEvent("paste", "6\t7\r\n8\t9");
  editorRoot.querySelector('[aria-label="C3"]').dispatchEvent(pasteEvent);
  assert(pasteEvent.defaultPrevented && grid.value().sheets[0].rows[2][2] === 6 && grid.value().sheets[0].rows[2][3] === 7 && grid.value().sheets[0].rows[3][2] === 8 && grid.value().sheets[0].rows[3][3] === 9, "Pasting a clipboard range must fill cells from the focused cell");
  editorRoot.querySelector('[aria-label="E5"]').dispatchEvent(clipboardEvent("paste", "12"));
  assert(grid.value().sheets[0].rows[4][4] === 12, "Pasting a single value must use spreadsheet cell parsing");
  const emptyPaste = clipboardEvent("paste");
  editorRoot.querySelector('[aria-label="E5"]').dispatchEvent(emptyPaste);
  assert(!emptyPaste.defaultPrevented && grid.value().sheets[0].rows[4][4] === 12, "Pasting an empty clipboard must not clear a cell");
  grid.model.sheets[0].rows[0][0] = { formula: "B1", style: { bold: true } };
  grid.selectCell(0, 0);
  const formulaCopy = clipboardEvent("copy");
  editorRoot.querySelector('[aria-label="A1"]').dispatchEvent(formulaCopy);
  const formulaPaste = clipboardEvent("paste");
  for (const format of ["text/plain", "application/x-folio-spreadsheet"]) formulaPaste.clipboardData.setData(format, formulaCopy.clipboardData.getData(format));
  editorRoot.querySelector('[aria-label="D3"]').dispatchEvent(formulaPaste);
  assert(grid.value().sheets[0].rows[2][3].formula === "E3" && grid.value().sheets[0].rows[2][3].style.bold, "Pasting copied spreadsheet cells must shift formulas and preserve formatting");
  grid.model.sheets[0].rows[0][0] = "row copy";
  grid.model.sheets[0].rows[0][1] = "row value";
  grid.selectRow(0);
  const rowHeaderForClipboard = editorRoot.querySelector('.sheet-grid tbody th[data-row="0"]');
  const copiedRow = clipboardEvent("copy");
  rowHeaderForClipboard.dispatchEvent(copiedRow);
  assert(copiedRow.clipboardData.getData("text/plain").startsWith("row copy\trow value"), "Copying a row header must copy the selected row");
  rowHeaderForClipboard.dispatchEvent(clipboardEvent("cut"));
  assert(grid.value().sheets[0].rows[0][0] === null && grid.value().sheets[0].rows[0][1] === null && grid.value().sheets[0].rows.length === 22, "Cutting a row must clear its cells without removing the row");
  grid.selectRow(2);
  editorRoot.querySelector('.sheet-grid tbody th[data-row="2"]').dispatchEvent(clipboardEvent("paste", "20\t21"));
  assert(grid.value().sheets[0].rows[2][0] === 20 && grid.value().sheets[0].rows[2][1] === 21, "Pasting on a selected row must start at its first column");
  editorRoot.querySelector('[aria-label="E5"]').dispatchEvent(clipboardEvent("paste", "14"));
  assert(grid.value().sheets[0].rows[4][4] === 14, "Pasting into a focused cell must use that cell even when a row header was last selected");
  grid.model.sheets[0].rows[0][0] = "column top";
  grid.model.sheets[0].rows[1][0] = "column next";
  grid.selectColumn(0);
  const columnHeaderForClipboard = editorRoot.querySelector('.sheet-grid thead th[data-column="0"]');
  const copiedColumn = clipboardEvent("copy");
  columnHeaderForClipboard.dispatchEvent(copiedColumn);
  assert(copiedColumn.clipboardData.getData("text/plain").startsWith("column top\ncolumn next"), "Copying a column header must copy the selected column");
  columnHeaderForClipboard.dispatchEvent(clipboardEvent("cut"));
  assert(grid.value().sheets[0].rows[0][0] === null && grid.value().sheets[0].rows[1][0] === null && grid.value().sheets[0].rows.length === 22, "Cutting a column must clear its cells without removing the column");
  grid.selectColumn(2);
  editorRoot.querySelector('.sheet-grid thead th[data-column="2"]').dispatchEvent(clipboardEvent("paste", "31\n32"));
  assert(grid.value().sheets[0].rows[0][2] === 31 && grid.value().sheets[0].rows[1][2] === 32, "Pasting on a selected column must start at its first row");
  const dragTransfer = () => ({
    types: ["application/x-folio-sheet-selection"],
    effectAllowed: "",
    dropEffect: "",
    setData() {},
  });
  const dragEvent = (type, dataTransfer) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
    return event;
  };
  grid.model.sheets[0].rows[0][0] = { formula: "B1" };
  grid.render();
  const cellDragTransfer = dragTransfer();
  editorRoot.querySelector('[aria-label="Move selected cells from A1"]').dispatchEvent(dragEvent("dragstart", cellDragTransfer));
  editorRoot.querySelector('[aria-label="D3"]').closest("td").dispatchEvent(dragEvent("drop", cellDragTransfer));
  assert(grid.value().sheets[0].rows[0][0] === null && grid.value().sheets[0].rows[2][3].formula === "E3", "Dragging cells must move them and adjust relative formula references");
  grid.model.sheets[0].rows[0][0] = "first row";
  grid.model.sheets[0].rows[2][0] = "third row";
  grid.render();
  const rowDragTransfer = dragTransfer();
  editorRoot.querySelector('.sheet-grid tbody th[data-row="0"]').dispatchEvent(dragEvent("dragstart", rowDragTransfer));
  editorRoot.querySelector('.sheet-grid tbody th[data-row="2"]').dispatchEvent(dragEvent("drop", rowDragTransfer));
  assert(grid.value().sheets[0].rows[1][0] === "first row" && grid.value().sheets[0].rows[0][0] !== "first row", "Dragging a row must move it before the target row");
  grid.model.sheets[0].rows[0][0] = "group row one";
  grid.model.sheets[0].rows[1][0] = "group row two";
  grid.selectRow(0); grid.selectRow(1, true); grid.render();
  const rowGroupDragTransfer = dragTransfer();
  editorRoot.querySelector('.sheet-grid tbody th[data-row="1"]').dispatchEvent(dragEvent("dragstart", rowGroupDragTransfer));
  editorRoot.querySelector('.sheet-grid tbody th[data-row="3"]').dispatchEvent(dragEvent("drop", rowGroupDragTransfer));
  assert(grid.value().sheets[0].rows[1][0] === "group row one" && grid.value().sheets[0].rows[2][0] === "group row two", "Dragging a selected row range must move the rows together");
  grid.model.sheets[0].rows.forEach((row, index) => { row[0] = `first column ${index}`; row[1] = `middle column ${index}`; row[2] = `third column ${index}`; });
  grid.model.sheets[0].columnWidths = { 0: 100, 1: 110, 2: 120 };
  grid.render();
  const columnDragTransfer = dragTransfer();
  editorRoot.querySelector('.sheet-grid thead th[data-column="0"]').dispatchEvent(dragEvent("dragstart", columnDragTransfer));
  editorRoot.querySelector('.sheet-grid thead th[data-column="2"]').dispatchEvent(dragEvent("drop", columnDragTransfer));
  assert(grid.value().sheets[0].rows[0][1] === "first column 0" && grid.value().sheets[0].rows[0][0] === "middle column 0", "Dragging a column must move it before the target column");
  grid.selectColumn(0); grid.selectColumn(1, true); grid.render();
  const columnGroupDragTransfer = dragTransfer();
  editorRoot.querySelector('.sheet-grid thead th[data-column="1"]').dispatchEvent(dragEvent("dragstart", columnGroupDragTransfer));
  editorRoot.querySelector('.sheet-grid thead th[data-column="3"]').dispatchEvent(dragEvent("drop", columnGroupDragTransfer));
  assert(grid.value().sheets[0].rows[0][1] === "middle column 0" && grid.value().sheets[0].rows[2][2] === "first column 2" && grid.value().sheets[0].columnWidths[1] === 110 && grid.value().sheets[0].columnWidths[2] === 100, "Dragging a selected column range must move its columns and widths together");
  grid.selectCell(0, 0);
  editorRoot.querySelector('[aria-label="A1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
  editorRoot.querySelector('[aria-label="B2"]').dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
  assert(grid.selectionCells().bottom === 1 && grid.selectionCells().right === 1, "Shift-click must select a rectangular cell range");
  grid.applyToSelection("=A1+$B$1");
  assert(grid.value().sheets[0].rows[1][1].formula === "B2+$B$1", "Applying a formula to a range must adjust relative references per cell");
  grid.clearSelected();
  assert(grid.value().sheets[0].rows[0][0] === null && grid.value().sheets[0].rows[1][1] === null, "Clear selected must clear the full range");
  grid.selectCell(0, 0);
  editorRoot.querySelector('[aria-label="A1"]').dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true }));
  assert(grid.selectionCells().bottom === 1 && grid.selectionCells().right === 0, "Shift+arrow must extend the selected range");
  grid.selectedRow = 0; grid.selectedColumn = 0;
  grid.selectCell(0, 0);
  grid.fillSource = { row: 0, column: 0 };
  grid.model.sheets[0].rows[0][0] = { formula: "A1+B1" };
  grid.fillFormula(1, 2);
  assert(grid.value().sheets[0].rows[1][1].formula === "B2+C2", "Formula fill must expand relative references");
  const columnHeader = editorRoot.querySelector('.sheet-grid thead th[data-column="1"]');
  columnHeader.click();
  assert(grid.selection.anchor.row === 0 && grid.selection.focus.row === grid.model.sheets[0].rows.length - 1 && grid.selectedColumn === 1, "Clicking a column header must select the whole column");
  assert(editorRoot.querySelectorAll(".sheet-grid tbody th.range-selected").length === 0 && columnHeader.classList.contains("range-selected"), "Selecting a column must not highlight row headers");
  const rowHeader = editorRoot.querySelector('.sheet-grid tbody th[data-row="2"]');
  rowHeader.click();
  assert(grid.selection.anchor.column === 0 && grid.selection.focus.column === 8 && grid.selectedRow === 2, "Clicking a row header must select the whole row");
  assert(editorRoot.querySelectorAll(".sheet-grid thead th.range-selected").length === 0 && rowHeader.classList.contains("range-selected"), "Selecting a row must not highlight column headers");
  const columnResize = columnHeader.querySelector(".column-resize-handle");
  columnResize.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert(grid.value().sheets[0].columnWidths[1] === 125, "Keyboard resizing must update the saved column width");
  const rowResize = rowHeader.querySelector(".row-resize-handle");
  rowResize.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  assert(grid.value().sheets[0].rowHeights[2] === 35, "Keyboard resizing must update the saved row height");
  assert(parseProductivity(JSON.stringify(grid.value()), "spreadsheet").sheets[0].columnWidths[1] === 125, "Worksheet dimensions must survive a Folio JSON save and reopen");
  grid.selectedColumn = 1; grid.insertColumn();
  assert(grid.value().sheets[0].columnWidths[2] === 125, "Column widths must move with columns inserted before them");
  grid.deleteColumn();
  grid.selectedRow = 2; grid.insertRow();
  assert(grid.value().sheets[0].rowHeights[3] === 35, "Row heights must move with rows inserted before them");
  grid.deleteRow();
  let invalidDimensionsRejected = false;
  try { validateWorkbook({ ...grid.value(), sheets: [{ ...grid.value().sheets[0], columnWidths: { 1: 20 } }] }); } catch { invalidDimensionsRejected = true; }
  assert(invalidDimensionsRejected, "Invalid worksheet dimensions must be rejected");
  const columnMargin = editorRoot.querySelector(".column-margin-handle");
  const columnMarginHeader = columnMargin.closest("th[scope=col][data-column]");
  assert(columnMarginHeader?.classList.contains("sheet-column-margin"), "The column incrementer must remain in the worksheet's trailing column header");
  assert(columnMargin.getAttribute("aria-label") === "Add or remove worksheet columns" && columnMargin.title.includes("drag"), "The column incrementer must describe both click and drag actions");
  assert(getComputedStyle(columnMarginHeader).position === "sticky" && getComputedStyle(columnMarginHeader).right === "0px", "The column incrementer must stay pinned at the right edge while scrolling");
  columnMargin.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert(Math.max(...grid.value().sheets[0].rows.map(row => row.length)) === 9, "Extending the column margin must append a column");
  grid.model.sheets[0].rows[0][8] = "remove me";
  columnMargin.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  assert(Math.max(...grid.value().sheets[0].rows.map(row => row.length)) === 8 && grid.value().sheets[0].rows[0][8] === undefined, "Contracting the column margin must remove its trailing cells");
  editorRoot.querySelector(".column-margin-handle").click();
  assert(Math.max(...grid.value().sheets[0].rows.map(row => row.length)) === 9, "Clicking the column margin plus must add a column");
  grid.resizeMargin("column", -1);
  const rowsBeforeMarginResize = grid.value().sheets[0].rows.length;
  const rowMargin = editorRoot.querySelector(".row-margin-handle");
  assert(rowMargin.getAttribute("aria-label") === "Add or remove worksheet rows" && rowMargin.title.includes("drag"), "The row incrementer must describe both click and drag actions");
  const rowEndHeader = rowMargin.closest(".sheet-grid tfoot th[scope=row][data-row]");
  assert(rowEndHeader, "The row incrementer must be after the last row in a valid row header");
  assert(getComputedStyle(rowEndHeader).position === "sticky" && getComputedStyle(rowEndHeader).bottom === "0px", "The final row header must stay pinned at the bottom while scrolling");
  rowMargin.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  assert(grid.value().sheets[0].rows.length === rowsBeforeMarginResize + 1, "Extending the row margin must append a row");
  grid.model.sheets[0].rows.at(-1)[0] = "remove me";
  rowMargin.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  assert(grid.value().sheets[0].rows.length === rowsBeforeMarginResize, "Contracting the row margin must remove trailing row contents");
  editorRoot.querySelector(".row-margin-handle").click();
  assert(grid.value().sheets[0].rows.length === rowsBeforeMarginResize + 1, "Clicking the row margin plus must add a row");
  grid.resizeMargin("row", -1);
  const rowsBeforeDelete = grid.value().sheets[0].rows.length;
  grid.model.sheets[0].rows[0][0] = "delete row 1";
  grid.model.sheets[0].rows[1][0] = "delete row 2";
  grid.model.sheets[0].rows[2][0] = "keep row";
  grid.selectRow(0); grid.selectRow(1, true); grid.deleteSelected();
  assert(grid.value().sheets[0].rows.length === rowsBeforeDelete - 2 && grid.value().sheets[0].rows[0][0] === "keep row", "Deleting selected rows must remove them and shift remaining rows up");
  const columnsBeforeDelete = Math.max(...grid.value().sheets[0].rows.map(row => row.length));
  grid.model.sheets[0].rows[0][0] = "delete column 1";
  grid.model.sheets[0].rows[0][1] = "delete column 2";
  grid.model.sheets[0].rows[0][2] = "keep column";
  grid.model.sheets[0].columnWidths = { 0: 100, 1: 110, 2: 120 };
  grid.selectColumn(0); grid.selectColumn(1, true); grid.deleteSelected();
  assert(Math.max(...grid.value().sheets[0].rows.map(row => row.length)) === columnsBeforeDelete - 2 && grid.value().sheets[0].rows[0][0] === "keep column" && grid.value().sheets[0].columnWidths[0] === 120, "Deleting selected columns must remove them, shift columns left, and move widths");
  const columnsBeforeCellDelete = Math.max(...grid.value().sheets[0].rows.map(row => row.length));
  grid.model.sheets[0].rows[0][0] = "keep cell";
  grid.model.sheets[0].rows[0][1] = "clear cell";
  grid.selectCell(0, 1); grid.deleteSelected();
  assert(grid.value().sheets[0].rows[0][0] === "keep cell" && grid.value().sheets[0].rows[0][1] === null && Math.max(...grid.value().sheets[0].rows.map(row => row.length)) === columnsBeforeCellDelete, "Deleting selected cells must clear contents without shifting cells");
  editorRoot.querySelector('.sheet-grid thead th[data-column="1"]').click();
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  assert(!grid.selectionActive && !editorRoot.querySelector(".sheet-grid .range-selected"), "Clicking outside the spreadsheet must clear the active selection");
  editorRoot.querySelector('[aria-label="A1"]').click();
  assert(grid.selectionActive, "Clicking a cell must restore spreadsheet selection");
  grid.destroy();
  editorRoot.remove();
  const slideEditor = new PresentationEditor(editorRoot, deck, () => {}, error => editorErrors.push(error), async () => true);
  const slideTitle = editorRoot.querySelector("label input");
  slideTitle.value = "Edited slide"; slideTitle.dispatchEvent(new Event("input"));
  assert(slideEditor.value().slides[0].title === "Edited slide", "Slide editor changes are not serialized");
  slideEditor.destroy();
  assert(!editorErrors.length && !editorRoot.children.length, "Productivity editor error handling or teardown failed");
  const pdfExport = await exportDocument(`<h1>PDF export proof</h1><p>Café <b>bold</b></p><ol><li>First</li><li>Second</li></ol>${"<p>A readable paragraph on another page.</p>".repeat(90)}`, "Proof", "pdf");
  assert(pdfExport.type === "application/pdf" && (await pdfExport.slice(0, 5).text()) === "%PDF-", "PDF export is not a PDF file");
  const pdfAPI = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.mjs");
  pdfAPI.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.mjs";
  const pdfTask = pdfAPI.getDocument({ data: new Uint8Array(await pdfExport.arrayBuffer()) });
  try {
    const pdfDocument = await pdfTask.promise;
    assert(pdfDocument.numPages > 1, "PDF export must paginate long documents");
    const firstPage = await pdfDocument.getPage(1);
    const text = (await firstPage.getTextContent()).items.map(item => item.str).join(" ");
    assert(text.includes("PDF export proof") && text.includes("Café") && text.includes("First"), "PDF exported text is not readable/searchable");
  } finally { await pdfTask.destroy(); }
  const slidePDF = await exportPresentation(newPresentation(), "pdf", "Slide PDF");
  const slideTask = pdfAPI.getDocument({ data: new Uint8Array(await slidePDF.arrayBuffer()) });
  try { assert((await slideTask.promise).numPages === 1, "Presentation PDF should have one page per slide"); }
  finally { await slideTask.destroy(); }
  let slideOverflowRejected = false;
  try { await exportPresentation({ ...newPresentation(), slides: [{ title: "W".repeat(160), body: "W".repeat(1600), notes: "" }] }, "pdf"); } catch { slideOverflowRejected = true; }
  assert(slideOverflowRejected, "Slide PDF overflow must be rejected instead of creating unintended extra pages");
  assert((await exportWorkbook(workbook, "pdf")).type === "application/pdf", "Workbook PDF export failed");
  const greekPDF = await exportDocument("<p>Καλημέρα — hello</p>", "Unicode", "pdf");
  assert(greekPDF.type === "application/pdf", "Supported PDF Unicode text must remain exportable");
  let missingGlyphRejected = false;
  try { await exportDocument("<p>日本語 😀</p>", "Unicode", "pdf"); } catch (error) { missingGlyphRejected = error.message.includes("could not preserve character"); }
  assert(missingGlyphRejected, "PDF export must reject text missing from the generated PDF");
  for (const produce of [
    () => exportWorkbook({ version: 1, kind: "spreadsheet", sheets: [{ name: "Sheet", rows: [["日本語"]] }] }, "pdf"),
    () => exportPresentation({ version: 1, kind: "presentation", theme: "sage", slides: [{ title: "日本語", body: "", notes: "" }] }, "pdf"),
  ]) {
    let rejected = false;
    try { await produce(); } catch (error) { rejected = error.message.includes("could not preserve character"); }
    assert(rejected, "Workbook and presentation PDFs must reject missing characters");
  }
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
  const generatedPDF = new File([pdfExport], "generated.pdf");
  const generatedCopy = pdfBlob(await readPDF(generatedPDF));
  assert([...new Uint8Array(await generatedCopy.arrayBuffer())].join() === [...new Uint8Array(await generatedPDF.arrayBuffer())].join(), "A generated PDF must survive import and export byte-for-byte");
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
  let cleaned = false;
  const failingPreview = new PDFPreview(canvas, link, controls, async () => ({
    getDocument: () => ({ destroy: async () => {}, promise: Promise.resolve({
      numPages: 2,
      getPage: async number => ({
        getViewport: ({ scale }) => ({ width: number === 2 ? 0 : 100 * scale, height: 150 * scale }),
        render: () => ({ promise: Promise.resolve() }),
        cleanup: () => { if (number === 2) cleaned = true; },
      }),
    }) }),
  }));
  failingPreview.show(pdfContent);
  await failingPreview.ready;
  await failingPreview.turn(1);
  assert(cleaned && canvas.width === 0 && controls.label.textContent === "Page 2 of 2" && controls.status.textContent.includes("invalid dimensions"), "PDF preview must not display a stale page after a rendering failure");
  failingPreview.clear();
  const narrowPreview = new PDFPreview(canvas, link, controls, async () => ({
    getDocument: () => ({ destroy: async () => {}, promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({
        getViewport: ({ scale }) => ({ width: 100000 * scale, height: 10 * scale }),
        render: () => ({ promise: Promise.resolve() }),
        cleanup: () => {},
      }),
    }) }),
  }));
  narrowPreview.show(pdfContent);
  await narrowPreview.ready;
  assert(canvas.width <= 8192 && canvas.width > 0, "PDF preview must bound each canvas dimension");
  narrowPreview.clear();
  const passwordPreview = new PDFPreview(canvas, link, controls, async () => ({
    getDocument: () => {
      let reject;
      const task = { promise: new Promise((_resolve, fail) => { reject = fail; }), destroy: async () => { reject(new Error("Password required")); } };
      queueMicrotask(() => task.onPassword());
      return task;
    },
  }));
  passwordPreview.show(pdfContent);
  await passwordPreview.ready;
  assert(controls.status.textContent.includes("requires a password"), "PDF password guidance must not be overwritten by the preview failure");
  passwordPreview.clear();

  const originalFetch = window.fetch;
  const originalAuth = window.AppAuth;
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
  let sharedSession = client.session;
  window.AppAuth = {
    async session(force = false) {
      if (force) {
        refreshing++;
        sharedSession = { ...sharedSession, access_token: "refreshed" };
      }
      return sharedSession;
    },
    async logout() { sharedSession = null; },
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
    if (parsed.pathname.endsWith("/folio_entries") && options.method === "PATCH") {
      const expected = Number(parsed.searchParams.get("revision").replace("eq.", ""));
      return Response.json(expected === revision ? [{
        id: "entry",
        revision: ++revision,
        ...JSON.parse(options.body)
      }] : []);
    }
    if (parsed.pathname.endsWith("/folio_entries") && options.method === "DELETE") return Response.json([]);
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
    window.AppAuth = originalAuth;
    Object.assign(config, originalConfig);
    if (savedSession === null) sessionStorage.removeItem("folio.session.v1");
    else sessionStorage.setItem("folio.session.v1", savedSession);
  }
  return "Folio document/workbook/presentation format round trips, formulas, native backups, editor validation, PDF pagination, ODT limits, sanitization, previews, revision conflicts, auth, and logout passed";
}
