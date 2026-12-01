import { cellInput, inputCell, columnName, expandFormula, SPREADSHEET_FUNCTION_GROUPS, workbookCalculator, validateWorkbook, SHEET_LIMITS, SHEET_DIMENSIONS } from "./spreadsheet.js?v=9";
import { slideColors, validatePresentation } from "./presentation.js";

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function action(label, callback) {
  const button = node("button", label, "secondary");
  button.type = "button";
  button.addEventListener("click", callback);
  return button;
}
function iconAction(label, iconName, callback) {
  const paths = {
    apply: ["M5 12l4 4L19 6"],
    cut: ["M6 6l12 12", "M18 6L6 18", "M5 5a2 2 0 1 0 0 .01", "M19 19a2 2 0 1 0 0 .01"],
    copy: ["M8 8h11v13H8z", "M5 16H4V3h11v2"],
    paste: ["M8 4h8v4H8z", "M6 6H4v15h16V6h-2", "M9 13h6", "M9 17h6"],
    clear: ["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 14h10l1-14", "M9 7V4h6v3"],
    deleteCells: ["M5 5l14 14", "M19 5L5 19", "M3 12h4", "M17 12h4"],
    sheet: ["M5 3h10l4 4v14H5z", "M15 3v5h5", "M12 11v6", "M9 14h6"],
    delete: ["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 14h10l1-14", "M9 7V4h6v3"],
  };
  const button = node("button", undefined, "secondary toolbar-icon-button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.title = label;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const data of paths[iconName]) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", data);
    svg.append(path);
  }
  button.append(svg);
  button.addEventListener("click", callback);
  return button;
}
function field(label, value, callback, multiline = false) {
  const wrapper = node("label", label);
  const input = node(multiline ? "textarea" : "input");
  input.value = value;
  input.addEventListener("input", () => callback(input.value));
  wrapper.append(input);
  return { wrapper, input };
}

function columnCount(sheet) {
  return Math.max(1, ...sheet.rows.map(row => row.length));
}

function ensureCell(sheet, row, column) {
  while (sheet.rows.length <= row) sheet.rows.push([]);
  while (sheet.rows[row].length <= column) sheet.rows[row].push(null);
  return sheet.rows[row][column];
}

function cellContent(value) {
  if (!value || typeof value !== "object") return { value };
  return Object.fromEntries(["formula", "value"].filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]]));
}

const SHEET_DRAG_TYPE = "application/x-folio-sheet-selection";
const SHEET_CLIPBOARD_TYPE = "application/x-folio-spreadsheet";
const MARGIN_CONTROLS = {
  column: { noun: "column", coordinate: "clientX", increment: "ArrowRight", decrement: "ArrowLeft" },
  row: { noun: "row", coordinate: "clientY", increment: "ArrowDown", decrement: "ArrowUp" },
};

export class SpreadsheetEditor {
  constructor(container, value, api, onChange, onError, onConfirm) {
    this.container = container;
    this.model = structuredClone(value);
    this.api = api;
    this.changed = onChange;
    this.error = onError;
    this.confirm = onConfirm;
    this.invalid = new Map();
    this.sheet = 0;
    this.page = 0;
    this.selectedRow = 0;
    this.selectedColumn = 0;
    this.selection = { anchor: { row: 0, column: 0 }, focus: { row: 0, column: 0 } };
    this.selectionType = "cell";
    this.selectionActive = true;
    this.clipboard = null;
    this.handleOutsidePointer = event => {
      if (!this.container.contains(event.target)) this.clearSelection();
    };
    document.addEventListener("pointerdown", this.handleOutsidePointer);
    this.render();
  }
  value() {
    if (this.invalid.size) throw new Error("Correct the invalid cell input before saving or exporting.");
    return validateWorkbook(this.model);
  }
  perform(callback) {
    if (this.invalid.size) { this.error(new Error("Correct the invalid cell input before changing the sheet structure.")); return; }
    const previous = structuredClone(this.model);
    const previousSheet = this.sheet, previousPage = this.page;
    const previousRow = this.selectedRow, previousColumn = this.selectedColumn;
    const previousSelection = structuredClone(this.selection), previousSelectionActive = this.selectionActive;
    const previousSelectionType = this.selectionType;
    try { callback(); validateWorkbook(this.model); this.invalid.clear(); this.changed(); }
    catch (error) {
      this.model = previous; this.sheet = previousSheet; this.page = previousPage;
      this.selectedRow = previousRow; this.selectedColumn = previousColumn;
      this.selection = previousSelection; this.selectionActive = previousSelectionActive; this.selectionType = previousSelectionType;
      this.error(error);
    }
    this.render();
  }
  insertFunction(template) {
    if (!template) return;
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      ensureCell(sheet, this.selectedRow, this.selectedColumn);
      this.setCellValue(sheet, this.selectedRow, this.selectedColumn, { formula: template });
    });
  }
  selectCell(row, column, extend = false) {
    this.selectedRow = row;
    this.selectedColumn = column;
    this.selectionActive = true;
    this.selectionType = extend ? "range" : "cell";
    if (extend) this.selection.focus = { row, column };
    else this.selection = { anchor: { row, column }, focus: { row, column } };
    this.updateSelectionUI();
  }
  selectRow(row, extend = false) {
    const columns = columnCount(this.model.sheets[this.sheet]);
    this.selectedRow = row;
    this.selectedColumn = 0;
    this.selectionActive = true;
    const anchor = extend && this.selectionType === "row" ? this.selection.anchor.row : row;
    this.selectionType = "row";
    this.selection = { anchor: { row: anchor, column: 0 }, focus: { row, column: columns - 1 } };
    this.selection.focus.row = row;
    this.updateSelectionUI();
  }
  selectColumn(column, extend = false) {
    const rows = Math.max(1, this.model.sheets[this.sheet].rows.length);
    this.selectedRow = 0;
    this.selectedColumn = column;
    this.selectionActive = true;
    const anchor = extend && this.selectionType === "column" ? this.selection.anchor.column : column;
    this.selectionType = "column";
    this.selection = { anchor: { row: 0, column: anchor }, focus: { row: rows - 1, column } };
    this.selection.focus.column = column;
    this.updateSelectionUI();
  }
  updateDimension(sheet, kind, index, size, notify = true) {
    const dimension = SHEET_DIMENSIONS[kind];
    const sizes = { ...(sheet[dimension.property] || {}) };
    const value = Math.max(dimension.min, Math.min(dimension.max, Math.round(size)));
    if (value === dimension.default) delete sizes[index];
    else sizes[index] = value;
    if (Object.keys(sizes).length) sheet[dimension.property] = sizes;
    else delete sheet[dimension.property];
    if (notify) {
      try { validateWorkbook(this.model); this.changed(); }
      catch (error) { this.error(error); }
    }
    return value;
  }
  resizeHandle(kind, index, target) {
    const handle = node("button", undefined, `sheet-resize-handle ${kind}-resize-handle`);
    handle.type = "button";
    handle.setAttribute("aria-label", `Resize ${kind} ${kind === "column" ? columnName(index) : index + 1}`);
    handle.title = `Drag to resize ${kind}`;
    handle.addEventListener("keydown", event => {
      const direction = kind === "column"
        ? event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0
        : event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (!direction) return;
      event.preventDefault();
      const dimension = SHEET_DIMENSIONS[kind];
      const size = this.model.sheets[this.sheet][dimension.property]?.[index] ?? dimension.default;
      const updated = this.updateDimension(this.model.sheets[this.sheet], kind, index, size + direction * (event.shiftKey ? 10 : 1));
      target.style[kind === "column" ? "width" : "height"] = `${updated}px`;
    });
    handle.addEventListener("pointerdown", event => {
      event.preventDefault();
      event.stopPropagation();
      const sheet = this.model.sheets[this.sheet], dimension = SHEET_DIMENSIONS[kind];
      const property = kind === "column" ? "width" : "height";
      const coordinate = kind === "column" ? "clientX" : "clientY";
      const start = event[coordinate], initial = target.getBoundingClientRect()[property] || sheet[dimension.property]?.[index] || dimension.default;
      let updated = initial;
      handle.setPointerCapture?.(event.pointerId);
      const move = moveEvent => {
        updated = Math.max(dimension.min, Math.min(dimension.max, Math.round(initial + moveEvent[coordinate] - start)));
        target.style[property] = `${updated}px`;
      };
      const finish = finishEvent => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", finish);
        handle.removeEventListener("pointercancel", cancel);
        if (finishEvent.type === "pointercancel") target.style[property] = `${initial}px`;
        else if (updated !== initial) this.updateDimension(sheet, kind, index, updated);
      };
      const cancel = cancelEvent => finish(cancelEvent);
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", finish);
      handle.addEventListener("pointercancel", cancel);
    });
    return handle;
  }
  resizeMargin(kind, delta) {
    if (!delta) return;
    const sheet = this.model.sheets[this.sheet];
    const current = kind === "column" ? columnCount(sheet) : sheet.rows.length;
    const limit = SHEET_DIMENSIONS[kind].limit;
    const next = Math.max(1, Math.min(limit, current + delta));
    if (next === current) return;
    this.perform(() => {
      if (kind === "column") {
        if (next > current) {
          for (const row of sheet.rows) {
            while (row.length < current) row.push(null);
            while (row.length < next) row.push(null);
          }
        } else if (next < current) {
          sheet.rows.forEach(row => row.splice(next));
          this.trimDimension(sheet, "column", next);
        }
        this.selectedColumn = Math.min(this.selectedColumn, next - 1);
      } else {
        if (next > current) {
          const columns = columnCount(sheet);
          for (let row = current; row < next; row++) sheet.rows.push(Array(columns).fill(null));
        } else if (next < current) {
          sheet.rows.splice(next);
          this.trimDimension(sheet, "row", next);
        }
        this.selectedRow = Math.min(this.selectedRow, next - 1);
        this.page = Math.floor((next - 1) / 30);
      }
      if (this.selectionActive) {
        const { top, bottom, left, right } = this.selectionCells();
        const lastRow = sheet.rows.length - 1, lastColumn = Math.max(0, ...sheet.rows.map(row => row.length)) - 1;
        this.selection = {
          anchor: { row: Math.min(top, lastRow), column: Math.min(left, lastColumn) },
          focus: { row: Math.min(bottom, lastRow), column: Math.min(right, lastColumn) },
        };
      }
    });
  }
  marginHandle(kind, step) {
    const control = MARGIN_CONTROLS[kind];
    const handle = node("button", "+", `sheet-margin-handle ${kind}-margin-handle`);
    handle.type = "button";
    handle.setAttribute("aria-label", `Add or remove worksheet ${control.noun}s`);
    handle.title = `Click to add a ${control.noun}; drag to add or remove ${control.noun}s`;
    let suppressClick = false;
    handle.addEventListener("click", event => {
      event.stopPropagation();
      if (suppressClick) { suppressClick = false; return; }
      this.resizeMargin(kind, 1);
    });
    handle.addEventListener("keydown", event => {
      const direction = event.key === control.increment ? 1 : event.key === control.decrement ? -1 : 0;
      if (!direction) return;
      event.preventDefault();
      this.resizeMargin(kind, direction * (event.shiftKey ? 5 : 1));
    });
    handle.addEventListener("pointerdown", event => {
      event.preventDefault();
      event.stopPropagation();
      const { coordinate } = control;
      const start = event[coordinate];
      let delta = 0;
      suppressClick = false;
      handle.setPointerCapture?.(event.pointerId);
      const move = moveEvent => {
        const distance = moveEvent[coordinate] - start;
        delta = Math.sign(distance) * Math.floor(Math.abs(distance) / step + .4);
        handle.textContent = delta ? `${delta > 0 ? "+" : ""}${delta}` : "+";
        handle.classList.toggle("resizing", delta !== 0);
      };
      const finish = finishEvent => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", finish);
        handle.removeEventListener("pointercancel", cancel);
        handle.textContent = "+";
        handle.classList.remove("resizing");
        if (finishEvent.type === "pointerup" && delta) {
          suppressClick = true;
          this.resizeMargin(kind, delta);
        }
      };
      const cancel = cancelEvent => finish(cancelEvent);
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", finish);
      handle.addEventListener("pointercancel", cancel);
    });
    return handle;
  }
  shiftDimension(sheet, kind, index, delta) {
    const property = SHEET_DIMENSIONS[kind].property, sizes = sheet[property];
    if (!sizes) return;
    const shifted = {};
    for (const [key, size] of Object.entries(sizes)) {
      const position = Number(key);
      if (delta > 0) shifted[position >= index ? position + delta : position] = size;
      else if (position !== index) shifted[position > index ? position + delta : position] = size;
    }
    if (Object.keys(shifted).length) sheet[property] = shifted;
    else delete sheet[property];
  }
  trimDimension(sheet, kind, limit) {
    const property = SHEET_DIMENSIONS[kind].property, sizes = sheet[property];
    if (!sizes) return;
    for (const index of Object.keys(sizes)) if (Number(index) >= limit) delete sizes[index];
    if (!Object.keys(sizes).length) delete sheet[property];
  }
  updateSelectionUI() {
    const range = this.selectionActive ? this.selectionCells() : null;
    this.container.querySelectorAll(".sheet-grid td").forEach(td => {
      const input = td.querySelector("input");
      const row = Number(input?.dataset.row), column = Number(input?.dataset.column);
      td.classList.toggle("range-selected", Boolean(range && row >= range.top && row <= range.bottom && column >= range.left && column <= range.right));
    });
    this.container.querySelectorAll(".sheet-grid thead th[data-column]:not(.sheet-column-margin), .sheet-grid tbody th[data-row]").forEach(header => {
      const column = Number(header.dataset.column), row = Number(header.dataset.row);
      header.classList.toggle("range-selected", Boolean(range && (this.selectionType === "column" && header.hasAttribute("data-column") && column >= range.left && column <= range.right || this.selectionType === "row" && header.hasAttribute("data-row") && row >= range.top && row <= range.bottom)));
    });
    const label = this.container.querySelector(".selection-range-label");
    if (label) label.textContent = range ? `${columnName(range.left)}${range.top + 1}:${columnName(range.right)}${range.bottom + 1}` : "—";
    const raw = this.model.sheets[this.sheet].rows[this.selectedRow]?.[this.selectedColumn];
    const style = raw && typeof raw === "object" ? raw.style || {} : {};
    const fontName = this.container.querySelector('[aria-label="Typeface"]');
    const fontSize = this.container.querySelector('[aria-label="Font size"]');
    if (fontName) fontName.value = style.fontName || "";
    if (fontSize) fontSize.value = style.fontSize ? String(style.fontSize) : "";
    for (const property of ["bold", "italic", "underline"]) {
      const button = this.container.querySelector(`[data-font-style="${property}"]`);
      if (button) button.setAttribute("aria-pressed", String(style[property] === true));
    }
  }
  setCellValue(sheet, row, column, value) {
    const previous = sheet.rows[row]?.[column] ?? null;
    const style = previous && typeof previous === "object" ? previous.style : null;
    if (style && Object.keys(style).length) {
      sheet.rows[row][column] = { ...cellContent(value), style: structuredClone(style) };
    } else sheet.rows[row][column] = value;
  }
  applyFontProperty(property, value) {
    if (!this.selectionActive) { this.error(new Error("Select cells before applying font formatting.")); return; }
    const { top, bottom, left, right } = this.selectionCells();
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          const previous = ensureCell(sheet, row, column);
          const content = cellContent(previous);
          const style = { ...(previous && typeof previous === "object" ? previous.style : {}) };
          if (value === null || value === "") delete style[property];
          else style[property] = value;
          sheet.rows[row][column] = Object.keys(style).length ? { ...content, style } : content.formula !== undefined ? content : content.value;
        }
      }
    });
  }
  selectionCells() {
    const { anchor, focus } = this.selection;
    const top = Math.min(anchor.row, focus.row), bottom = Math.max(anchor.row, focus.row);
    const left = Math.min(anchor.column, focus.column), right = Math.max(anchor.column, focus.column);
    return { top, bottom, left, right };
  }
  copySelection(event) {
    if (!this.selectionActive || !event.clipboardData) return;
    const clipboard = this.selectionClipboard();
    this.clipboard = clipboard;
    event.clipboardData.setData("text/plain", clipboard.text);
    event.clipboardData.setData(SHEET_CLIPBOARD_TYPE, JSON.stringify(clipboard.payload));
    event.preventDefault();
  }
  selectionClipboard() {
    const sheet = this.model.sheets[this.sheet];
    const { top, bottom, left, right } = this.selectionCells();
    const values = Array.from({ length: bottom - top + 1 }, (_, row) =>
      Array.from({ length: right - left + 1 }, (_, column) =>
        structuredClone(sheet.rows[top + row]?.[left + column] ?? null)
      )
    );
    const text = Array.from({ length: bottom - top + 1 }, (_, row) =>
      Array.from({ length: right - left + 1 }, (_, column) =>
        cellInput(values[row]?.[column] ?? null)
      ).join("\t")
    ).join("\n");
    return { text, payload: { top, left, values } };
  }
  async writeSelectionClipboard(cut = false) {
    if (!this.selectionActive) { this.error(new Error("Select cells before copying or cutting.")); return; }
    if (!navigator.clipboard?.writeText) { this.error(new Error("Clipboard access is unavailable in this browser context.")); return; }
    const clipboard = this.selectionClipboard();
    try {
      await navigator.clipboard.writeText(clipboard.text);
      this.clipboard = clipboard;
      if (cut) this.clearSelected();
    } catch (error) {
      this.error(new Error(`Could not ${cut ? "cut" : "copy"} to the clipboard: ${error.message}`));
    }
  }
  async pasteFromClipboard() {
    if (!navigator.clipboard?.readText) { this.error(new Error("Clipboard access is unavailable in this browser context.")); return; }
    try {
      const text = await navigator.clipboard.readText();
      const clipboard = this.clipboard?.text === text ? this.clipboard.payload : null;
      if (!text && !clipboard) return;
      this.pasteValues(text, clipboard, this.selectedRow, this.selectedColumn, this.selectionType);
    } catch (error) {
      this.error(new Error(`Could not read the clipboard: ${error.message}`));
    }
  }
  cutSelection(event) {
    this.copySelection(event);
    if (event.defaultPrevented) this.clearSelected();
  }
  pasteCells(event, row, column, axis) {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const text = clipboard.getData("text/plain");
    const serialized = clipboard.getData(SHEET_CLIPBOARD_TYPE);
    if (text === undefined || (!text && !serialized)) return;
    event.preventDefault();
    row ??= this.selectedRow;
    column ??= this.selectedColumn;
    if (axis === "row") { row = this.selectionCells().top; column = 0; }
    if (axis === "column") { row = 0; column = this.selectionCells().left; }
    let payload;
    if (serialized) {
      try { payload = JSON.parse(serialized); }
      catch (error) { this.error(new Error(`Could not read copied spreadsheet cells: ${error.message}`)); return; }
      if (!payload || !Array.isArray(payload.values) || !payload.values.length || payload.values.length > SHEET_LIMITS.rows ||
        !payload.values.every(values => Array.isArray(values) && values.length > 0 && values.length <= SHEET_LIMITS.columns) ||
        !Number.isInteger(payload.top) || payload.top < 0 || payload.top + payload.values.length > SHEET_LIMITS.rows ||
        !Number.isInteger(payload.left) || payload.left < 0 ||
        payload.values.some(values => payload.left + values.length > SHEET_LIMITS.columns)) {
        this.error(new Error("The copied spreadsheet range is invalid."));
        return;
      }
    }
    this.pasteValues(text, payload, row, column);
  }
  pasteValues(text, payload, row = this.selectedRow, column = this.selectedColumn, axis) {
    if (axis === "row") { row = this.selectionCells().top; column = 0; }
    if (axis === "column") { row = 0; column = this.selectionCells().left; }
    const pasted = payload?.values ?? text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").map(line => line.split("\t"));
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      if (row + pasted.length > SHEET_LIMITS.rows || pasted.some(values => column + values.length > SHEET_LIMITS.columns)) throw new Error("Pasted cells exceed sheet limits.");
      for (let rowOffset = 0; rowOffset < pasted.length; rowOffset++) {
        for (let columnOffset = 0; columnOffset < pasted[rowOffset].length; columnOffset++) {
          ensureCell(sheet, row + rowOffset, column + columnOffset);
          const value = payload ? pasted[rowOffset][columnOffset] : inputCell(pasted[rowOffset][columnOffset]);
          const next = payload && value && typeof value === "object" && typeof value.formula === "string"
            ? { ...value, formula: expandFormula(value.formula, row - payload.top, column - payload.left) }
            : value;
          sheet.rows[row + rowOffset][column + columnOffset] = structuredClone(next);
        }
      }
    });
  }
  startSelectionDrag(kind, row, column, event) {
    if (!event.dataTransfer || this.invalid.size) {
      event.preventDefault();
      if (this.invalid.size) this.error(new Error("Correct the invalid cell input before moving cells."));
      return;
    }
    if (kind === "row") {
      const range = this.selectionActive && this.selectionType === "row" ? this.selectionCells() : null;
      if (!range || row < range.top || row > range.bottom) this.selectRow(row, event.shiftKey);
    } else if (kind === "column") {
      const range = this.selectionActive && this.selectionType === "column" ? this.selectionCells() : null;
      if (!range || column < range.left || column > range.right) this.selectColumn(column, event.shiftKey);
    }
    else {
      const selected = this.selectionActive && this.selectionType === "range"
        ? this.selectionCells()
        : this.selectionActive && this.selectionType === "cell" && this.selectedRow === row && this.selectedColumn === column
          ? this.selectionCells()
          : null;
      if (!selected || row < selected.top || row > selected.bottom || column < selected.left || column > selected.right) this.selectCell(row, column);
    }
    const range = this.selectionCells();
    this.draggingSelection = {
      kind,
      top: range.top,
      bottom: range.bottom,
      left: range.left,
      right: range.right,
      values: this.model.sheets[this.sheet].rows.slice(range.top, range.bottom + 1).map(values =>
        structuredClone(values.slice(range.left, range.right + 1))
      ),
    };
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(SHEET_DRAG_TYPE, "move");
    event.currentTarget.classList.add("dragging");
  }
  canDropSelection(kind, event) {
    const source = this.draggingSelection;
    if (!source || !event.dataTransfer?.types.includes(SHEET_DRAG_TYPE)) return false;
    return source.kind === "cells" || source.kind === kind;
  }
  dragOverSelection(kind, event) {
    if (!this.canDropSelection(kind, event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    event.currentTarget.classList.add("drag-target");
  }
  dropSelection(kind, row, column, event) {
    if (!this.canDropSelection(kind, event)) return;
    event.preventDefault();
    const source = this.draggingSelection;
    this.endSelectionDrag();
    if (source.kind === "cells") this.moveCells(source, row, column);
    else if (source.kind === "row") this.moveRows(source.top, source.bottom - source.top + 1, row);
    else this.moveColumns(source.left, source.right - source.left + 1, column);
  }
  endSelectionDrag(event) {
    event?.currentTarget.classList.remove("dragging");
    this.container.querySelectorAll(".dragging, .drag-target").forEach(element => element.classList.remove("dragging", "drag-target"));
    this.draggingSelection = null;
  }
  moveCells(source, row, column) {
    const height = source.bottom - source.top + 1, width = source.right - source.left + 1;
    if (row === source.top && column === source.left) return;
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      if (row < 0 || column < 0 || row + height > SHEET_LIMITS.rows || column + width > SHEET_LIMITS.columns) throw new Error("Moved cells exceed sheet limits.");
      for (let sourceRow = source.top; sourceRow <= source.bottom; sourceRow++) {
        for (let sourceColumn = source.left; sourceColumn <= source.right; sourceColumn++) {
          ensureCell(sheet, sourceRow, sourceColumn);
          sheet.rows[sourceRow][sourceColumn] = null;
        }
      }
      for (let rowOffset = 0; rowOffset < height; rowOffset++) {
        for (let columnOffset = 0; columnOffset < width; columnOffset++) {
          const value = source.values[rowOffset][columnOffset] ?? null;
          const next = value && typeof value === "object" && typeof value.formula === "string"
            ? { ...value, formula: expandFormula(value.formula, row + rowOffset - source.top, column + columnOffset - source.left) }
            : value;
          sheet.rows[row + rowOffset][column + columnOffset] = next;
        }
      }
      this.page = Math.floor(row / 30);
      this.selectCell(row, column);
      if (height > 1 || width > 1) {
        this.selection.focus = { row: row + height - 1, column: column + width - 1 };
        this.selectionType = "range";
        this.updateSelectionUI();
      }
    });
  }
  moveRows(from, count, to) {
    const sheet = this.model.sheets[this.sheet];
    if (to < 0 || to > sheet.rows.length) {
      this.error(new Error(to < 0 ? "This row is already first." : "This row is already last."));
      return;
    }
    if (to >= from && to <= from + count) return;
    this.perform(() => {
      const destination = to > from ? to - count : to;
      const rows = sheet.rows.splice(from, count);
      sheet.rows.splice(destination, 0, ...rows);
      this.moveDimensionRange(sheet, "row", from, count, to);
      this.selectedRow = destination;
      this.page = Math.floor(destination / 30);
      this.selectRow(destination);
      if (count > 1) {
        this.selection.focus.row = destination + count - 1;
        this.updateSelectionUI();
      }
    });
  }
  moveColumns(from, count, to) {
    const sheet = this.model.sheets[this.sheet], columns = columnCount(sheet);
    if (to < 0 || to > columns) {
      this.error(new Error(to < 0 ? "This column is already first." : "This column is already last."));
      return;
    }
    if (to >= from && to <= from + count) return;
    this.perform(() => {
      const destination = to > from ? to - count : to;
      for (const row of sheet.rows) {
        while (row.length < columns) row.push(null);
        const values = row.splice(from, count);
        row.splice(destination, 0, ...values);
      }
      this.moveDimensionRange(sheet, "column", from, count, to);
      this.selectedColumn = destination;
      this.selectColumn(destination);
      if (count > 1) {
        this.selection.focus.column = destination + count - 1;
        this.updateSelectionUI();
      }
    });
  }
  applyToSelection(text) {
    if (!this.selectionActive) { this.error(new Error("Select cells before applying a value or formula.")); return; }
    const { anchor } = this.selection;
    const { top, bottom, left, right } = this.selectionCells();
    this.perform(() => {
      const value = inputCell(text);
      const sheet = this.model.sheets[this.sheet];
      if (bottom >= SHEET_LIMITS.rows || right >= SHEET_LIMITS.columns) throw new Error("Selection exceeds sheet limits.");
      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          ensureCell(sheet, row, column);
          const next = value && typeof value === "object"
            ? { formula: expandFormula(value.formula, row - anchor.row, column - anchor.column) }
            : value;
          this.setCellValue(sheet, row, column, next);
        }
      }
    });
  }
  insertRow(index = this.selectedRow) {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = columnCount(sheet);
      if (sheet.rows.length >= SHEET_LIMITS.rows) throw new Error("Each sheet is limited to 2,000 rows.");
      const rowIndex = Math.max(0, Math.min(index, sheet.rows.length));
      sheet.rows.splice(rowIndex, 0, Array(columns).fill(null));
      this.shiftDimension(sheet, "row", rowIndex, 1);
      this.selectedRow = rowIndex;
      this.page = Math.floor(rowIndex / 30);
    });
  }
  deleteRow() {
    const { top, bottom } = this.selectionActive && this.selectionType === "row"
      ? this.selectionCells()
      : { top: this.selectedRow, bottom: this.selectedRow };
    this.deleteRows(top, bottom - top + 1);
  }
  deleteRows(first, count) {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      if (count < 1 || sheet.rows.length - count < 1) throw new Error("Keep at least one row.");
      const row = Math.min(first, sheet.rows.length - count);
      sheet.rows.splice(row, count);
      this.removeDimensionRange(sheet, "row", row, count);
      this.selectedRow = row;
      this.page = Math.floor(this.selectedRow / 30);
      this.selectRow(row);
    });
  }
  insertColumn() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = columnCount(sheet);
      if (columns >= SHEET_LIMITS.columns) throw new Error("Each sheet is limited to 100 columns.");
      if (!sheet.rows.length) sheet.rows.push([]);
      sheet.rows.forEach(row => { while (row.length < columns) row.push(null); row.splice(Math.min(this.selectedColumn, row.length), 0, null); });
      this.shiftDimension(sheet, "column", this.selectedColumn, 1);
    });
  }
  deleteColumn() {
    const { left, right } = this.selectionActive && this.selectionType === "column"
      ? this.selectionCells()
      : { left: this.selectedColumn, right: this.selectedColumn };
    this.deleteColumns(left, right - left + 1);
  }
  deleteColumns(first, count) {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = columnCount(sheet);
      if (count < 1 || columns - count < 1) throw new Error("Keep at least one column.");
      const column = Math.min(first, columns - count);
      sheet.rows.forEach(row => row.splice(column, count));
      this.removeDimensionRange(sheet, "column", column, count);
      this.selectedColumn = column;
      this.selectColumn(column);
    });
  }
  duplicateRow() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      if (sheet.rows.length >= SHEET_LIMITS.rows) throw new Error("Each sheet is limited to 2,000 rows.");
      const index = Math.min(this.selectedRow, sheet.rows.length - 1);
      sheet.rows.splice(index + 1, 0, structuredClone(sheet.rows[index]));
      this.shiftDimension(sheet, "row", index + 1, 1);
      const height = sheet.rowHeights?.[index];
      if (height !== undefined) sheet.rowHeights[index + 1] = height;
      this.selectedRow = index + 1; this.page = Math.floor(this.selectedRow / 30);
    });
  }
  duplicateColumn() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = columnCount(sheet);
      if (columns >= SHEET_LIMITS.columns) throw new Error("Each sheet is limited to 100 columns.");
      sheet.rows.forEach(row => { while (row.length < columns) row.push(null); row.splice(Math.min(this.selectedColumn + 1, row.length), 0, structuredClone(row[Math.min(this.selectedColumn, row.length - 1)])); });
      const index = this.selectedColumn + 1;
      this.shiftDimension(sheet, "column", index, 1);
      const width = sheet.columnWidths?.[this.selectedColumn];
      if (width !== undefined) sheet.columnWidths[index] = width;
    });
  }
  clearSelected() {
    if (!this.selectionActive) { this.error(new Error("Select cells before clearing them.")); return; }
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      const { top, bottom, left, right } = this.selectionCells();
      for (let row = top; row <= bottom; row++) {
        if (!sheet.rows[row]) continue;
        for (let column = left; column <= right; column++) {
          if (column < sheet.rows[row].length) sheet.rows[row][column] = null;
        }
      }
    });
  }
  deleteSelected() {
    if (!this.selectionActive) { this.error(new Error("Select cells, rows, or columns before deleting.")); return; }
    if (this.selectionType === "row") { this.deleteRow(); return; }
    if (this.selectionType === "column") { this.deleteColumn(); return; }
    this.clearSelected();
  }
  removeDimensionRange(sheet, kind, first, count) {
    const property = SHEET_DIMENSIONS[kind].property, sizes = sheet[property];
    if (!sizes) return;
    const shifted = {};
    for (const [key, size] of Object.entries(sizes)) {
      const index = Number(key);
      if (index < first) shifted[index] = size;
      else if (index >= first + count) shifted[index - count] = size;
    }
    if (Object.keys(shifted).length) sheet[property] = shifted;
    else delete sheet[property];
  }
  moveRow(direction) {
    this.moveRows(this.selectedRow, 1, this.selectedRow + (direction < 0 ? -1 : 2));
  }
  moveDimensionRange(sheet, kind, from, count, to) {
    const dimension = SHEET_DIMENSIONS[kind], sizes = sheet[dimension.property];
    if (!sizes) return;
    const destination = to > from ? to - count : to;
    const moved = {};
    for (const [key, size] of Object.entries(sizes)) {
      const index = Number(key);
      let next = index;
      if (index >= from && index < from + count) next = destination + index - from;
      else if (destination < from && index >= destination && index < from) next = index + count;
      else if (destination > from && index >= from + count && index < destination + count) next = index - count;
      moved[next] = size;
    }
    if (Object.keys(moved).length) sheet[dimension.property] = moved;
    else delete sheet[dimension.property];
  }
  fillFormula(endRow, endColumn) {
    if (!this.fillSource) return;
    const { row: sourceRow, column: sourceColumn } = this.fillSource;
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      const top = Math.min(sourceRow, endRow), bottom = Math.max(sourceRow, endRow);
      const left = Math.min(sourceColumn, endColumn), right = Math.max(sourceColumn, endColumn);
      if (bottom - top > SHEET_LIMITS.rows || right - left > SHEET_LIMITS.columns) throw new Error("Formula fill exceeds sheet limits.");
      for (let r = top; r <= bottom; r++) {
        for (let c = left; c <= right; c++) {
          if (r === sourceRow && c === sourceColumn) continue;
          ensureCell(sheet, r, c);
          const source = sheet.rows[sourceRow]?.[sourceColumn] ?? null;
          if (source && typeof source === "object" && typeof source.formula === "string") {
            sheet.rows[r][c] = { formula: expandFormula(source.formula, r - sourceRow, c - sourceColumn), ...(source.style ? { style: structuredClone(source.style) } : {}) };
          } else {
            sheet.rows[r][c] = structuredClone(source);
          }
        }
      }
    });
  }
  moveColumn(direction) {
    this.moveColumns(this.selectedColumn, 1, this.selectedColumn + (direction < 0 ? -1 : 2));
  }
  render() {
    const sheet = this.model.sheets[this.sheet];
    const rows = Math.max(1, sheet.rows.length), columns = columnCount(sheet);
    const calculate = workbookCalculator(sheet, this.api);
    const toolbar = node("div", undefined, "productivity-toolbar spreadsheet-toolbar");
    const group = (label, ...children) => {
      const wrapper = node("div", undefined, "productivity-toolbar-group");
      wrapper.setAttribute("role", "group");
      wrapper.setAttribute("aria-label", label);
      wrapper.append(...children);
      return wrapper;
    };
    const select = node("select"); select.setAttribute("aria-label", "Current worksheet");
    this.model.sheets.forEach((value, i) => select.add(new Option(value.name, i)));
    select.value = this.sheet;
    select.addEventListener("change", () => { this.sheet = Number(select.value); this.page = 0; this.render(); });
    const name = field("Sheet name", sheet.name, () => {});
    name.input.setAttribute("aria-label", "Worksheet name");
    name.input.placeholder = "Sheet name";
    name.input.maxLength = 31;
    name.input.addEventListener("change", () => this.perform(() => { sheet.name = name.input.value.trim(); }));
    const functionMenu = node("select"); functionMenu.setAttribute("aria-label", "Insert spreadsheet function"); functionMenu.title = "Insert spreadsheet function";
    functionMenu.add(new Option("ƒx", ""));
    const functionGroups = SPREADSHEET_FUNCTION_GROUPS;
    for (const [groupName, functions] of Object.entries(functionGroups)) {
      const group = document.createElement("optgroup"); group.label = groupName;
      functions.forEach(([label, template]) => group.append(new Option(label, template)));
      functionMenu.append(group);
    }
    functionMenu.addEventListener("change", () => { this.insertFunction(functionMenu.value); functionMenu.value = ""; });

    const rowActions = [["Insert row", () => this.insertRow()], ["Delete selected rows", () => this.deleteRow()], ["Duplicate row", () => this.duplicateRow()], ["Move row up", () => this.moveRow(-1)], ["Move row down", () => this.moveRow(1)]];
    const rowMenu = node("select"); rowMenu.setAttribute("aria-label", "Row operations"); rowMenu.title = "Row operations"; rowMenu.add(new Option("↕ Row…", ""));
    rowActions.forEach(([label]) => rowMenu.add(new Option(label, label)));
    rowMenu.addEventListener("change", () => { rowActions.find(([label]) => label === rowMenu.value)?.[1](); rowMenu.value = ""; });

    const columnMenu = node("select"); columnMenu.setAttribute("aria-label", "Column operations"); columnMenu.title = "Column operations"; columnMenu.add(new Option("↔ Column…", ""));
    const columnActions = [["Insert column", () => this.insertColumn()], ["Delete selected columns", () => this.deleteColumn()], ["Duplicate column", () => this.duplicateColumn()], ["Move column left", () => this.moveColumn(-1)], ["Move column right", () => this.moveColumn(1)]];
    columnActions.forEach(([label]) => columnMenu.add(new Option(label, label)));
    columnMenu.addEventListener("change", () => { columnActions.find(([label]) => label === columnMenu.value)?.[1](); columnMenu.value = ""; });

    const fontName = node("input");
    fontName.setAttribute("aria-label", "Typeface");
    fontName.setAttribute("list", "fontChoices");
    fontName.maxLength = 120;
    fontName.placeholder = "Aa Typeface";
    fontName.addEventListener("change", () => {
      const value = fontName.value.trim();
      if (value && !/^[\p{L}\p{N} ._+()&'-]+$/u.test(value)) { this.error(new Error("Enter a valid typeface name.")); return; }
      this.applyFontProperty("fontName", value);
    });
    fontName.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); fontName.blur(); }
    });
    const fontSize = node("select");
    fontSize.setAttribute("aria-label", "Font size");
    fontSize.add(new Option("A↕ Size", ""));
    [8, 9, 10, 11, 12, 14, 16, 18, 24, 36, 48, 72].forEach(size => fontSize.add(new Option(`${size} pt`, size)));
    fontSize.addEventListener("change", () => this.applyFontProperty("fontSize", fontSize.value ? Number(fontSize.value) : null));
    const fontStyles = ["bold", "italic", "underline"].map(property => {
      const label = property[0].toUpperCase() + property.slice(1);
      const button = action(label[0], () => {
        const raw = this.model.sheets[this.sheet].rows[this.selectedRow]?.[this.selectedColumn];
        const current = raw && typeof raw === "object" ? raw.style?.[property] === true : false;
        this.applyFontProperty(property, !current);
      });
      button.dataset.fontStyle = property;
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", label);
      button.title = label;
      if (property === "bold") button.style.fontWeight = "700";
      if (property === "italic") button.style.fontStyle = "italic";
      if (property === "underline") button.style.textDecoration = "underline";
      return button;
    });

    const selectionInput = node("input");
    selectionInput.type = "text";
    selectionInput.setAttribute("aria-label", "Value or formula for selected cells");
    selectionInput.placeholder = "Value or =formula";
    const selectedCells = this.selectionCells();
    const selectionLabel = node("span", `${columnName(selectedCells.left)}${selectedCells.top + 1}:${columnName(selectedCells.right)}${selectedCells.bottom + 1}`, "selection-range-label");

    toolbar.append(
      group("Font", fontName, fontSize, ...fontStyles),
      group("Clipboard",
        iconAction("Cut selection", "cut", () => this.writeSelectionClipboard(true)),
        iconAction("Copy selection", "copy", () => this.writeSelectionClipboard()),
        iconAction("Paste from clipboard", "paste", () => this.pasteFromClipboard())
      ),
      group("Formula", node("span", selectionLabel, "selection-range-label"), selectionInput, iconAction("Apply to selection", "apply", () => this.applyToSelection(selectionInput.value)), iconAction("Clear selection", "clear", () => this.clearSelected()), iconAction("Delete selection", "deleteCells", () => this.deleteSelected()), functionMenu),
      group("Worksheet", select, name.input,
        iconAction("Add worksheet", "sheet", () => this.perform(() => {
          if (this.model.sheets.length >= SHEET_LIMITS.sheets) throw new Error("A workbook can contain up to 20 sheets.");
          let i = this.model.sheets.length + 1; while (this.model.sheets.some(s => s.name === `Sheet ${i}`)) i++;
          this.model.sheets.push({ name: `Sheet ${i}`, rows: Array.from({ length: 20 }, () => Array(8).fill(null)) });
          this.sheet = this.model.sheets.length - 1; this.page = 0;
        })),
        iconAction("Delete worksheet", "delete", async () => {
          if (this.model.sheets.length === 1) { this.error(new Error("Keep at least one worksheet.")); return; }
          if (!await this.confirm("Delete this worksheet?", "All cells in this worksheet will be removed. The shared copy is unchanged until you save.")) return;
          this.perform(() => { this.model.sheets.splice(this.sheet, 1); this.sheet = Math.max(0, this.sheet - 1); this.page = 0; });
        }),
        rowMenu,
        columnMenu
      )
    );
    const result = node("output", "Select a cell to inspect its calculated value.", "cell-result");
    result.setAttribute("aria-live", "polite");
    const table = node("table", undefined, "sheet-grid");
    const colgroup = node("colgroup");
    const rowHeaderColumn = node("col");
    rowHeaderColumn.style.width = "56px";
    colgroup.append(rowHeaderColumn);
    for (let c = 0; c < columns; c++) {
      const col = node("col");
      col.dataset.column = c;
      col.style.width = `${sheet.columnWidths?.[c] ?? SHEET_DIMENSIONS.column.default}px`;
      colgroup.append(col);
    }
    const marginColumn = node("col");
    marginColumn.style.width = "16px";
    colgroup.append(marginColumn);
    table.append(colgroup);
    const head = node("thead"), headings = node("tr");
    headings.append(node("th", ""));
    for (let c = 0; c < columns; c++) {
      const th = node("th", columnName(c));
      th.scope = "col";
      th.tabIndex = 0;
      th.dataset.column = c;
      th.addEventListener("click", event => { if (!event.target.closest(".sheet-resize-handle")) this.selectColumn(c); });
      th.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.selectColumn(c); }
      });
      th.draggable = true;
      th.title = "Select column; drag to move";
      th.addEventListener("copy", event => this.copySelection(event));
      th.addEventListener("cut", event => this.cutSelection(event));
      th.addEventListener("paste", event => this.pasteCells(event, undefined, undefined, "column"));
      th.addEventListener("dragstart", event => {
        if (event.target.closest(".sheet-resize-handle")) { event.preventDefault(); return; }
        this.startSelectionDrag("column", 0, c, event);
      });
      th.addEventListener("dragend", event => this.endSelectionDrag(event));
      th.addEventListener("dragover", event => this.dragOverSelection("column", event));
      th.addEventListener("dragleave", event => event.currentTarget.classList.remove("drag-target"));
      th.addEventListener("drop", event => this.dropSelection("column", 0, c, event));
      th.append(this.resizeHandle("column", c, colgroup.children[c + 1]));
      headings.append(th);
    }
    const columnMargin = node("th");
    columnMargin.className = "sheet-column-margin";
    columnMargin.scope = "col";
    columnMargin.dataset.column = columns - 1;
    columnMargin.setAttribute("aria-label", `${columnName(columns - 1)} (column controls)`);
    columnMargin.append(this.marginHandle("column", sheet.columnWidths?.[columns - 1] ?? SHEET_DIMENSIONS.column.default));
    headings.append(columnMargin);
    head.append(headings); table.append(head);
    const body = node("tbody");
    for (let r = this.page * 30; r < Math.min(rows, (this.page + 1) * 30); r++) {
      const tr = node("tr"), th = node("th", String(r + 1));
      tr.style.height = `${sheet.rowHeights?.[r] ?? SHEET_DIMENSIONS.row.default}px`;
      th.scope = "row";
      th.tabIndex = 0;
      th.dataset.row = r;
      th.addEventListener("click", event => { if (!event.target.closest(".sheet-resize-handle")) this.selectRow(r, event.shiftKey); });
      th.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.selectRow(r); }
      });
      th.draggable = true;
      th.title = "Select row; drag to move";
      th.addEventListener("copy", event => this.copySelection(event));
      th.addEventListener("cut", event => this.cutSelection(event));
      th.addEventListener("paste", event => this.pasteCells(event, undefined, undefined, "row"));
      th.addEventListener("dragstart", event => {
        if (event.target.closest(".sheet-resize-handle")) { event.preventDefault(); return; }
        this.startSelectionDrag("row", r, 0, event);
      });
      th.addEventListener("dragend", event => this.endSelectionDrag(event));
      th.addEventListener("dragover", event => this.dragOverSelection("row", event));
      th.addEventListener("dragleave", event => event.currentTarget.classList.remove("drag-target"));
      th.addEventListener("drop", event => this.dropSelection("row", r, 0, event));
      th.append(this.resizeHandle("row", r, tr));
      tr.append(th);
      for (let c = 0; c < columns; c++) {
        const td = node("td"), input = node("input");
        const key = `${sheet.name}:${r}:${c}`;
        const raw = sheet.rows[r]?.[c] ?? null;
        const computed = calculate(r, c);
        input.value = raw && typeof raw === "object" ? computed.error || String(computed.value ?? "") : cellInput(raw);
        const style = raw && typeof raw === "object" ? raw.style || {} : {};
        if (style.fontName) input.style.fontFamily = `"${style.fontName}"`;
        if (style.fontSize) input.style.fontSize = `${style.fontSize}pt`;
        if (style.bold !== undefined) input.style.fontWeight = style.bold ? "700" : "400";
        if (style.italic !== undefined) input.style.fontStyle = style.italic ? "italic" : "normal";
        if (style.underline !== undefined) input.style.textDecoration = style.underline ? "underline" : "none";
        if (this.invalid.has(key)) { input.value = this.invalid.get(key); input.setAttribute("aria-invalid", "true"); }
        input.setAttribute("aria-label", `${columnName(c)}${r + 1}`);
        input.dataset.row = r;
        input.dataset.column = c;
        input.spellcheck = false;
        input.addEventListener("focus", () => { this.selectedRow = r; this.selectedColumn = c; });
        input.addEventListener("click", event => this.selectCell(r, c, event.shiftKey));
        input.addEventListener("copy", event => this.copySelection(event));
        input.addEventListener("cut", event => this.cutSelection(event));
        td.addEventListener("dragover", event => this.dragOverSelection("cells", event));
        td.addEventListener("dragleave", event => event.currentTarget.classList.remove("drag-target"));
        td.addEventListener("drop", event => this.dropSelection("cells", r, c, event));
        input.addEventListener("keydown", event => {
          const directions = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
          if (event.key === "Escape") { this.selectCell(r, c); return; }
          const direction = directions[event.key];
          if (!direction) return;
          const row = r + direction[0], column = c + direction[1];
          if (row < 0 || column < 0 || column >= SHEET_LIMITS.columns || row >= SHEET_LIMITS.rows) return;
          const nextPage = Math.floor(row / 30);
          if (nextPage !== this.page) this.page = nextPage;
          event.preventDefault();
          this.selectCell(row, column, event.shiftKey);
          this.render();
          this.container.querySelector(`[data-row="${row}"][data-column="${column}"]`)?.focus();
        });
        input.addEventListener("focus", () => {
          input.value = this.invalid.has(key) ? this.invalid.get(key) : cellInput(sheet.rows[r]?.[c] ?? null);
          const current = calculate(r, c);
          result.textContent = `${columnName(c)}${r + 1} · ${current.error || String(current.value ?? "Empty cell")}`;
        });
        input.addEventListener("input", () => {
          try {
            const value = inputCell(input.value);
            const previous = sheet.rows[r]?.[c] ?? null;
            ensureCell(sheet, r, c);
            this.setCellValue(sheet, r, c, value);
            try { validateWorkbook(this.model); } catch (error) { sheet.rows[r][c] = previous; throw error; }
            this.invalid.delete(key);
            input.removeAttribute("aria-invalid");
            this.changed();
            const current = workbookCalculator(sheet, this.api)(r, c);
            result.textContent = `${columnName(c)}${r + 1} · ${current.error || String(current.value ?? "Empty cell")}`;
          } catch (error) {
            this.invalid.set(key, input.value);
            input.setAttribute("aria-invalid", "true");
            result.textContent = error.message;
            this.changed();
          }
        });
        input.addEventListener("change", () => this.render());
        input.addEventListener("paste", event => this.pasteCells(event, r, c));
        const moveHandle = node("button", "↕", "sheet-cell-move-handle");
        moveHandle.type = "button";
        moveHandle.draggable = true;
        moveHandle.title = "Drag to move selected cells";
        moveHandle.setAttribute("aria-label", `Move selected cells from ${columnName(c)}${r + 1}`);
        moveHandle.addEventListener("dragstart", event => this.startSelectionDrag("cells", r, c, event));
        moveHandle.addEventListener("dragend", event => this.endSelectionDrag(event));
        if (raw && typeof raw === "object" && typeof raw.formula === "string") {
          const handle = node("button", undefined, "formula-fill-handle");
          handle.type = "button"; handle.title = "Drag to fill formula";
          handle.setAttribute("aria-label", `Fill formula ${columnName(c)}${r + 1}`);
          handle.addEventListener("pointerdown", event => {
            event.preventDefault(); event.stopPropagation();
            this.fillSource = { row: r, column: c };
            handle.setPointerCapture?.(event.pointerId);
            handle.classList.add("dragging");
          });
          handle.addEventListener("pointermove", event => {
            if (!this.fillSource) return;
            const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("input[aria-label]");
            if (target?.getAttribute("aria-label")?.match(/^[A-Z]+[0-9]+$/)) {
              const label = target.getAttribute("aria-label");
              const match = label.match(/^([A-Z]+)([0-9]+)$/);
              if (match) {
                let column = 0; for (const character of match[1]) column = column * 26 + character.charCodeAt(0) - 64;
                this.fillTarget = { row: Number(match[2]) - 1, column: column - 1 };
              }
            }
          });
          handle.addEventListener("pointerup", event => {
            event.preventDefault(); event.stopPropagation();
            if (this.fillTarget) this.fillFormula(this.fillTarget.row, this.fillTarget.column);
            this.fillSource = null; this.fillTarget = null; handle.classList.remove("dragging");
          });
          handle.addEventListener("pointercancel", () => { this.fillSource = null; this.fillTarget = null; handle.classList.remove("dragging"); });
          td.append(input, handle, moveHandle);
        } else td.append(input, moveHandle);
        tr.append(td);
      }
      tr.append(node("td", undefined, "sheet-right-margin"));
      body.append(tr);
    }
    table.append(body);
    if ((this.page + 1) * 30 >= rows) {
      const foot = node("tfoot"), marginRow = node("tr");
      const rowHeader = node("th");
      rowHeader.className = "sheet-row-end-header";
      rowHeader.scope = "row";
      rowHeader.dataset.row = rows - 1;
      rowHeader.setAttribute("aria-label", `${rows} (row controls)`);
      rowHeader.addEventListener("copy", event => this.copySelection(event));
      rowHeader.addEventListener("cut", event => this.cutSelection(event));
      rowHeader.addEventListener("paste", event => this.pasteCells(event, undefined, undefined, "row"));
      rowHeader.append(this.marginHandle("row", sheet.rowHeights?.[rows - 1] ?? SHEET_DIMENSIONS.row.default));
      const marginCell = node("td");
      marginCell.colSpan = columns + 1;
      marginRow.append(rowHeader, marginCell);
      foot.append(marginRow);
      table.append(foot);
    }
    const scroll = node("div", undefined, "sheet-scroll");
    scroll.append(table);
    const footer = node("div", undefined, "productivity-toolbar");
    const previous = action("Previous rows", () => { this.page--; this.render(); }); previous.disabled = this.page === 0;
    const next = action("Next rows", () => { this.page++; this.render(); }); next.disabled = (this.page + 1) * 30 >= rows;
    footer.append(previous, node("span", `Rows ${this.page * 30 + 1}–${Math.min(rows, (this.page + 1) * 30)} of ${rows} · ${columns} columns`), next);
    this.container.replaceChildren(toolbar, result, scroll, footer, node("p", "Use the + controls pinned after the final row in the row-header gutter and at the right end of the column headers to append one; drag them to add or remove trailing rows or columns. The row control is available on the last page and stays visible while scrolling. Contracting removes trailing contents. Drag row or column header edges to resize; click a header to select the entire row or column. Clicking outside the spreadsheet clears its selection. Choose a typeface, size, or text style to format the selected cells. Font formatting is saved in Folio JSON; other export formats may not preserve it. Enter =SUM(A1:A5) or other common same-sheet formulas. Focus a formula cell and drag its green fill handle to copy and expand relative references. Shift-click or use Shift+arrow keys to select a range, then apply a value or formula to every selected cell. Prefix text with ' to avoid number/formula conversion. Cross-sheet, external, array, and unsupported formulas show errors.", "productivity-help"));
    this.updateSelectionUI();
  }
  clearSelection() {
    if (!this.selectionActive) return;
    this.selectionActive = false;
    this.updateSelectionUI();
  }
  destroy() {
    document.removeEventListener("pointerdown", this.handleOutsidePointer);
    this.container.replaceChildren();
  }
}

export class PresentationEditor {
  constructor(container, value, onChange, onError, onConfirm) {
    this.container = container;
    this.model = structuredClone(value);
    this.changed = onChange;
    this.error = onError;
    this.confirm = onConfirm;
    this.current = 0;
    this.render();
  }
  value() { return validatePresentation(this.model); }
  render() {
    const slide = this.model.slides[this.current];
    const toolbar = node("div", undefined, "productivity-toolbar");
    const theme = node("select"); theme.setAttribute("aria-label", "Presentation theme");
    for (const name of ["sage", "cream", "midnight"]) theme.add(new Option(name[0].toUpperCase() + name.slice(1), name));
    theme.value = this.model.theme;
    theme.addEventListener("change", () => { this.model.theme = theme.value; this.changed(); this.render(); });
    toolbar.append(theme, action("+ Slide", () => {
      if (this.model.slides.length >= 200) { this.error(new Error("Presentations are limited to 200 slides.")); return; }
      this.model.slides.splice(this.current + 1, 0, { title: "New slide", body: "", notes: "" }); this.current++; this.changed(); this.render();
    }), action("Duplicate", () => {
      if (this.model.slides.length >= 200) { this.error(new Error("Presentations are limited to 200 slides.")); return; }
      this.model.slides.splice(this.current + 1, 0, structuredClone(slide)); this.current++; this.changed(); this.render();
    }), action("Move earlier", () => this.move(-1)), action("Move later", () => this.move(1)), action("Delete slide", async () => {
      if (this.model.slides.length === 1) { this.error(new Error("Keep at least one slide.")); return; }
      if (!await this.confirm("Delete this slide?", "This slide and its speaker notes will be removed. The shared copy is unchanged until you save.")) return;
      this.model.slides.splice(this.current, 1); this.current = Math.max(0, this.current - 1); this.changed(); this.render();
    }));
    const navigation = node("nav", undefined, "slide-list"); navigation.setAttribute("aria-label", "Slides");
    this.model.slides.forEach((item, index) => {
      const button = action(`${index + 1}. ${item.title || "Untitled"}`, () => { this.current = index; this.render(); });
      if (index === this.current) button.setAttribute("aria-current", "step");
      navigation.append(button);
    });
    const preview = node("div", undefined, "slide-preview");
    preview.setAttribute("aria-label", "Slide preview");
    const [background, foreground] = slideColors(this.model.theme);
    preview.style.backgroundColor = `#${background}`; preview.style.color = `#${foreground}`;
    const heading = node("h2", slide.title), text = node("p", slide.body);
    preview.append(heading, text);
    const title = field("Slide title", slide.title, value => { slide.title = value; heading.textContent = value; this.changed(); navigation.children[this.current].textContent = `${this.current + 1}. ${value || "Untitled"}`; });
    title.input.maxLength = 300;
    const content = field("Slide body", slide.body, value => { slide.body = value; text.textContent = value; this.changed(); }, true);
    content.input.maxLength = 20000; content.input.rows = 7;
    const notes = field("Speaker notes", slide.notes, value => { slide.notes = value; this.changed(); }, true);
    notes.input.maxLength = 20000; notes.input.rows = 3;
    const fields = node("div", undefined, "slide-fields"); fields.append(title.wrapper, content.wrapper, notes.wrapper);
    const workspace = node("div", undefined, "slide-workspace"); workspace.append(navigation, preview);
    this.container.replaceChildren(toolbar, node("p", `Slide ${this.current + 1} of ${this.model.slides.length} · Simple 16:9 text layout; preview scrolls long content.`, "productivity-help"), workspace, fields);
  }
  move(direction) {
    const next = this.current + direction;
    if (next < 0 || next >= this.model.slides.length) { this.error(new Error("This slide is already at the edge of the deck.")); return; }
    [this.model.slides[next], this.model.slides[this.current]] = [this.model.slides[this.current], this.model.slides[next]];
    this.current = next; this.changed(); this.render();
  }
  destroy() { this.container.replaceChildren(); }
}
