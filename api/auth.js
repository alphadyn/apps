import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const COOKIE = '__Host-alphadyn_session';
const PAGES_ORIGIN = 'https://alphadyn.github.io';
const PAGES_SESSION = 'x-alphadyn-session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_BODY = 1024 * 1024;
export class AuthError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function configuration() {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    SUPABASE_PUBLIC_KEY: publicKey, SSO_COOKIE_KEY: cookieKey, SSO_ORIGIN: origin } = process.env;
  if (!url || !serviceKey || !publicKey || !/^[a-f0-9]{64}$/i.test(cookieKey || '') || !origin) {
    throw new AuthError(503, 'Shared sign-in is not configured. Contact the site administrator.');
  }
  return { url: url.replace(/\/$/, ''), serviceKey, publicKey, cookieKey, origin };
}
export function usernameIdentity(username) {
  if (typeof username !== 'string' || !(/^[A-Za-z0-9]([A-Za-z0-9]|\.[A-Za-z0-9])+$/.test(username) ||
    (username.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(username)))) {
    throw new AuthError(400, 'Use a valid username or email address.');
  }
  return `sso-${createHash('sha256').update(username.toLowerCase()).digest('hex')}@accounts.invalid`;
}
function seal(value, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(secret, 'hex'), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
function open(value, secret) {
  try {
    const bytes = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(secret, 'hex'), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
  } catch {
    throw new AuthError(401, 'Your session has expired. Please sign in again.');
  }
}
function setCookie(response, value) {
  response.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict${value ? '' : '; Max-Age=0'}`);
}
export function prepareRequest(request, response) {
  response.setHeader('Vary', 'Origin, Cookie');
  if (request.headers.origin === PAGES_ORIGIN) {
    response.setHeader('Access-Control-Allow-Origin', PAGES_ORIGIN);
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Alphadyn-Session');
    response.setHeader('Access-Control-Expose-Headers', 'X-Alphadyn-Session');
    response.setHeader('Access-Control-Max-Age', '600');
  }
  if (request.method === 'OPTIONS') {
    if (request.headers.origin !== PAGES_ORIGIN) throw new AuthError(403, 'Account requests must come from this site.');
    response.status(204).end();
    return true;
  }
  return false;
}
function isPagesRequest(request) {
  return request.headers.origin === PAGES_ORIGIN && PAGES_SESSION in request.headers;
}
function setSessionCredential(request, response, value) {
  if (isPagesRequest(request)) response.setHeader('X-Alphadyn-Session', value);
  else setCookie(response, value);
}
export function checkRequestOrigin(request, config) {
  if (request.method === 'POST' && (
    (request.headers.origin !== config.origin && !isPagesRequest(request)) ||
    !request.headers['content-type']?.startsWith('application/json')
  )) throw new AuthError(403, 'Account requests must come from this site.');
}
export async function supabase(config, path, { method = 'GET', body, token, admin = false } = {}) {
  const key = admin ? config.serviceKey : config.publicKey;
  const response = await fetch(`${config.url}${path}`, {
    method, signal: AbortSignal.timeout(15000),
    headers: { apikey: key, Authorization: `Bearer ${token || key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    if (response.status === 429) throw new AuthError(429, 'Too many attempts. Please try again later.');
    if (path.includes('/token') && response.status < 500) throw new AuthError(401, 'Invalid credentials or expired session. Please sign in again.');
    if (response.status === 409 || data?.code === '23505' || data?.error_code === 'email_exists') {
      throw new AuthError(409, 'That username is unavailable.');
    }
    if (data?.code === '42501') throw new AuthError(403, data.message);
    if (data?.code === 'P0002') throw new AuthError(404, data.message);
    if (data?.code === '23503') throw new AuthError(409, 'This account still owns referenced app data. Transfer or delete it before deleting the account.');
    if (data?.code === 'P0001' || data?.code === '23514' || data?.code === '22P02') {
      throw new AuthError(400, data.message);
    }
    console.error('Shared auth upstream error:', response.status, data?.code || data?.error_code || 'unknown');
    throw new AuthError(502, 'The account service could not complete the request. Please try again.');
  }
  return data;
}
export function bodyOf(request) {
  const raw = typeof request.body === 'string' ? request.body : JSON.stringify(request.body || {});
  if (Buffer.byteLength(raw) > MAX_BODY) throw new AuthError(413, 'Account request is too large.');
  let body;
  try { body = JSON.parse(raw); } catch { throw new AuthError(400, 'Invalid account request.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AuthError(400, 'Invalid account request.');
  return body;
}
export function profileChanges(body) {
  const { display_name: displayName, photo_url: photo } = body;
  const hasPhoto = Object.hasOwn(body, 'photo_url');
  if (typeof displayName !== 'string' || displayName.length > 80 ||
    (hasPhoto && (typeof photo !== 'string' ||
      (photo !== '' && (photo.length > 350000 || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)))))) {
    throw new AuthError(400, 'Use a name up to 80 characters and a PNG, JPEG or WebP photo under 250 KB.');
  }
  if (hasPhoto && photo) {
    const bytes = Buffer.from(photo.split(',')[1], 'base64');
    const valid = photo.startsWith('data:image/png;') ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : photo.startsWith('data:image/jpeg;') ? bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
        : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    if (!valid || bytes.length > 250 * 1024) throw new AuthError(400, 'Choose a valid PNG, JPEG or WebP photo under 250 KB.');
  }
  return { display_name: displayName.trim(), ...(hasPhoto ? { photo_url: photo } : {}) };
}
export async function profileFor(config, user) {
  const [rows, permissions] = await Promise.all([
    supabase(config, `/rest/v1/app_accounts?id=eq.${encodeURIComponent(user.id)}&select=id,username,display_name,photo_url,is_admin,disabled`, { admin: true }),
    supabase(config, `/rest/v1/app_permissions?user_id=eq.${encodeURIComponent(user.id)}&select=app,allowed`, { admin: true }),
  ]);
  if (!rows?.[0]) throw new AuthError(403, 'This account has not been migrated to shared sign-in. Contact the administrator.');
  if (rows[0].disabled) throw new AuthError(403, 'This account is disabled. Contact the administrator.');
  return { ...rows[0], permissions: Object.fromEntries(permissions.map(row => [row.app, row.allowed])) };
}
export async function readSession(config, request, response, { actorOnly = false } = {}) {
  const cookie = (request.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`));
  const credential = isPagesRequest(request) ? request.headers[PAGES_SESSION] : cookie?.slice(COOKIE.length + 1);
  if (!credential || (isPagesRequest(request) && credential === '-')) return null;
  const stored = open(credential, config.cookieKey);
  if (!stored.refresh || !Number.isFinite(stored.deadline) || stored.deadline <= Date.now()) {
    throw new AuthError(401, 'Your session has expired. Please sign in again.');
  }
  const actor = await supabase(config, '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: { refresh_token: stored.refresh },
  });
  stored.refresh = actor.refresh_token;
  const save = () => setSessionCredential(request, response, seal(stored, config.cookieKey));
  save();
  if (!stored.persona || actorOnly) return { session: actor, actor, stored, save, deadline: stored.deadline };
  let actorProfile;
  try { actorProfile = await profileFor(config, actor.user); } catch (error) {
    if (error.status !== 403) throw error;
  }
  const session = await refreshPersona(config, stored, save);
  if (!session) return { session: actor, actor, stored, save, deadline: stored.deadline };
  if (!actorProfile?.is_admin) {
    await endPersona(config, stored, save, session);
    return { session: actor, actor, stored, save, deadline: stored.deadline };
  }
  if (session.user.id !== stored.persona.id) throw new AuthError(403, 'The selected persona is invalid.');
  let profile;
  try { profile = await profileFor(config, session.user); } catch (error) {
    if (error.status !== 403) throw error;
  }
  if (!profile || profile.is_admin) {
    await endPersona(config, stored, save, session);
    return { session: actor, actor, stored, save, deadline: stored.deadline };
  }
  return { session, actor, stored, save, profile, deadline: stored.deadline };
}
async function refreshPersona(config, stored, save) {
  let session;
  try {
    session = await supabase(config, '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: { refresh_token: stored.persona.refresh },
    });
  } catch (error) {
    if (error.status !== 401) throw error;
    console.warn('Persona session expired or was revoked.');
    delete stored.persona;
    save();
    return null;
  }
  stored.persona.refresh = session.refresh_token;
  save();
  return session;
}
async function endPersona(config, stored, save, session) {
  await supabase(config, '/auth/v1/logout?scope=local', { method: 'POST', token: session.access_token });
  delete stored.persona;
  save();
}
function result(session, profile, deadline, impersonating = false) {
  return {
    access_token: session.access_token, expires_at: Math.floor(Math.min(Date.now() + session.expires_in * 1000, deadline) / 1000),
    user: { id: session.user.id, app_metadata: session.user.app_metadata,
      user_metadata: { username: profile.username, name: profile.display_name, avatar_data_url: profile.photo_url } },
    profile, impersonating,
  };
}
export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (prepareRequest(request, response)) return;
    const config = configuration();
    if (!['GET', 'POST'].includes(request.method)) {
      response.setHeader('Allow', 'GET, POST');
      throw new AuthError(405, 'Method not allowed.');
    }
    checkRequestOrigin(request, config);
    const body = request.method === 'POST' ? bodyOf(request) : {};
    const action = request.method === 'GET' ? 'session' : body.action;
    if (['login', 'signup'].includes(action)) {
      let email = usernameIdentity(body.username);
      if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 1024) {
        throw new AuthError(400, 'Use a password of 8 to 1024 characters.');
      }
      const ip = String(request.headers['x-real-ip'] || request.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
      const attempts = await Promise.all([`ip:${ip}`, `user:${email}`].map(value => {
        const key = createHash('sha256').update(value).digest('hex');
        return supabase(config, '/rest/v1/rpc/app_auth_attempt', { method: 'POST', admin: true, body: { rate_key: key } });
      }));
      if (attempts.some(allowed => !allowed)) {
        throw new AuthError(429, 'Too many attempts. Please try again in 15 minutes.');
      }
      if (action === 'login') {
        const primary = await supabase(config, '/rest/v1/rpc/app_resolve_login', {
          method: 'POST', admin: true, body: { login_name: body.username },
        });
        if (primary) {
          email = usernameIdentity(primary);
          const key = createHash('sha256').update(`account:${email}`).digest('hex');
          if (!await supabase(config, '/rest/v1/rpc/app_auth_attempt', { method: 'POST', admin: true, body: { rate_key: key } })) {
            throw new AuthError(429, 'Too many attempts. Please try again in 15 minutes.');
          }
        }
      }
      if (action === 'signup') {
        await supabase(config, '/auth/v1/admin/users', { method: 'POST', admin: true, body: {
          email, password: body.password, email_confirm: true,
          app_metadata: { universal_account: true }, user_metadata: { username: body.username },
        } });
      }
      const session = await supabase(config, '/auth/v1/token?grant_type=password', {
        method: 'POST', body: { email, password: body.password },
      });
      const profile = await profileFor(config, session.user);
      const deadline = Date.now() + SESSION_MS;
      setSessionCredential(request, response, seal({ refresh: session.refresh_token, deadline }, config.cookieKey));
      response.status(200).json(result(session, profile, deadline));
      return;
    }
    if (!['session', 'logout', 'profile', 'impersonate', 'return_admin'].includes(action)) throw new AuthError(400, 'Unknown account action.');
    const restored = await readSession(config, request, response, { actorOnly: action === 'return_admin' || action === 'logout' });
    if (!restored) {
      if (action === 'session' || action === 'logout') { response.status(200).json(null); return; }
      throw new AuthError(401, 'Please sign in first.');
    }
    const { session, deadline, stored, save } = restored;
    if (action === 'return_admin' || action === 'logout') {
      if (action === 'return_admin' && !stored.persona) throw new AuthError(400, 'You are not using a persona.');
      if (stored.persona) {
        const persona = await refreshPersona(config, stored, save);
        if (persona) await endPersona(config, stored, save, persona);
      }
      if (action === 'return_admin') {
        const profile = await profileFor(config, session.user);
        response.status(200).json(result(session, profile, deadline));
        return;
      }
    }
    if (action === 'logout') {
      await supabase(config, '/auth/v1/logout?scope=local', { method: 'POST', token: session.access_token });
      setSessionCredential(request, response, '');
      response.status(200).json(null);
      return;
    }
    let profile = restored.profile || await profileFor(config, session.user);
    if (action === 'impersonate') {
      if (stored.persona || !profile.is_admin) throw new AuthError(403, 'SSO administrator access required.');
      if (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)) {
        throw new AuthError(400, 'Choose a valid user.');
      }
      await supabase(config, '/rest/v1/rpc/app_admin_manage', {
        admin: true, method: 'POST', body: { actor: profile.id, target: body.id, operation: 'impersonate' },
      });
      const target = await supabase(config, `/auth/v1/admin/users/${body.id}`, { admin: true });
      const link = await supabase(config, '/auth/v1/admin/generate_link', {
        admin: true, method: 'POST', body: { type: 'magiclink', email: (target.user || target).email },
      });
      const persona = await supabase(config, '/auth/v1/verify', {
        method: 'POST', body: { type: 'magiclink', token_hash: link.hashed_token },
      });
      let personaProfile;
      try {
        if (persona.user.id !== body.id) throw new AuthError(403, 'The selected persona is invalid.');
        personaProfile = await profileFor(config, persona.user);
        const actorProfile = await profileFor(config, session.user);
        if (!actorProfile.is_admin || personaProfile.is_admin) throw new AuthError(403, 'Choose an enabled regular user as an SSO administrator.');
      } catch (error) {
        await supabase(config, '/auth/v1/logout?scope=local', { method: 'POST', token: persona.access_token });
        throw error;
      }
      stored.persona = { id: persona.user.id, refresh: persona.refresh_token };
      save();
      response.status(200).json(result(persona, personaProfile, deadline, true));
      return;
    }
    if (action === 'profile') {
      await supabase(config, `/rest/v1/app_accounts?id=eq.${encodeURIComponent(session.user.id)}`, {
        method: 'PATCH', admin: true, body: profileChanges(body),
      });
      profile = await profileFor(config, session.user);
    }
    response.status(200).json(result(session, profile, deadline, Boolean(stored.persona)));
  } catch (error) {
    if (error.status === 401) setSessionCredential(request, response, '');
    if (!error.status) console.error('Shared auth request failed:', error.name);
    response.status(error.status || 502).json({ error: error.status ? error.message : 'The account service is temporarily unavailable.' });
  }
}
