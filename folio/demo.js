const design = (title, background, ink, subtitle) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560" viewBox="0 0 800 560"><rect width="800" height="560" fill="${background}"/><circle cx="650" cy="90" r="220" fill="${ink}" opacity=".08"/><circle cx="720" cy="450" r="160" fill="${ink}" opacity=".08"/><path d="M470 430L560 250l85 180z" fill="${ink}" opacity=".16"/><text x="65" y="80" fill="${ink}" font-family="sans-serif" font-size="16" letter-spacing="5">STUDIO NORTH / 2026</text><text x="60" y="260" fill="${ink}" font-family="Georgia,serif" font-size="78">${title}</text><text x="65" y="315" fill="${ink}" font-family="sans-serif" font-size="19" letter-spacing="2">${subtitle}</text><path d="M65 460h80" stroke="${ink}" stroke-width="3"/><text x="65" y="500" fill="${ink}" font-family="sans-serif" font-size="12" letter-spacing="3">LESS, BUT BETTER.</text></svg>`;

export function demoEntries() {
  const now = Date.now();
  const entry = (id, title, kind, content, status = "draft", parent_id = null, hours = 0) => ({
    id,
    space_id: "demo",
    title,
    kind,
    content,
    status,
    parent_id,
    description: "",
    revision: 1,
    updated_at: new Date(now - hours * 3600000).toISOString(),
  });
  return [
    entry("brand", "Brand & identity", "folder", "", "draft", null, 2),
    entry("guide", "A guide to good work", "document", "<h1>A guide to good work</h1><p>Thoughtful work starts with a little room to think.</p><h2>Our shared principles</h2><p>Make it clear. Keep it human. Leave things better than you found them.</p><ul><li>Start with the right questions.</li><li>Share early and often.</li><li>Make space for a different perspective.</li></ul><h2>A place for everything</h2><p>Use your desktop to collect ideas, organize documents into folders, and bring designs to life. When something is ready, move it from Draft to In review, then Published.</p>", "published", null, 1),
    entry("budget", "Launch budget", "spreadsheet", JSON.stringify({ version: 1, kind: "spreadsheet", sheets: [{ name: "Budget", rows: [["Item", "Budget", "Spent"], ["Design", 1200, 900], ["Content", 800, 600], ["Total", { formula: "SUM(B2:B3)" }, { formula: "SUM(C2:C3)" }]] }] }), "draft", null, 2),
    entry("pitch", "A fresh perspective", "presentation", JSON.stringify({ version: 1, kind: "presentation", theme: "sage", slides: [{ title: "A fresh perspective", body: "Thoughtful work.\nShared possibilities.", notes: "Welcome the team and introduce the direction." }, { title: "What comes next", body: "1. Share early\n2. Gather feedback\n3. Make something meaningful", notes: "Leave time for questions." }] }), "review", null, 4),
    entry("design1", "Less, but better", "svg", design("Less, but better.", "#dce5ca", "#36523e", "A NEW PERSPECTIVE ON EVERYDAY WORK"), "review", null, 3),
    entry("notes", "Monday notes.txt", "text", "MONDAY / A FRESH START\n\nA few things on our minds:\n\n— Refine the direction for the spring launch\n— Share the first draft of the brand story\n— Make time for a little experimentation\n\nNext steps\n[ ] Review design concepts together\n[ ] Gather feedback from the team\n[ ] Publish the updated welcome guide\n", "draft", null, 5),
    entry("launch", "Spring launch", "folder", "", "draft", null, 6),
    entry("story", "Our story", "document", "<h1>Small details.<br>Lasting impressions.</h1><p>We are an independent studio building things with purpose. We believe great ideas don't need to be complicated. They need care, clarity, and a little courage.</p><h2>What we're here for</h2><p>To help people find a simpler, more meaningful way to work together.</p>", "review", null, 7),
    entry("design2", "Room to grow", "svg", design("Room to grow.", "#e7d5c1", "#765841", "GOOD THINGS TAKE A LITTLE SPACE"), "draft", null, 8),
    entry("readme", "Start here.txt", "text", "Welcome to your shared creative space.\n\n1. Open a document, spreadsheet, or presentation to edit it.\n2. Save changes when you're ready, or choose an export format.\n3. Organize work with folders.\n4. Open Content manager to review your publishing pipeline.\n\nThis is a local demo. Log in to save work to a shared space.\n\nImport Word/OpenDocument/RTF/Markdown documents, Excel/OpenDocument/CSV workbooks, PowerPoint/OpenDocument slides, PDFs, PNG, JPEG, and SVG. Conversions are basic: keep your originals. See the format guide in README.md for compatibility limits.\n", "published", null, 9),
    entry("voice", "Voice & tone", "document", "<h1>Write like a human.</h1><p>Be warm, direct, and thoughtful. Choose the simplest word that says what you mean.</p>", "draft", "brand", 10),
  ];
}
