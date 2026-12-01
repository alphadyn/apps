import { cellInput, inputCell, columnName, expandFormula, SPREADSHEET_FUNCTION_GROUPS, workbookCalculator, validateWorkbook, SHEET_LIMITS } from "./spreadsheet.js?v=5";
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
function field(label, value, callback, multiline = false) {
  const wrapper = node("label", label);
  const input = node(multiline ? "textarea" : "input");
  input.value = value;
  input.addEventListener("input", () => callback(input.value));
  wrapper.append(input);
  return { wrapper, input };
}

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
    try { callback(); validateWorkbook(this.model); this.invalid.clear(); this.changed(); }
    catch (error) { this.model = previous; this.sheet = previousSheet; this.page = previousPage; this.error(error); }
    this.render();
  }
  insertFunction(template) {
    if (!template) return;
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      while (sheet.rows.length <= this.selectedRow) sheet.rows.push([]);
      while (sheet.rows[this.selectedRow].length <= this.selectedColumn) sheet.rows[this.selectedRow].push(null);
      sheet.rows[this.selectedRow][this.selectedColumn] = { formula: template };
    });
  }
  selectCell(row, column, extend = false) {
    this.selectedRow = row;
    this.selectedColumn = column;
    if (extend) this.selection.focus = { row, column };
    else this.selection = { anchor: { row, column }, focus: { row, column } };
    this.updateSelectionUI();
  }
  updateSelectionUI() {
    const { top, bottom, left, right } = this.selectionCells();
    this.container.querySelectorAll(".sheet-grid td").forEach(td => {
      const input = td.querySelector("input");
      const row = Number(input?.dataset.row), column = Number(input?.dataset.column);
      td.classList.toggle("range-selected", row >= top && row <= bottom && column >= left && column <= right);
    });
    const label = this.container.querySelector(".selection-range-label");
    if (label) label.textContent = `${columnName(left)}${top + 1}:${columnName(right)}${bottom + 1}`;
  }
  selectionCells() {
    const { anchor, focus } = this.selection;
    const top = Math.min(anchor.row, focus.row), bottom = Math.max(anchor.row, focus.row);
    const left = Math.min(anchor.column, focus.column), right = Math.max(anchor.column, focus.column);
    return { top, bottom, left, right };
  }
  applyToSelection(text) {
    const { anchor } = this.selection;
    const { top, bottom, left, right } = this.selectionCells();
    this.perform(() => {
      const value = inputCell(text);
      const sheet = this.model.sheets[this.sheet];
      if (bottom >= SHEET_LIMITS.rows || right >= SHEET_LIMITS.columns) throw new Error("Selection exceeds sheet limits.");
      for (let row = top; row <= bottom; row++) {
        while (sheet.rows.length <= row) sheet.rows.push([]);
        for (let column = left; column <= right; column++) {
          while (sheet.rows[row].length <= column) sheet.rows[row].push(null);
          sheet.rows[row][column] = value && typeof value === "object"
            ? { formula: expandFormula(value.formula, row - anchor.row, column - anchor.column) }
            : value;
        }
      }
    });
  }
  insertRow(index = this.selectedRow) {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = Math.max(1, ...sheet.rows.map(row => row.length));
      if (sheet.rows.length >= SHEET_LIMITS.rows) throw new Error("Each sheet is limited to 2,000 rows.");
      const rowIndex = Math.max(0, Math.min(index, sheet.rows.length));
      sheet.rows.splice(rowIndex, 0, Array(columns).fill(null));
      this.selectedRow = rowIndex;
      this.page = Math.floor(rowIndex / 30);
    });
  }
  deleteRow() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      if (sheet.rows.length <= 1) throw new Error("Keep at least one row.");
      sheet.rows.splice(Math.min(this.selectedRow, sheet.rows.length - 1), 1);
      this.selectedRow = Math.max(0, this.selectedRow - (this.selectedRow >= sheet.rows.length ? 1 : 0));
      this.page = Math.floor(this.selectedRow / 30);
    });
  }
  insertColumn() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = Math.max(1, ...sheet.rows.map(row => row.length));
      if (columns >= SHEET_LIMITS.columns) throw new Error("Each sheet is limited to 100 columns.");
      if (!sheet.rows.length) sheet.rows.push([]);
      sheet.rows.forEach(row => { while (row.length < columns) row.push(null); row.splice(Math.min(this.selectedColumn, row.length), 0, null); });
    });
  }
  deleteColumn() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = Math.max(1, ...sheet.rows.map(row => row.length));
      if (columns <= 1) throw new Error("Keep at least one column.");
      sheet.rows.forEach(row => row.splice(Math.min(this.selectedColumn, columns - 1), 1));
      this.selectedColumn = Math.min(this.selectedColumn, columns - 2);
    });
  }
  duplicateRow() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      if (sheet.rows.length >= SHEET_LIMITS.rows) throw new Error("Each sheet is limited to 2,000 rows.");
      const index = Math.min(this.selectedRow, sheet.rows.length - 1);
      sheet.rows.splice(index + 1, 0, structuredClone(sheet.rows[index]));
      this.selectedRow = index + 1; this.page = Math.floor(this.selectedRow / 30);
    });
  }
  duplicateColumn() {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet], columns = Math.max(1, ...sheet.rows.map(row => row.length));
      if (columns >= SHEET_LIMITS.columns) throw new Error("Each sheet is limited to 100 columns.");
      sheet.rows.forEach(row => { while (row.length < columns) row.push(null); row.splice(Math.min(this.selectedColumn + 1, row.length), 0, structuredClone(row[Math.min(this.selectedColumn, row.length - 1)])); });
    });
  }
  clearSelected() {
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
  moveRow(direction) {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      const to = this.selectedRow + direction;
      if (to < 0 || to >= sheet.rows.length) throw new Error(direction < 0 ? "This row is already first." : "This row is already last.");
      [sheet.rows[this.selectedRow], sheet.rows[to]] = [sheet.rows[to], sheet.rows[this.selectedRow]];
      this.selectedRow = to; this.page = Math.floor(to / 30);
    });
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
        while (sheet.rows.length <= r) sheet.rows.push([]);
        for (let c = left; c <= right; c++) {
          if (r === sourceRow && c === sourceColumn) continue;
          while (sheet.rows[r].length <= c) sheet.rows[r].push(null);
          const source = sheet.rows[sourceRow]?.[sourceColumn] ?? null;
          if (source && typeof source === "object" && typeof source.formula === "string") {
            sheet.rows[r][c] = { formula: expandFormula(source.formula, r - sourceRow, c - sourceColumn) };
          } else {
            sheet.rows[r][c] = structuredClone(source);
          }
        }
      }
    });
  }
  moveColumn(direction) {
    this.perform(() => {
      const sheet = this.model.sheets[this.sheet];
      const columns = Math.max(1, ...sheet.rows.map(row => row.length));
      const to = this.selectedColumn + direction;
      if (to < 0 || to >= columns) throw new Error(direction < 0 ? "This column is already first." : "This column is already last.");
      sheet.rows.forEach(row => { while (row.length < columns) row.push(null); [row[this.selectedColumn], row[to]] = [row[to], row[this.selectedColumn]]; });
      this.selectedColumn = to;
    });
  }
  render() {
    const sheet = this.model.sheets[this.sheet];
    const rows = Math.max(1, sheet.rows.length), columns = Math.max(1, ...sheet.rows.map(row => row.length));
    const calculate = workbookCalculator(sheet, this.api);
    const toolbar = node("div", undefined, "productivity-toolbar");
    const group = (label, ...children) => {
      const wrapper = node("div", undefined, "productivity-toolbar-group");
      wrapper.setAttribute("role", "group");
      wrapper.setAttribute("aria-label", label);
      wrapper.append(node("span", label, "productivity-toolbar-group-label"), ...children);
      return wrapper;
    };
    const select = node("select"); select.setAttribute("aria-label", "Current worksheet");
    this.model.sheets.forEach((value, i) => select.add(new Option(value.name, i)));
    select.value = this.sheet;
    select.addEventListener("change", () => { this.sheet = Number(select.value); this.page = 0; this.render(); });
    const name = field("Sheet name", sheet.name, () => {});
    name.input.setAttribute("aria-label", "Worksheet name");
    name.input.maxLength = 31;
    name.input.addEventListener("change", () => this.perform(() => { sheet.name = name.input.value.trim(); }));
    const functionMenu = node("select"); functionMenu.setAttribute("aria-label", "Insert spreadsheet function");
    functionMenu.add(new Option("Function…", ""));
    const functionGroups = SPREADSHEET_FUNCTION_GROUPS;
    for (const [groupName, functions] of Object.entries(functionGroups)) {
      const group = document.createElement("optgroup"); group.label = groupName;
      functions.forEach(([label, template]) => group.append(new Option(label, template)));
      functionMenu.append(group);
    }
    functionMenu.addEventListener("change", () => { this.insertFunction(functionMenu.value); functionMenu.value = ""; });

    const rowActions = [["Insert row", () => this.insertRow()], ["Delete row", () => this.deleteRow()], ["Duplicate row", () => this.duplicateRow()], ["Move row up", () => this.moveRow(-1)], ["Move row down", () => this.moveRow(1)]];
    const rowMenu = node("select"); rowMenu.setAttribute("aria-label", "Row operations"); rowMenu.add(new Option("Row…", ""));
    rowActions.forEach(([label]) => rowMenu.add(new Option(label, label)));
    rowMenu.addEventListener("change", () => { rowActions.find(([label]) => label === rowMenu.value)?.[1](); rowMenu.value = ""; });

    const columnMenu = node("select"); columnMenu.setAttribute("aria-label", "Column operations"); columnMenu.add(new Option("Column…", ""));
    const columnActions = [["Insert column", () => this.insertColumn()], ["Delete column", () => this.deleteColumn()], ["Duplicate column", () => this.duplicateColumn()], ["Move column left", () => this.moveColumn(-1)], ["Move column right", () => this.moveColumn(1)]];
    columnActions.forEach(([label]) => columnMenu.add(new Option(label, label)));
    columnMenu.addEventListener("change", () => { columnActions.find(([label]) => label === columnMenu.value)?.[1](); columnMenu.value = ""; });

    const selectionInput = node("input");
    selectionInput.type = "text";
    selectionInput.setAttribute("aria-label", "Value or formula for selected cells");
    selectionInput.placeholder = "Value or =formula";
    const applySelection = action("Apply to selection", () => this.applyToSelection(selectionInput.value));
    const selectedCells = this.selectionCells();
    const selectionLabel = node("span", `${columnName(selectedCells.left)}${selectedCells.top + 1}:${columnName(selectedCells.right)}${selectedCells.bottom + 1}`, "selection-range-label");

    toolbar.append(group("Worksheet", select, name.wrapper, action("+ Sheet", () => this.perform(() => {
        if (this.model.sheets.length >= SHEET_LIMITS.sheets) throw new Error("A workbook can contain up to 20 sheets.");
        let i = this.model.sheets.length + 1; while (this.model.sheets.some(s => s.name === `Sheet ${i}`)) i++;
        this.model.sheets.push({ name: `Sheet ${i}`, rows: Array.from({ length: 20 }, () => Array(8).fill(null)) });
        this.sheet = this.model.sheets.length - 1; this.page = 0;
      })), action("Delete sheet", async () => {
        if (this.model.sheets.length === 1) { this.error(new Error("Keep at least one worksheet.")); return; }
        if (!await this.confirm("Delete this worksheet?", "All cells in this worksheet will be removed. The shared copy is unchanged until you save.")) return;
        this.perform(() => { this.model.sheets.splice(this.sheet, 1); this.sheet = Math.max(0, this.sheet - 1); this.page = 0; });
      })),
      group("Functions", functionMenu),
      group("Structure", rowMenu, columnMenu,
        action("+ Row", () => this.perform(() => { const rowIndex = sheet.rows.length; if (rowIndex >= SHEET_LIMITS.rows) throw new Error("Each sheet is limited to 2,000 rows."); sheet.rows.push(Array(columns).fill(null)); this.selectedRow = rowIndex; this.page = Math.floor(rowIndex / 30); })),
        action("+ Column", () => this.perform(() => { if (columns >= SHEET_LIMITS.columns) throw new Error("Each sheet is limited to 100 columns."); if (!sheet.rows.length) sheet.rows.push([]); sheet.rows.forEach(row => { while (row.length < columns) row.push(null); row.push(null); }); this.selectedColumn = columns; })),
      ),
      group("Cell selection", node("span", selectionLabel, "selection-range-label"), selectionInput, applySelection, action("Clear selected", () => this.clearSelected())),
    );
    const result = node("output", "Select a cell to inspect its calculated value.", "cell-result");
    result.setAttribute("aria-live", "polite");
    const table = node("table", undefined, "sheet-grid");
    const head = node("thead"), headings = node("tr");
    headings.append(node("th", ""));
    for (let c = 0; c < columns; c++) { const th = node("th", columnName(c)); th.scope = "col"; headings.append(th); }
    head.append(headings); table.append(head);
    const body = node("tbody");
    for (let r = this.page * 30; r < Math.min(rows, (this.page + 1) * 30); r++) {
      const tr = node("tr"), th = node("th", String(r + 1)); th.scope = "row"; tr.append(th);
      for (let c = 0; c < columns; c++) {
        const td = node("td"), input = node("input");
        const key = `${sheet.name}:${r}:${c}`;
        const raw = sheet.rows[r]?.[c] ?? null;
        const computed = calculate(r, c);
        input.value = raw && typeof raw === "object" ? computed.error || String(computed.value ?? "") : cellInput(raw);
        if (this.invalid.has(key)) { input.value = this.invalid.get(key); input.setAttribute("aria-invalid", "true"); }
        input.setAttribute("aria-label", `${columnName(c)}${r + 1}`);
        input.dataset.row = r;
        input.dataset.column = c;
        input.spellcheck = false;
        input.addEventListener("focus", () => { this.selectedRow = r; this.selectedColumn = c; });
        input.addEventListener("click", event => this.selectCell(r, c, event.shiftKey));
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
            while (sheet.rows.length <= r) sheet.rows.push([]);
            while (sheet.rows[r].length <= c) sheet.rows[r].push(null);
            sheet.rows[r][c] = value;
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
        input.addEventListener("paste", event => {
          const text = event.clipboardData.getData("text/plain");
          if (!/[\t\n]/.test(text)) return;
          event.preventDefault();
          this.perform(() => {
            const pasted = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").map(row => row.split("\t"));
            if (r + pasted.length > SHEET_LIMITS.rows || pasted.some(row => c + row.length > SHEET_LIMITS.columns)) throw new Error("Pasted cells exceed sheet limits.");
            for (let i = 0; i < pasted.length; i++) {
              while (sheet.rows.length <= r + i) sheet.rows.push([]);
              for (let j = 0; j < pasted[i].length; j++) {
                while (sheet.rows[r + i].length <= c + j) sheet.rows[r + i].push(null);
                sheet.rows[r + i][c + j] = inputCell(pasted[i][j]);
              }
            }
          });
        });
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
          td.append(input, handle);
        } else td.append(input);
        tr.append(td);
      }
      body.append(tr);
    }
    table.append(body);
    const scroll = node("div", undefined, "sheet-scroll"); scroll.append(table);
    const footer = node("div", undefined, "productivity-toolbar");
    const previous = action("Previous rows", () => { this.page--; this.render(); }); previous.disabled = this.page === 0;
    const next = action("Next rows", () => { this.page++; this.render(); }); next.disabled = (this.page + 1) * 30 >= rows;
    footer.append(previous, node("span", `Rows ${this.page * 30 + 1}–${Math.min(rows, (this.page + 1) * 30)} of ${rows} · ${columns} columns`), next);
    this.container.replaceChildren(toolbar, result, scroll, footer, node("p", "Enter =SUM(A1:A5) or other common same-sheet formulas. Focus a formula cell and drag its green fill handle to copy and expand relative references. Shift-click or use Shift+arrow keys to select a range, then apply a value or formula to every selected cell. Prefix text with ' to avoid number/formula conversion. Cross-sheet, external, array, and unsupported formulas show errors.", "productivity-help"));
    this.updateSelectionUI();
  }
  destroy() { this.container.replaceChildren(); }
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
