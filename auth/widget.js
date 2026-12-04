(() => {
  function mount() {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host {
        position: fixed;
        right: max(12px, env(safe-area-inset-right));
        bottom: max(12px, env(safe-area-inset-bottom));
        z-index: 10000;
        display: block;
        max-width: calc(100vw - 24px);
      }
      .widget {
        display: flex;
        align-items: center;
        max-width: min(260px, calc(100vw - 24px));
        border: 1px solid #536078;
        border-radius: 24px;
        background: #182131;
        color: #e5e7eb;
      }
      button {
        box-sizing: border-box;
        min-height: 44px;
        border: 0;
        background: transparent;
        color: inherit;
        font: 13px system-ui, sans-serif;
        cursor: pointer;
        touch-action: manipulation;
      }
      button:hover { color: #fff; background: #ffffff0d; }
      button:focus-visible { outline: 2px solid #6ee7d2; outline-offset: -3px; }
      .account {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        padding: 7px 12px;
        border-radius: 24px;
      }
      .signed-in .account { padding-right: 0; }
      .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .identity {
        display: none;
        flex: none;
        width: 24px;
        height: 24px;
        place-items: center;
        overflow: hidden;
        border-radius: 50%;
        background: #203d42;
        color: #8cebd9;
        font-weight: 600;
      }
      .identity img { width: 100%; height: 100%; object-fit: cover; }
      .has-photo .identity, .collapsed .identity { display: grid; }
      .collapsed .account { min-width: 44px; }
      .collapsed .label { display: none; }
      .toggle { flex: none; width: 44px; padding: 0; border-radius: 24px; font-size: 10px; }
      .error {
        position: absolute;
        right: 0;
        bottom: calc(100% + 8px);
        box-sizing: border-box;
        width: max-content;
        max-width: min(276px, calc(100vw - 24px));
        margin: 0;
        padding: 10px 12px;
        border: 1px solid #536078;
        border-radius: 10px;
        background: #182131;
        color: #fff;
        font: 13px/1.5 system-ui, sans-serif;
        overflow-wrap: anywhere;
      }
      [hidden] { display: none !important; }
    </style>
    <div class="widget">
      <button class="account" type="button" aria-label="Sign in to Alphadyn account">
        <span class="identity" aria-hidden="true"></span>
        <span id="account-label" class="label">Sign in</span>
      </button>
      <button class="toggle" type="button" aria-label="Minimize account" aria-expanded="true"
        aria-controls="account-label" title="Minimize account" hidden>&#9654;</button>
    </div>
    <p class="error" role="alert" hidden></p>`;
    document.body.append(host);
    const widget = root.querySelector('.widget');
    const button = root.querySelector('.account');
    const identity = root.querySelector('.identity');
    const label = root.querySelector('.label');
    const toggle = root.querySelector('.toggle');
    const errorBox = root.querySelector('.error');
    let accountError = null;

    function setCollapsed(collapsed) {
      widget.classList.toggle('collapsed', collapsed);
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', collapsed ? 'Expand account' : 'Minimize account');
      toggle.title = collapsed ? 'Expand account' : 'Minimize account';
      toggle.textContent = collapsed ? '◀' : '▶';
    }
    toggle.onclick = () => setCollapsed(!widget.classList.contains('collapsed'));
    button.onclick = () => {
      if (accountError) showError(accountError);
      else AppAuth.open();
    };
    function render(session) {
      accountError = null;
      widget.classList.toggle('signed-in', Boolean(session));
      toggle.hidden = !session;
      if (!session) setCollapsed(false);
      identity.replaceChildren();
      button.classList.toggle('has-photo', Boolean(session?.profile.photo_url));
      if (session?.profile.photo_url) {
        const image = document.createElement('img');
        image.src = session.profile.photo_url;
        image.alt = '';
        identity.append(image);
      } else if (session) {
        identity.textContent = (session.profile.display_name || session.profile.username).slice(0, 1).toUpperCase();
      }
      const name = session ? session.profile.display_name || session.profile.username : 'Sign in';
      label.textContent = session?.impersonating ? `Viewing: ${name}` : name;
      button.title = session?.impersonating ? 'Using another user’s persona — open account to return to administrator' : session ? 'Your shared Alphadyn profile' : 'Sign in to all Alphadyn apps';
      button.setAttribute('aria-label', session?.impersonating ? `Alphadyn account, viewing ${name}` : session ? `Alphadyn account, ${name}` : 'Sign in to Alphadyn account');
    }
    AppAuth.subscribe(render);
    function showError(message) {
      errorBox.textContent = message;
      errorBox.hidden = false;
    }
    document.addEventListener('click', event => {
      if (!event.composedPath().includes(host)) errorBox.hidden = true;
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') errorBox.hidden = true;
    });
    window.addEventListener('app-auth-error', event => showError(event.detail));
    window.dispatchEvent(new Event('app-auth-ready'));
    AppAuth.session().then(() => render(AppAuth.current)).catch(error => {
      accountError = error.message;
      label.textContent = 'Sign in unavailable';
      button.title = error.message;
      button.setAttribute('aria-label', 'Sign in unavailable');
    });
  }
  mount();
})();
