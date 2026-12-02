import assert from 'node:assert/strict';
import auth from '../../api/auth.js';
import admin from '../../api/auth-admin.js';

Object.assign(process.env, {
  SUPABASE_URL: 'https://database.test', SUPABASE_PUBLIC_KEY: 'public-test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-test', SSO_COOKIE_KEY: 'ab'.repeat(32),
  SSO_ORIGIN: 'https://apps.test',
});
const id = '00000000-0000-0000-0000-000000000001';
const target = '00000000-0000-0000-0000-000000000002';
let administrator = true;
let disabled = false;
let operationError = null;
const calls = [];
const previousFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://database.test');
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ path: parsed.pathname, body, method: options.method });
  if (parsed.pathname.endsWith('/app_auth_attempt')) return Response.json(true);
  if (parsed.pathname === '/auth/v1/token') return Response.json({
    access_token: 'access-test', refresh_token: 'refresh-test', expires_in: 3600, user: { id },
  });
  if (parsed.pathname === '/rest/v1/app_accounts') return Response.json([{
    id, username: 'Admin', display_name: '', photo_url: '', is_admin: administrator, disabled,
  }]);
  if (parsed.pathname === '/rest/v1/app_permissions') return Response.json([]);
  if (parsed.pathname === '/rest/v1/rpc/app_admin_manage') {
    assert.equal(body.actor, id, 'The actor must come from the verified session, never the request');
    if (operationError) return Response.json(operationError, { status: 400 });
    return Response.json(body.operation === 'list' ? { users: [], spaces: [], audit: [] } : { ok: true });
  }
  if (parsed.pathname === '/auth/v1/admin/users' && options.method === 'POST') {
    assert.deepEqual(body.app_metadata, { universal_account: true }, 'Creation must ignore privilege injection');
    return Response.json({ id: target });
  }
  if (parsed.pathname === `/auth/v1/admin/users/${target}` && options.method === 'PUT') {
    assert.deepEqual(body, { password: 'new-password' });
    return Response.json({ id: target });
  }
  throw new Error(`Unexpected admin upstream: ${parsed.pathname}`);
};
async function call(handler, body, { cookie, origin = 'https://apps.test', method = body ? 'POST' : 'GET' } = {}) {
  const response = {
    headers: {}, code: 0, data: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
  await handler({ method, body, headers: { cookie, origin, 'content-type': 'application/json' } }, response);
  assert.equal(response.headers['cache-control'], 'no-store');
  return response;
}
try {
  const login = await call(auth, { action: 'login', username: 'Admin', password: 'test-password' });
  assert.equal(login.code, 200);
  const cookie = login.headers['set-cookie'].split(';')[0];
  assert.equal((await call(admin)).code, 401);
  assert.equal((await call(admin, { action: 'delete', id: target }, { cookie, origin: 'https://bad.test' })).code, 403);
  assert.equal((await call(admin, null, { cookie, method: 'DELETE' })).code, 405);
  administrator = false;
  const before = calls.length;
  assert.equal((await call(admin, { action: 'update', id: target, changes: { is_admin: true }, actor: id }, { cookie })).code, 403);
  assert(!calls.slice(before).some(call => call.path.includes('app_admin_manage')), 'Ordinary users must never reach management RPCs');
  administrator = true;
  disabled = true;
  assert.equal((await call(admin, null, { cookie })).code, 403);
  assert.equal((await call(auth, null, { cookie })).code, 403, 'Disabled accounts cannot restore a shared session');
  disabled = false;
  assert.equal((await call(admin, null, { cookie })).code, 200);
  assert.equal((await call(admin, { action: 'create', username: 'NewUser', password: 'short' }, { cookie })).code, 400);
  assert.equal((await call(admin, { action: 'create', username: 'NewUser', password: 'test-password', is_admin: true }, { cookie })).code, 201);
  assert.equal((await call(admin, { action: 'update', id: target, actor: target, changes: { permissions: { people: false } } }, { cookie })).code, 200);
  assert.equal((await call(admin, { action: 'update', id: 'invalid', changes: {} }, { cookie })).code, 400);
  assert.equal((await call(admin, { action: 'delete', id: target }, { cookie })).code, 400);
  assert.equal((await call(admin, { action: 'delete', id: target, confirm: 'DELETE' }, { cookie })).code, 200);
  assert.equal((await call(admin, { action: 'password', id: target, password: 'new-password' }, { cookie })).code, 200);
  operationError = { code: 'P0001', message: 'Keep at least one enabled SSO administrator.' };
  const denied = await call(admin, { action: 'update', id, changes: { is_admin: false } }, { cookie });
  assert.equal(denied.code, 400);
  assert.match(denied.data.error, /at least one/);
  assert(!JSON.stringify(denied).includes('service-test'));
} finally {
  globalThis.fetch = previousFetch;
}
console.log('Administrator API authorization, CSRF, disabled accounts, CRUD validation and trusted actors passed.');
