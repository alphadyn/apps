import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/auth.js';
import adminHandler from '../../api/auth-admin.js';

const admin = '00000000-0000-0000-0000-000000000001';
const user = '00000000-0000-0000-0000-000000000002';
const otherAdmin = '00000000-0000-0000-0000-000000000003';
const origin = 'https://example.test';

test('administrator persona sessions enforce authorization and restore the original account', async () => {
  Object.assign(process.env, {
    SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'service',
    SUPABASE_PUBLIC_KEY: 'public', SSO_COOKIE_KEY: 'a'.repeat(64), SSO_ORIGIN: origin,
  });
  const accounts = {
    [admin]: { id: admin, username: 'admin', display_name: 'Admin', photo_url: '', is_admin: true, disabled: false },
    [user]: { id: user, username: 'user', display_name: 'User', photo_url: '', is_admin: false, disabled: false },
    [otherAdmin]: { id: otherAdmin, username: 'other', display_name: 'Other', photo_url: '', is_admin: true, disabled: false },
  };
  const refresh = new Map();
  const audit = [];
  const revoked = [];
  let serial = 0;
  let target;
  const issue = id => {
    const token = `refresh-${++serial}`;
    refresh.set(token, id);
    return { access_token: `access-${id}`, refresh_token: token, expires_in: 3600, user: { id, app_metadata: {} } };
  };
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname;
    const body = options.body ? JSON.parse(options.body) : {};
    if (path === '/rest/v1/rpc/app_auth_attempt') return json(true);
    if (path === '/rest/v1/rpc/app_resolve_login') return json(null);
    if (path === '/auth/v1/token') {
      if (new URL(url).searchParams.get('grant_type') === 'password') return json(issue(body.password === 'admin-pass' ? admin : user));
      const id = refresh.get(body.refresh_token);
      if (!id) return json({ error: 'expired' }, 400);
      refresh.delete(body.refresh_token);
      return json(issue(id));
    }
    if (path === '/rest/v1/app_accounts') {
      const id = new URL(url).searchParams.get('id').slice(3);
      return json(accounts[id] ? [accounts[id]] : []);
    }
    if (path === '/rest/v1/app_permissions') return json([]);
    if (path === '/rest/v1/rpc/app_admin_manage') {
      const actor = accounts[body.actor];
      const selected = accounts[body.target];
      if (!actor?.is_admin || actor.disabled) return json({ code: '42501', message: 'Administrator required' }, 403);
      if (body.operation === 'list') return json({ users: Object.values(accounts), spaces: [], audit });
      if (body.operation === 'impersonate') {
        if (!selected || selected.disabled || selected.is_admin) return json({ code: '42501', message: 'Choose an enabled regular user.' }, 403);
        audit.push({ actor_id: body.actor, target_id: body.target, action: body.operation });
        return json({ ok: true });
      }
    }
    if (path.startsWith('/auth/v1/admin/users/')) {
      target = path.split('/').pop();
      return json({ id: target, email: `${target}@accounts.invalid` });
    }
    if (path === '/auth/v1/admin/generate_link') return json({ hashed_token: 'one-time-hash' });
    if (path === '/auth/v1/verify') return json(issue(target));
    if (path === '/auth/v1/logout') {
      revoked.push(options.headers.Authorization);
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  let credential = '';
  let pages = false;
  async function request(action, body, requestOrigin = origin) {
    const headers = { origin: pages ? 'https://alphadyn.github.io' : requestOrigin, 'content-type': 'application/json' };
    if (pages) headers['x-alphadyn-session'] = credential || '-';
    else if (credential) headers.cookie = `__Host-alphadyn_session=${credential}`;
    const req = { method: body ? 'POST' : 'GET', headers, body };
    const res = {
      headers: {}, setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.code = code; return this; },
      json(value) { this.data = value; return this; },
      end() { return this; },
    };
    await action(req, res);
    if (res.headers['Set-Cookie']) credential = res.headers['Set-Cookie'].split(';')[0].split('=')[1];
    if ('X-Alphadyn-Session' in res.headers) credential = res.headers['X-Alphadyn-Session'];
    return res;
  }
  try {
    let response = await request(handler, { action: 'login', username: 'user', password: 'user-pass' });
    assert.equal(response.data.user.id, user);
    response = await request(handler, { action: 'impersonate', id: admin });
    assert.equal(response.code, 403);
    assert.equal(audit.length, 0);

    await request(handler, { action: 'login', username: 'admin', password: 'admin-pass' });
    response = await request(handler, { action: 'impersonate', id: user }, 'https://evil.test');
    assert.equal(response.code, 403);
    response = await request(handler, { action: 'impersonate', id: otherAdmin });
    assert.equal(response.code, 403);
    accounts[user].disabled = true;
    response = await request(handler, { action: 'impersonate', id: user });
    assert.equal(response.code, 403);
    accounts[user].disabled = false;
    response = await request(handler, { action: 'impersonate', id: user });
    assert.equal(response.code, 200);
    assert.equal(response.data.user.id, user);
    assert.equal(response.data.impersonating, true);
    assert.deepEqual(audit[0], { actor_id: admin, target_id: user, action: 'impersonate' });
    response = await request(handler);
    assert.equal(response.data.user.id, user);
    assert.equal(response.data.impersonating, true);
    response = await request(adminHandler);
    assert.equal(response.code, 403);
    response = await request(handler, { action: 'impersonate', id: otherAdmin });
    assert.equal(response.code, 403);
    response = await request(handler, { action: 'return_admin' });
    assert.equal(response.data.user.id, admin);
    assert.equal(response.data.impersonating, false);
    assert.ok(revoked.includes(`Bearer access-${user}`));

    await request(handler, { action: 'impersonate', id: user });
    accounts[user].disabled = true;
    response = await request(handler);
    assert.equal(response.data.user.id, admin);
    assert.equal(response.data.impersonating, false);
    accounts[user].disabled = false;
    await request(handler, { action: 'impersonate', id: user });
    accounts[user].is_admin = true;
    response = await request(handler);
    assert.equal(response.data.user.id, admin);
    accounts[user].is_admin = false;
    await request(handler, { action: 'impersonate', id: user });
    accounts[admin].is_admin = false;
    response = await request(handler);
    assert.equal(response.data.user.id, admin);
    assert.equal(response.data.impersonating, false);
    accounts[admin].is_admin = true;
    await request(handler, { action: 'impersonate', id: user });
    response = await request(handler, { action: 'logout' });
    assert.equal(response.data, null);
    assert.equal(credential, '');
    assert.ok(revoked.includes(`Bearer access-${admin}`));

    pages = true;
    await request(handler, { action: 'login', username: 'admin', password: 'admin-pass' });
    response = await request(handler, { action: 'impersonate', id: user });
    assert.equal(response.data.impersonating, true);
    response = await request(handler, { action: 'return_admin' });
    assert.equal(response.data.user.id, admin);
    await request(handler, { action: 'impersonate', id: user });
    for (const [token, id] of refresh) if (id === user) refresh.delete(token);
    response = await request(handler, { action: 'return_admin' });
    assert.equal(response.data.user.id, admin);
    response = await request(handler, { action: 'logout' });
    assert.equal(response.data, null);
    assert.equal(credential, '');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
