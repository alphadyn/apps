import { AuthError, bodyOf, configuration, profileFor, readSession, supabase, usernameIdentity } from './auth.js';

const userId = value => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new AuthError(400, 'Choose a valid user.');
  }
  return value;
};
function passwordOf(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 1024) {
    throw new AuthError(400, 'Use a password of 8 to 1024 characters.');
  }
  return value;
}
export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Vary', 'Cookie');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const config = configuration();
    if (!['GET', 'POST'].includes(request.method)) {
      response.setHeader('Allow', 'GET, POST');
      throw new AuthError(405, 'Method not allowed.');
    }
    if (request.method === 'POST' && (request.headers.origin !== config.origin ||
      !request.headers['content-type']?.startsWith('application/json'))) {
      throw new AuthError(403, 'Account requests must come from this site.');
    }
    const restored = await readSession(config, request, response);
    if (!restored) throw new AuthError(401, 'Sign in as an SSO administrator.');
    const profile = await profileFor(config, restored.session.user);
    if (!profile.is_admin) throw new AuthError(403, 'SSO administrator access required.');
    const manage = (target, operation, changes = {}) => supabase(config, '/rest/v1/rpc/app_admin_manage', {
      admin: true, method: 'POST', body: { actor: profile.id, target, operation, changes },
    });
    if (request.method === 'GET') {
      response.status(200).json(await manage(null, 'list'));
      return;
    }
    const body = bodyOf(request);
    if (body.action === 'create') {
      const email = usernameIdentity(body.username);
      const password = passwordOf(body.password);
      // Creation always starts as an ordinary account; privileges require a separate reviewed update.
      const created = await supabase(config, '/auth/v1/admin/users', {
        admin: true, method: 'POST', body: {
          email, password, email_confirm: true, app_metadata: { universal_account: true },
          user_metadata: { username: body.username },
        },
      });
      try { await manage(created.id, 'created'); } catch (error) {
        console.error('Administrator account creation audit failed:', error.status || error.name);
        throw new AuthError(502, 'The account was created, but recording the administrator action failed. Refresh users before retrying.');
      }
      response.status(201).json({ ok: true, id: created.id });
      return;
    }
    const target = userId(body.id);
    if (body.action === 'password') {
      const password = passwordOf(body.password);
      await manage(target, 'password_requested');
      await supabase(config, `/auth/v1/admin/users/${target}`, {
        admin: true, method: 'PUT', body: { password },
      });
      response.status(200).json({ ok: true });
      return;
    }
    if (body.action === 'delete') {
      if (body.confirm !== 'DELETE') throw new AuthError(400, 'Type DELETE to confirm permanent account deletion.');
      response.status(200).json(await manage(target, 'delete'));
      return;
    }
    if (body.action !== 'update' || !body.changes || typeof body.changes !== 'object' || Array.isArray(body.changes)) {
      throw new AuthError(400, 'Invalid administrator request.');
    }
    response.status(200).json(await manage(target, 'update', body.changes));
  } catch (error) {
    if (!error.status) console.error('Shared administration failed:', error.name);
    response.status(error.status || 502).json({ error: error.status ? error.message : 'Account administration is temporarily unavailable.' });
  }
}
