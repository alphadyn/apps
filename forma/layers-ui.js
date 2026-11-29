export function setupLayersUI({ button, popover, openButton }) {
  function setOpen(open, focus = false) {
    popover.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (focus) button.focus({ preventScroll: true });
  }

  button.addEventListener("click", () => setOpen(popover.hidden));
  document.addEventListener("click", event => {
    if (!popover.hidden && !popover.contains(event.target) && !button.contains(event.target) && !openButton.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || popover.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    setOpen(false, true);
  });
  return { open: () => setOpen(true), close: () => setOpen(false) };
}
