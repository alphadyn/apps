const SUPABASE_URL = 'https://vftmcftccahjlxbxcnsf.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_I8I-cRDhS60UoUgCvVvwnQ_MyKI9u14';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).send('Method not allowed');
  }
  const url = new URL(request.url, 'https://ai-orcin-eta-15.vercel.app');
  const token = String(request.query?.token || url.searchParams.get('token') || '');
  if (!UUID.test(token)) return response.status(404).send('Download link not found');
  try {
    const result = await fetch(`${SUPABASE_URL}/rest/v1/rpc/folio_download_file`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ link_token: token })
    });
    if (!result.ok) return response.status(502).send('Could not load the shared file');
    const [entry] = await result.json();
    if (!entry) return response.status(404).send('Download link not found');

    let bytes, extension = '';
    if (['file', 'image', 'pdf', 'iwork'].includes(entry.kind)) {
      const match = /^data:[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+;base64,([A-Za-z0-9+/]*={0,2})$/i.exec(entry.content);
      if (!match) return response.status(500).send('Stored file is invalid');
      bytes = Buffer.from(match[1], 'base64');
    } else {
      bytes = Buffer.from(entry.content, 'utf8');
      extension = { document: '.html', spreadsheet: '.folio.json', presentation: '.folio.json', svg: '.svg', text: '.txt' }[entry.kind];
      if (!extension) return response.status(500).send('Unsupported file type');
    }
    let name = String(entry.title || 'download').replace(/[/\\\u0000-\u001f\u007f]/g, '_');
    if (extension && !name.toLowerCase().endsWith(extension)) name += extension;
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Content-Disposition', `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.status(200);
    for (let offset = 0; offset < bytes.length; offset += 64 * 1024) {
      response.write(bytes.subarray(offset, offset + 64 * 1024));
    }
    return response.end();
  } catch (error) {
    console.error('Folio download failed:', error);
    return response.status(503).send('Folio downloads are temporarily unavailable');
  }
}
