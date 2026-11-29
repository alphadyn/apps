import test from "node:test";
import assert from "node:assert/strict";
import { setupResponsiveUI } from "./responsive-ui.js";

test("responsive navigation and properties preserve visibility and focus", t => {
  const previousDocument = globalThis.document;
  const previousMatchMedia = globalThis.matchMedia;
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.matchMedia = previousMatchMedia;
  });

  const elements = {};
  const makeElement = () => {
    const classes = new Set(), attributes = {};
    return {
      hidden: false, inert: false, textContent: "",
      classList: {
        toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
        contains(name) { return classes.has(name); },
      },
      setAttribute(name, value) { attributes[name] = value; },
      getAttribute(name) { return attributes[name]; },
      focus() { globalThis.document.activeElement = this; },
      scrollIntoView() {},
      querySelectorAll() { return []; },
    };
  };
  for (const selector of [".sidebar", ".app-shell", "#mobile-menu", "#navigation-backdrop", "#close-navigation", "#toggle-properties", "#design-inspector", "#return-to-canvas"]) {
    elements[selector] = makeElement();
  }
  const listeners = {};
  globalThis.document = {
    body: makeElement(),
    querySelector: selector => elements[selector],
    addEventListener: (type, callback) => { listeners[type] = callback; },
  };
  const navigation = { matches: true, addEventListener(type, callback) { this.change = callback; } };
  const compact = { matches: true, addEventListener(type, callback) { this.change = callback; } };
  globalThis.matchMedia = query => query.includes("1190px") ? navigation : compact;

  const ui = setupResponsiveUI();
  assert.equal(elements["#design-inspector"].hidden, true);
  ui.openProperties(true);
  assert.equal(elements["#design-inspector"].hidden, false);
  assert.equal(document.activeElement, elements["#design-inspector"]);
  elements["#return-to-canvas"].onclick();
  assert.equal(elements["#design-inspector"].hidden, true);
  assert.equal(document.activeElement, elements["#toggle-properties"]);

  elements["#mobile-menu"].onclick();
  assert.equal(elements[".app-shell"].inert, true);
  assert.equal(elements["#mobile-menu"].getAttribute("aria-expanded"), "true");
  listeners.keydown({ key: "Escape", preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(elements[".app-shell"].inert, false);
  assert.equal(document.activeElement, elements["#mobile-menu"]);

  navigation.matches = false;
  navigation.change();
  compact.matches = false;
  compact.change();
  assert.equal(elements[".sidebar"].inert, false);
  assert.equal(elements["#design-inspector"].hidden, false);
  compact.matches = true;
  compact.change();
  assert.equal(elements["#design-inspector"].hidden, true);
});
