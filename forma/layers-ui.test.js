import test from "node:test";
import assert from "node:assert/strict";
import { setupLayersUI } from "./layers-ui.js";

test("layers menu supports toggle, outside dismissal, and Escape", t => {
  const previousDocument = globalThis.document;
  t.after(() => { globalThis.document = previousDocument; });
  const listeners = {};
  globalThis.document = { addEventListener(type, callback) { listeners[type] = callback; } };
  const button = {
    attributes: {},
    addEventListener(type, callback) { this[type] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    contains(target) { return target === this; },
    focus() { this.focused = true; },
  };
  const popover = { hidden: true, contains(target) { return target === this; } };
  const openButton = { contains(target) { return target === this; } };
  const layers = setupLayersUI({ button, popover, openButton });

  button.click();
  assert.equal(popover.hidden, false);
  assert.equal(button.attributes["aria-expanded"], "true");
  listeners.click({ target: popover });
  assert.equal(popover.hidden, false);
  listeners.click({ target: {} });
  assert.equal(popover.hidden, true);
  assert.equal(button.attributes["aria-expanded"], "false");

  layers.open();
  listeners.click({ target: openButton });
  assert.equal(popover.hidden, false);
  let prevented = false, stopped = false;
  listeners.keydown({ key: "Escape", preventDefault() { prevented = true; }, stopImmediatePropagation() { stopped = true; } });
  assert.equal(popover.hidden, true);
  assert.equal(button.focused, true);
  assert.ok(prevented && stopped);
  layers.open();
  layers.close();
  assert.equal(popover.hidden, true);
});
