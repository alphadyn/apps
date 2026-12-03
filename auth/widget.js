(() => {
  function mount() {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));max-width:calc(100vw - 24px);z-index:10000';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>:host{display:block}button{width:max-content;font:13px system-ui;color:#e5e7eb;background:#182131;border:1px solid #536078;border-radius:24px;padding:7px 12px;min-height:44px;min-width:44px;cursor:pointer;max-width:min(220px,calc(100vw - 24px));overflow:hidden;text-overflow:ellipsis;white-space:nowrap;touch-action:manipulation}p{position:absolute;right:0;bottom:calc(100% + 8px);box-sizing:border-box;width:max-content;max-width:min(276px,calc(100vw - 24px));margin:0;padding:8px;border-radius:8px;background:#182131;color:#fff;font:13px/1.5 system-ui;overflow-wrap:anywhere}button:focus-visible{outline:2px solid #6ee7d2;outline-offset:2px}img{width:20px;height:20px;object-fit:cover;border-radius:50%;vertical-align:middle;margin-right:6px}</style><button type="button" aria-label="Alphadyn account">Sign in</button><p role="alert" hidden></p>`;
    document.body.append(host);
    const button = root.querySelector('button');
    button.onclick = () => AppAuth.open();
    AppAuth.subscribe(session => {
      button.replaceChildren();
      if (session?.profile.photo_url) {
        const image = document.createElement('img');
        image.src = session.profile.photo_url;
        image.alt = '';
        button.append(image);
      }
      const name = session ? session.profile.display_name || session.profile.username : 'Sign in';
      button.append(document.createTextNode(session?.impersonating ? `Viewing: ${name}` : name));
      button.title = session?.impersonating ? 'Using another user’s persona — open account to return to administrator' : session ? 'Your shared Alphadyn profile' : 'Sign in to all Alphadyn apps';
    });
    function showError(message) {
      const box = root.querySelector('p');
      box.hidden = false;
      box.textContent = message;
    }
    function minimize() {
      root.querySelector('p').hidden = true;
    }
    document.addEventListener('click', event => {
      if (!event.composedPath().includes(host)) minimize();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') minimize();
    });
    window.addEventListener('app-auth-error', event => showError(event.detail));
    window.dispatchEvent(new Event('app-auth-ready'));
    AppAuth.session().catch(error => {
      button.textContent = 'Sign in unavailable';
      button.title = error.message;
      button.onclick = () => showError(error.message);
    });
  }
  mount();
})();
