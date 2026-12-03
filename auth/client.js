(() => {
  'use strict';
  const base = new URL('./', document.currentScript.src);
  const pages = location.origin === 'https://alphadyn.github.io' && base.pathname === '/apps/auth/';
  const api = pages ? new URL('https://ai-orcin-eta-15.vercel.app/api/') : new URL('../api/', base);
  const sessionKey = 'alphadyn-account-session';
  let session = null;
  let checkedAt = 0;
  let invalidated = false;
  let pending = null;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('alphadyn-account') : null;
  const listeners = new Set();
  const app = location.pathname.slice(new URL('../', base).pathname.length).split('/')[0];
  const participating = ['folio', 'people', 'pulse', 'experiences', 'weight-tracker'].includes(app);
  const notify = () => listeners.forEach(listener => listener(session));
  function invalidate() {
    invalidated = true;
    session = null;
    notify();
    // A beforeunload prompt may delay reload; do not retain private app UI.
    if (document.body) {
      const message = document.createElement('p');
      message.textContent = 'Your account changed. Reload this app to continue.';
      const link = document.createElement('a');
      link.href = location.href;
      link.textContent = 'Reload app';
      document.body.replaceChildren(message, link);
    }
    location.reload();
  }
  function setSession(next) {
    if (next && participating && next.profile.permissions?.[app] === false) {
      session = null;
      invalidated = true;
      const message = document.createElement('p');
      message.textContent = 'Your administrator has disabled access to this app.';
      const link = document.createElement('a');
      link.href = new URL('../', base).href;
      link.textContent = 'Return to Alphadyn Apps';
      document.body.replaceChildren(message, link);
      throw new Error(message.textContent);
    }
    const previousId = session?.user.id;
    if (previousId && previousId !== next?.user.id && !location.pathname.startsWith(base.pathname)) {
      invalidate();
      channel?.postMessage('changed');
      if (next) throw new Error('Your account changed. Reload this app before continuing.');
      return;
    }
    const changed = previousId !== next?.user.id || JSON.stringify(session?.profile) !== JSON.stringify(next?.profile);
    session = next;
    checkedAt = Date.now();
    if (changed) notify();
  }
  async function fetchAccount(endpoint, body) {
    const headers = body ? { 'Content-Type': 'application/json' } : {};
    if (pages) headers['X-Alphadyn-Session'] = localStorage.getItem(sessionKey) || '-';
    const response = await fetch(new URL(endpoint, api), {
      method: body ? 'POST' : 'GET', credentials: pages ? 'omit' : 'same-origin', cache: 'no-store',
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (pages) {
      const credential = response.headers.get('X-Alphadyn-Session');
      if (credential) localStorage.setItem(sessionKey, credential);
      else if (credential === '' || response.status === 401) localStorage.removeItem(sessionKey);
    }
    return response;
  }
  async function request(body) {
    if (invalidated) throw new Error('Your account changed. Reload this app before continuing.');
    const response = await fetchAccount('auth', body);
    if (response.status === 404 && !response.headers.get('Content-Type')?.includes('application/json')) {
      throw new Error('The shared sign-in API is unavailable. Check the site deployment.');
    }
    const data = await response.json();
    if (invalidated) throw new Error('Your account changed. Reload this app before continuing.');
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) { setSession(null); channel?.postMessage('changed'); }
      throw new Error(data.error || `Account request failed (${response.status}).`);
    }
    setSession(data);
    return session;
  }
  async function locked(operation) {
    return navigator.locks ? navigator.locks.request('alphadyn-account', operation) : operation();
  }
  async function change(body) {
    const value = await locked(() => request(body));
    channel?.postMessage(body.action === 'profile' ? 'profile' : 'changed');
    return value;
  }
  const auth = {
    config: Object.freeze({
      url: 'https://vftmcftccahjlxbxcnsf.supabase.co',
      key: 'sb_publishable_I8I-cRDhS60UoUgCvVvwnQ_MyKI9u14',
      anonKey: 'sb_publishable_I8I-cRDhS60UoUgCvVvwnQ_MyKI9u14',
    }),
    get current() { return session; },
    canShowSignInImmediately: () => pages && !localStorage.getItem(sessionKey),
    session: async (force = false) => {
      if (invalidated) throw new Error('Your account changed. Reload this app before continuing.');
      if (!force && session && session.expires_at * 1000 > Date.now() + 60000) return session;
      if (!force && !session && checkedAt && Date.now() - checkedAt < 60000) return null;
      if (!pending) pending = locked(() => request()).finally(() => { pending = null; });
      return pending;
    },
    login: (username, password) => change({ action: 'login', username, password }),
    signup: (username, password) => change({ action: 'signup', username, password }),
    logout: () => change({ action: 'logout' }),
    impersonate: id => change({ action: 'impersonate', id }),
    returnAdmin: () => change({ action: 'return_admin' }),
    updateProfile: profile => change({ action: 'profile', ...profile }),
    admin: async body => locked(async () => {
      const response = await fetchAccount('auth-admin', body);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Administration failed (${response.status}).`);
      return data;
    }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    open(mode = 'login') {
      const url = new URL('index.html', base);
      url.searchParams.set('return', location.pathname + location.search + location.hash);
      if (mode === 'signup') url.searchParams.set('mode', mode);
      location.assign(url);
    },
  };
  window.AppAuth = auth;
  channel?.addEventListener('message', event => {
    if (event.data === 'profile') {
      auth.session(true).catch(error => {
        console.error('Shared profile:', error);
        window.dispatchEvent(new CustomEvent('app-auth-error', { detail: error.message }));
      });
      return;
    }
    // Clear private app state before adopting an identity changed in another tab.
    invalidate();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) invalidate(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) auth.session(true).catch(error => {
      console.error('Shared sign-in:', error);
      window.dispatchEvent(new CustomEvent('app-auth-error', { detail: error.message }));
    });
  });
  if (typeof window.setInterval === 'function') window.setInterval(() => {
    if (!document.hidden && session) auth.session(true).catch(error => {
      console.error('Shared sign-in:', error);
      window.dispatchEvent(new CustomEvent('app-auth-error', { detail: error.message }));
    });
  }, 60000);
})();
