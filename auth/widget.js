(() => {
  function mount() {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host {
        --edge-left: max(12px, env(safe-area-inset-left, 0px));
        --edge-right: max(12px, env(safe-area-inset-right, 0px));
        --edge-top: max(12px, env(safe-area-inset-top, 0px));
        --edge-bottom: max(12px, env(safe-area-inset-bottom, 0px));
        --available-width: calc(100vw - var(--edge-left) - var(--edge-right));
        position: fixed;
        right: var(--edge-right);
        bottom: var(--edge-bottom);
        z-index: 10000;
        display: block;
        max-width: var(--available-width);
      }
      .widget {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        max-width: min(260px, var(--available-width));
        border: 1px solid #536078;
        border-radius: 24px;
        background: #182131;
        color: #e5e7eb;
      }
      button {
        box-sizing: border-box;
        min-width: 44px;
        min-height: 44px;
        border: 0;
        background: transparent;
        color: inherit;
        font: 13px system-ui, sans-serif;
        cursor: pointer;
        touch-action: manipulation;
      }
      button:focus-visible { outline: 2px solid #6ee7d2; outline-offset: -3px; }
      .account {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        padding: 7px 12px;
        border-radius: 24px;
      }
      .signed-in .account { padding: 7px 10px; }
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
      .signed-in .identity { display: grid; }
      .signed-in .label { display: none; }
      .signed-in .account:focus-visible { padding: 7px 12px; }
      .signed-in .account:focus-visible .label { display: block; }
      @media (hover: hover) {
        button:hover { color: #fff; background: #ffffff0d; }
        .signed-in:hover .account { padding: 7px 12px; }
        .signed-in:hover .label { display: block; }
      }
      .error {
        position: absolute;
        right: 0;
        bottom: calc(100% + 8px);
        box-sizing: border-box;
        width: max-content;
        max-width: min(276px, var(--available-width));
        max-height: max(0px, calc(100vh - var(--edge-top) - var(--edge-bottom) - 54px));
        max-height: max(0px, calc(100dvh - var(--edge-top) - var(--edge-bottom) - 54px));
        margin: 0;
        padding: 10px 12px;
        border: 1px solid #536078;
        border-radius: 10px;
        background: #182131;
        color: #fff;
        font: 13px/1.5 system-ui, sans-serif;
        overflow-wrap: anywhere;
        overflow-y: auto;
      }
      .error:focus-visible { outline: 2px solid #6ee7d2; outline-offset: 2px; }
      [hidden] { display: none !important; }
    </style>
    <div class="widget">
      <button class="account" type="button" aria-label="Sign in to Alphadyn account">
        <span class="identity" aria-hidden="true"></span>
        <span class="label">Sign in</span>
      </button>
    </div>
    <p class="error" role="alert" tabindex="0" hidden></p>`;
    document.body.append(host);
    const widget = root.querySelector('.widget');
    const button = root.querySelector('.account');
    const identity = root.querySelector('.identity');
    const label = root.querySelector('.label');
    const errorBox = root.querySelector('.error');
    let accountError = null;

    button.onclick = () => {
      if (accountError) showError(accountError);
      else AppAuth.open();
    };
    function render(session) {
      accountError = null;
      widget.classList.toggle('signed-in', Boolean(session));
      const name = session ? session.profile.display_name || session.profile.username : 'Sign in';
      identity.replaceChildren();
      if (session?.profile.photo_url) {
        const image = document.createElement('img');
        image.src = session.profile.photo_url;
        image.alt = '';
        identity.append(image);
      } else if (session) {
        identity.textContent = Array.from(name.slice(0, 2))[0].toUpperCase();
      }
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
