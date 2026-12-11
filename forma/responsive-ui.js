export function setupResponsiveUI() {
  const sidebar = document.querySelector(".sidebar");
  const shell = document.querySelector(".app-shell");
  const menu = document.querySelector("#mobile-menu");
  const backdrop = document.querySelector("#navigation-backdrop");
  const close = document.querySelector("#close-navigation");
  const properties = document.querySelector("#toggle-properties");
  const inspector = document.querySelector("#design-inspector");
  const context = document.querySelector("#canvas-context-nav");
  const contextToggle = document.querySelector("#toggle-context");
  const navigationMedia = matchMedia("(max-width: 1190px)");
  const compactMedia = matchMedia("(max-width: 780px)");
  const shortMedia = matchMedia("(max-height: 500px)");
  let propertiesOpen = false;

  function setNavigation(open, restoreFocus = false) {
    open = navigationMedia.matches && open;
    sidebar.classList.toggle("open", open);
    sidebar.inert = navigationMedia.matches && !open;
    shell.inert = open;
    backdrop.hidden = !open;
    menu.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("navigation-open", open);
    if (open) close.focus();
    else if (restoreFocus && navigationMedia.matches) menu.focus();
  }
  function setProperties(open, focus = false) {
    propertiesOpen = open;
    inspector.hidden = compactMedia.matches && !open;
    properties.setAttribute("aria-expanded", String(open));
    properties.textContent = open ? "Hide properties" : "Properties";
    if (focus) {
      const target = open ? inspector : properties;
      target.focus({ preventScroll: true });
    }
  }
  function setContext(open) {
    context.hidden = shortMedia.matches && !open;
    contextToggle.setAttribute("aria-expanded", String(!context.hidden));
  }
  menu.onclick = () => setNavigation(!sidebar.classList.contains("open"), true);
  close.onclick = () => setNavigation(false, true);
  backdrop.onclick = () => setNavigation(false, true);
  properties.onclick = () => setProperties(!propertiesOpen, !propertiesOpen);
  contextToggle.onclick = () => setContext(context.hidden);
  document.querySelector("#return-to-canvas").onclick = () => setProperties(false, true);
  document.addEventListener("keydown", event => {
    if (!sidebar.classList.contains("open")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      setNavigation(false, true);
    } else if (event.key === "Tab") {
      const buttons = [...sidebar.querySelectorAll("a[href],button:not(:disabled),input,select")].filter(el => el.getClientRects().length);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }, true);
  navigationMedia.addEventListener("change", () => {
    const wasOpen = sidebar.classList.contains("open");
    setNavigation(false);
    if (wasOpen && !navigationMedia.matches) document.querySelector("#project-details").focus();
  });
  compactMedia.addEventListener("change", () => setProperties(propertiesOpen));
  shortMedia.addEventListener("change", () => {
    const restoreFocus = shortMedia.matches && context.contains(document.activeElement);
    setContext(false);
    if (restoreFocus) contextToggle.focus({ preventScroll: true });
  });
  setNavigation(false);
  setProperties(false);
  setContext(false);
  return {
    closeNavigation: () => setNavigation(false, sidebar.classList.contains("open")),
    openProperties: (focus = false) => setProperties(true, focus),
  };
}
