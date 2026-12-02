import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import handler, { usernameIdentity } from '../../api/auth.js';

Object.assign(process.env, {
  SUPABASE_URL: 'https://database.test', SUPABASE_PUBLIC_KEY: 'public-test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-test', SSO_COOKIE_KEY: 'ab'.repeat(32),
  SSO_ORIGIN: 'https://apps.test',
});
let profile = { id: 'user-a', username: 'Alice123', display_name: 'Alice', photo_url: '' };
let upstreamMode = '';
const calls = [];
const originalFetch = globalThis.fetch;
const originalNow = Date.now;
globalThis.fetch = async (url, options) => {
  const parsed = new URL(url);
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ parsed, options, body });
  assert.equal(parsed.origin, 'https://database.test', 'Tests must never access a live backend');
  if (parsed.pathname.endsWith('/app_auth_attempt')) return Response.json(upstreamMode !== 'limited');
  if (parsed.pathname === '/auth/v1/admin/users') {
    assert.equal(body.email_confirm, true);
    assert.deepEqual(body.app_metadata, { universal_account: true });
    assert.equal(options.headers.apikey, 'service-test');
    return upstreamMode === 'duplicate' ? Response.json({ error_code: 'email_exists' }, { status: 422 }) : Response.json({ id: 'user-a' });
  }
  if (parsed.pathname === '/auth/v1/token') {
    assert.equal(options.headers.apikey, 'public-test');
    if (upstreamMode === 'invalid') return Response.json({ error: 'invalid_grant' }, { status: 400 });
    if (parsed.searchParams.get('grant_type') === 'password') {
      assert.equal(body.email, usernameIdentity(profile.username));
      assert.equal(body.password, 'test-password');
    } else assert.equal(body.refresh_token, 'refresh-secret');
    return Response.json({
      access_token: 'access-test', refresh_token: 'refresh-secret', expires_in: 3600,
      user: { id: 'user-a', app_metadata: { universal_account: true } },
    });
  }
  if (parsed.pathname === '/rest/v1/app_accounts') {
    assert.equal(options.headers.apikey, 'service-test');
    assert.equal(parsed.searchParams.get('id'), 'eq.user-a', 'Profile writes must use the authenticated ID');
    if (options.method === 'PATCH') {
      assert.deepEqual(Object.keys(body).sort(), ['display_name', 'photo_url']);
      profile = { ...profile, ...body };
    }
    return Response.json(upstreamMode === 'unmigrated' ? [] : [profile]);
  }
  if (parsed.pathname === '/rest/v1/app_permissions') return Response.json([]);
  if (parsed.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
  throw new Error(`Unexpected upstream request: ${url}`);
};
async function call(body, { cookie, origin = 'https://apps.test', method = body ? 'POST' : 'GET' } = {}) {
  const response = {
    headers: {}, code: 0, data: undefined,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
  await handler({ method, headers: { origin, 'content-type': 'application/json', cookie, 'x-real-ip': '192.0.2.1' }, body }, response);
  assert.equal(response.headers['cache-control'], 'no-store');
  return response;
}
try {
  assert.equal(usernameIdentity('ABC'), usernameIdentity('abc'));
  assert.equal(usernameIdentity('A'.repeat(20000)).length, 85);
  for (const invalid of ['', 'ab', 'ab_', 'abc@example.com', 'abc def', 'a-b', '\u00e9ab', null]) {
    assert.throws(() => usernameIdentity(invalid));
  }
  assert.equal((await call()).data, null);
  const beforeCsrf = calls.length;
  assert.equal((await call({ action: 'signup' }, { origin: 'https://attacker.test' })).code, 403);
  assert.equal(calls.length, beforeCsrf);
  assert.equal((await call({}, { method: 'DELETE' })).code, 405);
  assert.equal((await call('{')).code, 400);
  assert.equal((await call({ action: 'login', username: 'ab', password: 'test-password' })).code, 400);
  assert.equal((await call({ action: 'login', username: 'Alice123', password: 'short' })).code, 400);
  assert.equal((await call({ action: 'login', username: 'A'.repeat(1024 * 1024), password: 'test-password' })).code, 413);
  upstreamMode = 'limited';
  assert.equal((await call({ action: 'login', username: 'Alice123', password: 'test-password' })).code, 429);
  upstreamMode = 'duplicate';
  assert.equal((await call({ action: 'signup', username: 'Alice123', password: 'test-password' })).code, 409);
  upstreamMode = 'invalid';
  assert.equal((await call({ action: 'login', username: 'Alice123', password: 'test-password' })).code, 401);
  upstreamMode = '';
  const shortProfile = profile;
  profile = { ...profile, username: 'A'.repeat(10000) };
  const longSignup = await call({ action: 'signup', username: profile.username, password: 'test-password' });
  assert.equal(longSignup.code, 200);
  assert.equal(longSignup.data.profile.username.length, 10000, 'Signup must not truncate long usernames');
  profile = shortProfile;
  const signup = await call({ action: 'signup', username: 'Alice123', password: 'test-password' });
  assert.equal(signup.code, 200);
  assert.equal(signup.data.profile.username, 'Alice123');
  assert(!JSON.stringify(signup.data).includes('refresh-secret'));
  assert(!JSON.stringify(signup.data).includes('service-test'));
  const cookieHeader = signup.headers['set-cookie'];
  for (const flag of ['__Host-', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert(cookieHeader.includes(flag));
  assert(!cookieHeader.includes('Domain=') && !cookieHeader.includes('Expires=') && !cookieHeader.includes('Max-Age='));
  assert(!cookieHeader.includes('refresh-secret'));
  const cookie = cookieHeader.split(';')[0];
  assert.equal((await call(null, { cookie })).data.user.id, 'user-a');
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: '', id: 'victim' }, { cookie })).data.profile.display_name, 'Bob');
  assert.equal((await call({ action: 'profile', display_name: 'A'.repeat(81), photo_url: '' }, { cookie })).code, 400);
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: 'data:image/svg+xml;base64,PHN2Zz4=' }, { cookie })).code, 400);
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: 'data:image/png;base64,PHNjcmlwdD4=' }, { cookie })).code, 400);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: png }, { cookie })).data.profile.photo_url, png);
  const boundaryPhoto = Buffer.alloc(250 * 1024);
  Buffer.from(png.split(',')[1], 'base64').copy(boundaryPhoto);
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: `data:image/png;base64,${boundaryPhoto.toString('base64')}` }, { cookie })).code, 200);
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: `data:image/png;base64,${Buffer.concat([boundaryPhoto, Buffer.alloc(1)]).toString('base64')}` }, { cookie })).code, 400);
  assert.equal((await call({ action: 'profile', display_name: 'Bob', photo_url: '' }, { cookie })).data.profile.photo_url, '');
  const logout = await call({ action: 'logout' }, { cookie });
  assert.equal(logout.code, 200);
  assert(logout.headers['set-cookie'].includes('Max-Age=0'));
  assert.equal((await call(null, { cookie: `${cookie}tampered` })).code, 401);
  upstreamMode = 'unmigrated';
  assert.equal((await call(null, { cookie })).code, 403);
  upstreamMode = '';
  Date.now = () => originalNow() + 8 * 60 * 60 * 1000 - 30000;
  const almostExpired = await call(null, { cookie });
  assert(almostExpired.data.expires_at * 1000 < Date.now() + 31000, 'Access caching must not extend the session deadline');
  Date.now = () => originalNow() + 9 * 60 * 60 * 1000;
  assert.equal((await call(null, { cookie })).code, 401);
  Date.now = originalNow;
  delete process.env.SSO_COOKIE_KEY;
  assert.equal((await call()).code, 503);
} finally {
  globalThis.fetch = originalFetch;
  Date.now = originalNow;
}

// Exercise the actual browser client without storing credentials or making requests.
const clientSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const requests = [];
const messages = [];
let reloads = 0;
let clientSession = { access_token: 'browser-token', expires_at: Date.now() / 1000 + 300,
  user: { id: 'user-a' }, profile: { username: 'Alice123' } };
const context = {
  URL, Date, Set, console, CustomEvent: class {},
  document: { currentScript: { src: 'https://apps.test/auth/client.js' }, addEventListener() {} },
  location: { pathname: '/folio/', search: '', hash: '', href: 'https://apps.test/folio/', reload() { reloads++; }, assign(url) { this.destination = url; } },
  navigator: { locks: { request: async (_name, operation) => operation() } },
  BroadcastChannel: class { postMessage(message) { messages.push(message); } addEventListener() {} },
  fetch: async (url, options) => {
    requests.push({ url: String(url), options });
    const body = options.body ? JSON.parse(options.body) : null;
    return Response.json(body?.action === 'logout' ? null : clientSession);
  },
};
context.window = context;
context.addEventListener = () => {};
vm.runInNewContext(clientSource, context);
await Promise.all([context.AppAuth.session(), context.AppAuth.session()]);
assert.equal(requests.length, 1, 'Concurrent restores should share one request');
await context.AppAuth.session();
assert.equal(requests.length, 1, 'Access tokens should be cached only in memory');
await context.AppAuth.login('Alice123', 'test-password');
assert.equal(messages.length, 1, 'Login must notify other tabs');
assert.equal(requests[1].options.credentials, 'same-origin');
assert.equal(requests[1].options.cache, 'no-store');
assert.equal(requests[1].url, 'https://apps.test/api/auth');
context.AppAuth.open('signup');
const redirect = new URL(context.location.destination);
assert.equal(redirect.searchParams.get('return'), '/folio/');
assert.equal(redirect.searchParams.get('mode'), 'signup');
await context.AppAuth.logout();
assert.equal(context.AppAuth.current, null);
assert.equal(reloads, 1, 'Logout must clear private state in the current app');
await assert.rejects(() => context.AppAuth.session(), /Reload/, 'An invalidated app must not reuse a new account before its private state is cleared');

// A refreshed cookie belonging to another user must never authorize an old
// app's in-flight save, even if a beforeunload prompt delays the reload.
clientSession = { ...clientSession, user: { id: 'user-a' } };
vm.runInNewContext(clientSource, context);
await context.AppAuth.session();
clientSession = { ...clientSession, user: { id: 'user-b' } };
await assert.rejects(() => context.AppAuth.session(true), /account changed/);
assert.equal(context.AppAuth.current, null);
await assert.rejects(() => context.AppAuth.session(), /Reload/);

let deniedContent = [];
context.document.createElement = tag => ({ tag });
context.document.body = { replaceChildren: (...elements) => { deniedContent = elements; } };
clientSession = { ...clientSession, profile: { username: 'Alice123', permissions: { folio: false } } };
vm.runInNewContext(clientSource, context);
await assert.rejects(() => context.AppAuth.session(), /disabled access/);
assert.equal(context.AppAuth.current, null);
assert.match(deniedContent[0].textContent, /administrator has disabled/);
assert.equal(deniedContent[1].href, 'https://apps.test/');
await assert.rejects(() => context.AppAuth.session(), /Reload/);
context.location.pathname = '/auth/admin.html';
vm.runInNewContext(clientSource, context);
await context.AppAuth.admin({ action: 'list' });
assert.equal(requests.at(-1).url, 'https://apps.test/api/auth-admin');
assert.equal(requests.at(-1).options.credentials, 'same-origin');
assert.equal(requests.at(-1).options.cache, 'no-store');

const previousWindow = globalThis.window;
const previousStorage = globalThis.sessionStorage;
const storage = new Map([['folio.session.v1', 'legacy-credentials']]);
let adapterSession = { access_token: 'adapter-token', user: { id: 'shared-user' }, profile: { username: 'Alice123' } };
const adapterCalls = [];
globalThis.window = { AppAuth: {
  config: { url: 'https://adapter.test', key: 'public-test' },
  session: async () => adapterSession,
  login: async (username, password) => {
    assert.equal(username, 'Alice123'); assert.equal(password, 'test-password');
    return adapterSession;
  },
  signup: async () => adapterSession,
  logout: async () => { adapterSession = null; },
} };
globalThis.sessionStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
globalThis.fetch = async (url, options) => {
  adapterCalls.push({ url: String(url), options });
  assert.equal(new URL(url).origin, 'https://adapter.test');
  assert.equal(options.headers.Authorization, 'Bearer adapter-token');
  return Response.json(String(url).includes('/rpc/save_weight_tracker_journal') ? 1 : []);
};
try {
  const { Client } = await import('../../folio/client.js');
  const { JournalServer } = await import('../../weight-tracker/server.js');
  const folio = new Client();
  await folio.restore();
  assert.equal(folio.session.user.id, 'shared-user');
  assert.equal(storage.has('folio.session.v1'), false, 'Folio must discard app-local legacy credentials');
  await folio.login('Alice123', 'test-password');
  await folio.request('/rest/v1/folio_spaces');
  assert(!adapterCalls.some(call => call.url.includes('/auth/v1/')), 'Folio must not authenticate independently');
  const journal = new JournalServer(window.AppAuth.config);
  assert.equal((await journal.restore()).user.id, 'shared-user', 'Journal identity must restore without an account password');
  assert.equal(await journal.load(), null);
  assert(adapterCalls.at(-1).url.includes('user_id=eq.shared-user'));
  assert.equal(await journal.save({ format: 'encrypted-test' }, null), 1);
  await journal.signOut();
  assert.equal(journal.session, null);
  assert.equal(adapterSession, null);
  await assert.rejects(() => folio.request('/rest/v1/folio_spaces'), /log in/);
} finally {
  globalThis.window = previousWindow;
  globalThis.sessionStorage = previousStorage;
  globalThis.fetch = originalFetch;
}

const root = new URL('../../', import.meta.url);
const accountApps = new Set(['experiences', 'folio', 'people', 'pulse', 'weight-tracker']);
for (const directory of readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))) {
  let html;
  try { html = readFileSync(new URL(`${directory.name}/index.html`, root), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') continue; throw error; }
  if (directory.name === 'auth') continue;
  const integrated = accountApps.has(directory.name);
  assert.equal(html.includes('src="../auth/client.js"'), integrated, `${directory.name}: only existing account apps may load shared identity`);
  assert.equal(html.includes('src="../auth/widget.js"'), integrated, `${directory.name}: only existing account apps may show shared sign-in`);
}
for (const app of ['nexus', 'signal']) {
  for (const file of ['app.js', 'supabase-config.js']) {
    assert(!readFileSync(new URL(`${app}/${file}`, root), 'utf8').includes('AppAuth'), `${app} must work without the account SDK`);
  }
}
assert(readFileSync(new URL('../../index.html', import.meta.url), 'utf8').includes('src="auth/widget.js"'));
console.log('Shared auth API, username boundaries, CSRF, cookie integrity, expiry, profile/photo validation, rate limits, browser caching, cross-app entry points and logout passed.');
await import('./check-admin.mjs');
