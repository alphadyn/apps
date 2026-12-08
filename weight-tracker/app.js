import { STORAGE_KEY, today, validDate, toKg, fromKg, validateData, dailyAverages,
  DecryptionError, derivePasswordMaterial, deriveKeyFromMaterial, encryptData, unlockData,
  unlockDataWithMaterial, chartSvg, chartPlot, weightProgressMessage, weightRange } from "./model.js?v=6";
import { JournalServer } from "./server.js?v=4";
import { supabaseConfig } from "./supabase-config.js?v=3";

const $ = selector => document.querySelector(selector);
const server = new JournalServer(supabaseConfig);
let data = null, key = null, salt = null, saved = null, accountMaterial = null;
let revision = null, localJournal = null, legacyMigration = false;
let start = "", end = "", visibleRows = 30, busy = false, statusTimer;
let chartDays = [], chartPoints = [], chartIndex = -1, chartPinned = false;
let chartAnchor = -1, chartDrag = null, suppressChartClick = false;

function notify(message, error = false) {
  clearTimeout(statusTimer);
  $("#status").textContent = message;
  $("#status").classList.toggle("error", error);
  $("#status").hidden = false;
  if (!error) statusTimer = setTimeout(() => { $("#status").hidden = true; }, 5000);
}

function clearDashboard() {
  for (const selector of ["#greeting", "#latest", "#latest-date", "#change", "#day-count", "#entry-count", "#history-count"]) {
    $(selector).textContent = "";
  }
  $("#chart").replaceChildren();
  $("#chart").removeAttribute("tabindex");
  clearChartSelection();
  chartDays = [];
  chartPoints = [];
  $("#history-body").replaceChildren();
  $("#entry-form").reset();
  $("#filter-form").reset();
  $("#edit-profile-form").reset();
  $("#name").value = "";
  $("#profile-name").value = "";
  $("#display-unit").value = "lb";
  $("#weight-unit").textContent = "";
  $("#start-date").value = "";
  $("#end-date").value = "";
  start = "";
  end = "";
}

async function action(operation) {
  if (busy) return;
  busy = true;
  const controls = [...document.querySelectorAll("button, input, select")].filter(control => !control.disabled);
  controls.forEach(control => { control.disabled = true; });
  try {
    await operation();
  } catch (error) {
    console.error("Weight Tracker:", error);
    if ($("#restore-dialog").open) {
      $("#restore-error").textContent = error.message;
      $("#restore-error").hidden = false;
    } else notify(error.message, true);
  } finally {
    controls.forEach(control => { control.disabled = false; });
    if (data) $("#export-chart").disabled = dailyAverages(data.entries, data.unit, start, end).length === 0;
    busy = false;
  }
}

async function persist(next, nextKey = key, nextSalt = salt) {
  const clean = validateData(next);
  const envelope = await encryptData(clean, nextKey, nextSalt);
  envelope.keySource = "account";
  const nextRevision = await server.save(envelope, revision);
  saved = envelope;
  revision = nextRevision;
  data = clean;
  key = nextKey;
  salt = nextSalt;
}

function showGate() {
  data = null;
  clearDashboard();
  $("#dashboard").hidden = true;
  $("#profile-view").hidden = true;
  $("#gate").hidden = false;
  $("#tips").hidden = true;
  $("#profile-form").reset();
  $("#legacy-unlock").reset();
  $("#legacy-password").value = "";
  $("#local-password").value = "";
  $("#account-gate").hidden = true;
  $("#logout").hidden = false;
  localJournal = null;
  try {
    localJournal = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.error("Weight Tracker: Cannot access browser journal:", error);
    notify(`Cannot access the old browser journal: ${error.message}`, true);
  }
  const existing = Boolean(saved);
  $("#import-local").hidden = existing || !localJournal;
  $("#local-password-label").hidden = true;
  $("#profile-form").hidden = existing;
  $("#legacy-unlock").hidden = !legacyMigration;
  $("#gate-eyebrow").textContent = legacyMigration ? "ONE-TIME MIGRATION" : "ACCOUNT SIGNED IN";
  $("#gate-title").textContent = legacyMigration ? "Migrate your journal." : "Set up your journal.";
  $("#gate-description").textContent = legacyMigration
    ? "You are signed in. Enter this journal's previous password once so it can open automatically."
    : "You are signed in. Choose a journal name and preferred unit to continue.";
  $("#open-journal").textContent = "Create my journal";
}

function showAccountGate() {
  data = null;
  key = null;
  salt = null;
  accountMaterial = null;
  saved = null;
  revision = null;
  localJournal = null;
  legacyMigration = false;
  clearDashboard();
  $("#dashboard").hidden = true;
  $("#gate").hidden = true;
  $("#profile-view").hidden = true;
  $("#account-gate").hidden = false;
  $("#tips").hidden = true;
  $("#logout").hidden = true;
  $("#profile-form").reset();
  $("#legacy-unlock").reset();
  $("#edit-profile-form").reset();
  $("#local-password").value = "";
  $("#retry-account").hidden = true;
  $("#shared-signin").hidden = false;
  $("#sign-up").hidden = false;
  $("#account-description").textContent = "Use your shared Alphadyn account to open your private encrypted journal.";
}

async function loadJournal() {
  const row = await server.load();
  saved = row?.envelope || null;
  revision = row?.revision ?? null;
}

function showDashboard() {
  $("#account-gate").hidden = true;
  $("#gate").hidden = true;
  $("#profile-view").hidden = true;
  $("#dashboard").hidden = false;
  $("#tips").hidden = false;
  $("#legacy-unlock").reset();
  $("#legacy-password").value = "";
  $("#local-password").value = "";
  $("#local-password-label").hidden = true;
  $("#display-unit").value = data.unit;
  $("#entry-form").reset();
  $("#edit-profile-form").reset();
  $("#name").value = "";
  $("#profile-name").value = "";
  $("#entry-date").value = today();
  $("#entry-date").max = today();
  start = "";
  end = "";
  $("#start-date").value = "";
  $("#end-date").value = "";
  selectPreset("all");
  render();
}

function formatWeight(value) {
  return `${value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} ${data.unit}`;
}

function filteredEntries() {
  return data.entries.filter(entry => (!start || entry.date >= start) && (!end || entry.date <= end))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function clearChartSelection() {
  chartPoints.forEach(point => point.classList.remove("selected"));
  $(".chart-container").classList.remove("chart-pressed");
  chartIndex = -1;
  chartAnchor = -1;
  chartDrag = null;
  chartPinned = false;
  $("#chart-readout").hidden = true;
  $("#chart-readout").textContent = "";
  $("#chart-readout").classList.remove("range");
}

function selectChartDay(index) {
  chartPoints.forEach(point => point.classList.remove("selected"));
  chartAnchor = -1;
  chartIndex = index;
  chartPoints[index].classList.add("selected");
  const day = chartDays[index];
  $("#chart-readout").classList.remove("range");
  $("#chart-readout").textContent = `${day.date} · ${formatWeight(day.weight)} daily average`;
  $("#chart-readout").hidden = false;
}

function selectChartRange(anchor, index) {
  chartPoints.forEach(point => point.classList.remove("selected"));
  chartAnchor = anchor;
  chartIndex = index;
  chartPoints[anchor].classList.add("selected");
  chartPoints[index].classList.add("selected");
  const firstX = Number(chartPoints[anchor].getAttribute("cx"));
  const secondX = Number(chartPoints[index].getAttribute("cx"));
  const region = $("#chart .chart-selection");
  region.setAttribute("x", Math.min(firstX, secondX) - (firstX === secondX ? 1 : 0));
  region.setAttribute("width", Math.max(2, Math.abs(secondX - firstX)));
  const range = weightRange(chartDays[anchor], chartDays[index]);
  const signedWeight = value => `${value > 0 ? "+" : ""}${formatWeight(value)}`;
  const rate = range.weeklyRate === null ? "Not available for the same day"
    : `${range.weeklyRate >= 0.05 ? "+" : ""}${(Math.abs(range.weeklyRate) < 0.05 ? 0 : range.weeklyRate)
      .toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${data.unit}/week`;
  $("#chart-readout").classList.add("range");
  $("#chart-readout").textContent = `Start: ${range.start.date} · ${formatWeight(range.start.weight)}\n`
    + `End: ${range.end.date} · ${formatWeight(range.end.weight)}\n`
    + `Time between: ${range.days.toLocaleString()} day${range.days === 1 ? "" : "s"}\n`
    + `Weight change: ${signedWeight(range.change)}\nRate of change: ${rate}`;
  $("#chart-readout").hidden = false;
}

function chartIndexAt(clientX, clientY) {
  if (!chartDays.length) return -1;
  const svg = $("#chart svg");
  const matrix = svg.getScreenCTM();
  if (!matrix) return -1;
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const x = point.matrixTransform(matrix.inverse()).x;
  let low = 0, high = chartPoints.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (Number(chartPoints[middle].getAttribute("cx")) < x) low = middle + 1;
    else high = middle;
  }
  if (low > 0 && x - Number(chartPoints[low - 1].getAttribute("cx"))
    <= Number(chartPoints[low].getAttribute("cx")) - x) low--;
  return low;
}

function render() {
  const days = dailyAverages(data.entries, data.unit, start, end);
  const entries = filteredEntries();
  $("#greeting").textContent = `Your journal, ${data.name}.`;
  $("#weight-unit").textContent = data.unit;
  const weight = $("#weight");
  weight.min = data.unit === "lb" ? "1" : "0.01";
  weight.step = data.unit === "lb" ? "1" : "any";
  weight.inputMode = data.unit === "lb" ? "numeric" : "decimal";
  weight.placeholder = data.unit === "lb" ? "0" : "0.0";
  $("#weight-hint").textContent = data.unit === "lb"
    ? "Enter a whole number of pounds." : "Enter your weight in kilograms.";
  $("#latest").textContent = days.length ? formatWeight(days.at(-1).weight) : "—";
  $("#latest-date").textContent = days.length ? days.at(-1).date : "No check-ins in this period";
  const change = days.length > 1 ? days.at(-1).weight - days[0].weight : null;
  $("#change").textContent = change === null ? "—" : `${change > 0 ? "+" : ""}${formatWeight(change)}`;
  $("#day-count").textContent = days.length.toLocaleString();
  $("#entry-count").textContent = `${entries.length.toLocaleString()} measurement${entries.length === 1 ? "" : "s"} in this period`;
  $("#history-count").textContent = `${entries.length.toLocaleString()} measurements`;
  clearChartSelection();
  $("#chart").innerHTML = chartSvg(days, data.unit, data.name);
  chartDays = days;
  chartPoints = [...$("#chart").querySelectorAll("circle")];
  chartPoints.forEach(point => point.querySelector("title")?.remove());
  if (days.length) {
    const region = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    region.setAttribute("class", "chart-selection");
    region.setAttribute("y", chartPlot.top);
    region.setAttribute("height", chartPlot.height - chartPlot.top - chartPlot.bottom);
    region.setAttribute("aria-hidden", "true");
    const svg = $("#chart svg");
    svg.insertBefore(region, svg.querySelector("polyline"));
  }
  if (days.length) $("#chart").setAttribute("tabindex", "0");
  else $("#chart").removeAttribute("tabindex");
  if (days.length && document.activeElement === $("#chart")) selectChartDay(0);
  const means = new Map(days.map(day => [day.date, day]));
  const fragment = document.createDocumentFragment();
  for (const entry of entries.slice(0, visibleRows)) {
    const row = document.createElement("tr");
    const mean = means.get(entry.date);
    for (const text of [entry.date, formatWeight(fromKg(entry.kg, data.unit)), `${formatWeight(mean.weight)} · ${mean.count} check-in${mean.count === 1 ? "" : "s"}`]) {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.append(cell);
    }
    const cell = document.createElement("td");
    const button = document.createElement("button");
    button.textContent = "Remove";
    button.className = "remove";
    button.dataset.id = entry.id;
    button.setAttribute("aria-label", `Remove ${formatWeight(fromKg(entry.kg, data.unit))} entry on ${entry.date}`);
    cell.append(button);
    row.append(cell);
    fragment.append(row);
  }
  $("#history-body").replaceChildren(fragment);
  $("#history-empty").hidden = entries.length > 0;
  $("#show-more").hidden = entries.length <= visibleRows;
  $("#export-chart").disabled = days.length === 0;
}

$("#chart").addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || !chartDays.length) return;
  const index = chartIndexAt(event.clientX, event.clientY);
  if (index < 0) return;
  suppressChartClick = false;
  chartDrag = { pointerId: event.pointerId, index, x: event.clientX, y: event.clientY, moved: false };
  $("#chart").setPointerCapture(event.pointerId);
  $(".chart-container").classList.add("chart-pressed");
  selectChartRange(index, index);
});
$("#chart").addEventListener("pointermove", event => {
  if (chartDrag?.pointerId === event.pointerId) {
    if (Math.hypot(event.clientX - chartDrag.x, event.clientY - chartDrag.y) >= 4) chartDrag.moved = true;
    if (chartDrag.moved) {
      const index = chartIndexAt(event.clientX, event.clientY);
      if (index >= 0) selectChartRange(chartDrag.index, index);
    }
  } else if (event.pointerType !== "touch" && chartAnchor < 0) {
    const index = chartIndexAt(event.clientX, event.clientY);
    if (index >= 0) selectChartDay(index);
  }
});
$("#chart").addEventListener("pointerup", event => {
  if (chartDrag?.pointerId !== event.pointerId) return;
  if (chartDrag.moved) {
    const index = chartIndexAt(event.clientX, event.clientY);
    if (index >= 0) selectChartRange(chartDrag.index, index);
    chartPinned = true;
    suppressChartClick = true;
  }
  chartDrag = null;
  $(".chart-container").classList.remove("chart-pressed");
});
$("#chart").addEventListener("pointercancel", event => {
  if (chartDrag?.pointerId === event.pointerId) clearChartSelection();
});
$("#chart").addEventListener("lostpointercapture", event => {
  if (chartDrag?.pointerId === event.pointerId) clearChartSelection();
});
$("#chart").addEventListener("pointerleave", () => {
  if (!chartDrag && !chartPinned && document.activeElement !== $("#chart")) clearChartSelection();
});
$("#chart").addEventListener("click", event => {
  if (!chartDays.length) return;
  if (suppressChartClick) {
    suppressChartClick = false;
    return;
  }
  const index = chartIndexAt(event.clientX, event.clientY);
  if (index < 0) return;
  selectChartDay(index);
  chartPinned = true;
});
$("#chart").addEventListener("focus", () => {
  if (chartDays.length && chartIndex < 0) selectChartDay(0);
});
$("#chart").addEventListener("blur", clearChartSelection);
$("#chart").addEventListener("keydown", event => {
  if (!chartDays.length || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const index = event.key === "Home" ? 0 : event.key === "End" ? chartDays.length - 1
    : Math.max(0, Math.min(chartDays.length - 1, chartIndex + (event.key === "ArrowRight" ? 1 : -1)));
  if (event.shiftKey) selectChartRange(chartAnchor >= 0 ? chartAnchor : Math.max(0, chartIndex), index);
  else selectChartDay(index);
  chartPinned = true;
});

function selectPreset(value) {
  document.querySelectorAll("[data-range]").forEach(button => {
    const selected = button.dataset.range === value;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function setRange(nextStart, nextEnd, preset = "") {
  dailyAverages(data.entries, data.unit, nextStart, nextEnd);
  start = nextStart;
  end = nextEnd;
  visibleRows = 30;
  $("#start-date").value = start;
  $("#end-date").value = end;
  selectPreset(preset);
  render();
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function pngBlob(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 2000;
    canvas.height = 760;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser cannot create a PNG. Try SVG export instead.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Unable to create the PNG. Try SVG export instead."));
    }, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function enterAccount() {
  if (!crypto.subtle) throw new Error("Encryption requires HTTPS or localhost. Serve this app using a local web server.");
  $("#logout").hidden = false;
  accountMaterial = await derivePasswordMaterial(await server.accountKey());
  await loadJournal();
  legacyMigration = false;
  if (!saved) {
    salt = crypto.getRandomValues(new Uint8Array(16));
    key = await deriveKeyFromMaterial(accountMaterial, salt);
    showGate();
    notify("Signed in. Create your encrypted journal profile.");
    return;
  }
  try {
    ({ data, key, salt } = await unlockDataWithMaterial(saved, accountMaterial));
    showDashboard();
    notify("Journal opened.");
  } catch (error) {
    if (!(error instanceof DecryptionError)) throw error;
    if (saved.keySource === "account") throw new Error("The journal could not be decrypted with this account's key. Contact the administrator before making changes.", { cause: error });
    salt = crypto.getRandomValues(new Uint8Array(16));
    key = await deriveKeyFromMaterial(accountMaterial, salt);
    legacyMigration = true;
    showGate();
    notify("This journal uses an older password. Migrate it once to continue.", true);
  }
}

$("#retry-account").addEventListener("click", () => action(enterAccount));
$("#sign-up").addEventListener("click", () => window.AppAuth.open("signup"));
$("#shared-signin").addEventListener("click", () => window.AppAuth.open());

$("#profile-form").addEventListener("submit", event => {
  event.preventDefault();
  action(async () => {
    if (!crypto.subtle) throw new Error("Encryption requires HTTPS or localhost. Serve this app using a local web server.");
    if (saved) throw new Error("This account already has a journal. Restore a backup or migrate the existing journal.");
    const name = $("#name").value.trim();
    if (!name) throw new Error("Please enter your name.");
    await persist({ version: 1, name, unit: $("#initial-unit").value, entries: [] });
    showDashboard();
    notify("Journal created and protected by your account.");
  });
});

$("#legacy-unlock").addEventListener("submit", event => {
  event.preventDefault();
  action(async () => {
    if (!legacyMigration || !saved) throw new Error("There is no older journal to migrate.");
    const unlocked = await unlockData(saved, $("#legacy-password").value);
    await persist(unlocked.data, key, salt);
    legacyMigration = false;
    showDashboard();
    notify("Journal migrated and protected by your account.");
  });
});

$("#import-local").addEventListener("click", () => action(async () => {
  if (!localJournal) throw new Error("No browser journal is available to import.");
  await loadJournal();
  if (saved) {
    await enterAccount();
    throw new Error("This account already has a journal. Open it or restore a backup instead.");
  }
  const envelope = JSON.parse(localJournal);
  let unlocked;
  try {
    unlocked = await unlockDataWithMaterial(envelope, accountMaterial);
  } catch (error) {
    if (!(error instanceof DecryptionError)) throw error;
    if (envelope.keySource === "account") throw new Error("This browser journal belongs to a different account or is damaged.", { cause: error });
    if (!$("#local-password").value) {
      $("#local-password-label").hidden = false;
      throw new Error("This browser journal uses an older password. Enter it once to migrate the journal.");
    }
    unlocked = await unlockData(envelope, $("#local-password").value);
  }
  await persist(unlocked.data, key, salt);
  showDashboard();
  notify("Browser journal imported and protected by your account. The original remains in this browser.");
}));

$("#entry-form").addEventListener("submit", event => {
  event.preventDefault();
  action(async () => {
    const date = $("#entry-date").value;
    if (!validDate(date) || date > today()) throw new Error("Choose a valid date on or before today.");
    const entry = { id: crypto.randomUUID(), date, kg: toKg(Number($("#weight").value), data.unit) };
    await persist({ ...data, entries: [...data.entries, entry] });
    $("#weight").value = "";
    visibleRows = 30;
    render();
    const message = weightProgressMessage(data.entries, data.unit, today())
      || ((start && date < start) || (end && date > end)
        ? "Check-in saved. It is outside the selected chart dates."
        : "Check-in saved and daily average updated.");
    notify(message);
  });
});

$("#display-unit").addEventListener("change", () => {
  const unit = $("#display-unit").value;
  action(async () => {
    try {
      await persist({ ...data, unit });
      $("#weight").value = "";
      render();
      notify("Unit preference saved. Existing measurements have been converted.");
    } finally {
      $("#display-unit").value = data.unit;
    }
  });
});

$("#edit-profile").addEventListener("click", () => {
  $("#profile-name").value = data.name;
  $("#dashboard").hidden = true;
  $("#profile-view").hidden = false;
  $("#profile-name").focus();
});

$("#cancel-profile").addEventListener("click", () => {
  $("#profile-view").hidden = true;
  $("#dashboard").hidden = false;
});

$("#edit-profile-form").addEventListener("submit", event => {
  event.preventDefault();
  action(async () => {
    const name = $("#profile-name").value.trim();
    if (!name) throw new Error("Please enter your name.");
    await persist({ ...data, name });
    $("#profile-view").hidden = true;
    $("#dashboard").hidden = false;
    $("#display-unit").value = data.unit;
    render();
    notify("Profile saved and protected by your account.");
  });
});

$("#filter-form").addEventListener("submit", event => {
  event.preventDefault();
  try { setRange($("#start-date").value, $("#end-date").value); }
  catch (error) { notify(error.message, true); }
});

document.querySelectorAll("[data-range]").forEach(button => button.addEventListener("click", () => {
  const range = button.dataset.range;
  if (range === "all") setRange("", "", range);
  else {
    const date = new Date(`${today()}T12:00:00`);
    date.setDate(date.getDate() - Number(range) + 1);
    const first = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    setRange(first, today(), range);
  }
}));

$("#history-body").addEventListener("click", event => {
  const button = event.target.closest("button[data-id]");
  if (!button || busy) return;
  if (!confirm("Remove this measurement? The daily average will be recalculated.")) return;
  action(async () => {
    await persist({ ...data, entries: data.entries.filter(entry => entry.id !== button.dataset.id) });
    render();
    notify("Measurement removed.");
  });
});

$("#show-more").addEventListener("click", () => { visibleRows += 30; render(); });
$("#tips").addEventListener("click", () => $("#tips-dialog").showModal());
$("#close-tips").addEventListener("click", () => $("#tips-dialog").close());
$("#tips-dialog").addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    $("#tips-dialog").close();
  }
});
$("#logout").addEventListener("click", () => action(async () => {
  try {
    await server.signOut();
  } finally {
    showAccountGate();
  }
  notify("Logged out.");
  $("#shared-signin").focus();
}));

$("#backup").addEventListener("click", () => action(async () => {
  const envelope = await encryptData(data, key, salt);
  envelope.keySource = "account";
  download(new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" }), `weight-tracker-backup-${today()}.json`);
  notify("Encrypted backup downloaded. Restore it using this account.");
}));

$("#export-chart").addEventListener("click", () => action(async () => {
  const days = dailyAverages(data.entries, data.unit, start, end);
  if (!days.length) throw new Error("Add measurements in this date range before exporting.");
  const format = $("#export-format").value;
  let blob;
  if (format === "json") {
    blob = new Blob([JSON.stringify({ format: "weight-tracker-chart", version: 1, name: data.name,
      unit: data.unit, aggregation: "daily-mean", startDate: start || null, endDate: end || null, days }, null, 2)], { type: "application/json" });
  } else if (format === "csv") {
    blob = new Blob([`date,weight_${data.unit},entry_count\n${days.map(day => `${day.date},${day.weight},${day.count}`).join("\n")}\n`], { type: "text/csv" });
  } else {
    const svg = chartSvg(days, data.unit, data.name);
    blob = format === "png" ? await pngBlob(svg) : new Blob([svg], { type: "image/svg+xml" });
  }
  download(blob, `weight-tracker-chart-${today()}.${format}`);
  notify("Chart exported. Chart exports are unencrypted; share them carefully.");
}));

document.querySelectorAll(".restore-trigger").forEach(button => button.addEventListener("click", () => {
  $("#restore-form").reset();
  $("#restore-error").hidden = true;
  $("#restore-dialog").showModal();
}));
$("#cancel-restore").addEventListener("click", () => $("#restore-dialog").close());
$("#restore-dialog").addEventListener("cancel", event => { if (busy) event.preventDefault(); });
$("#restore-dialog").addEventListener("close", () => {
  $("#restore-password").value = "";
  $("#restore-legacy-label").hidden = true;
});
$("#restore-form").addEventListener("submit", event => {
  event.preventDefault();
  action(async () => {
    $("#restore-error").hidden = true;
    if (!crypto.subtle) throw new Error("Encryption requires HTTPS or localhost.");
    const file = $("#restore-file").files[0];
    if (!file || file.size > 20000000) throw new Error("Choose an encrypted JSON backup smaller than 20 MB.");
    const envelope = JSON.parse(await file.text());
    let unlocked;
    try {
      unlocked = await unlockDataWithMaterial(envelope, accountMaterial);
    } catch (error) {
      if (!(error instanceof DecryptionError)) throw error;
      if (envelope.keySource === "account") throw new Error("This backup belongs to a different account or is damaged. Restore it using its original account.", { cause: error });
      if (!$("#restore-password").value) {
        $("#restore-legacy-label").hidden = false;
        throw new Error("This older backup needs its previous password to migrate it.");
      }
      unlocked = await unlockData(envelope, $("#restore-password").value);
    }
    await persist(unlocked.data, key, salt);
    $("#restore-dialog").close();
    showDashboard();
    notify("Backup restored and protected by your account.");
  });
});

showAccountGate();
action(async () => {
  const session = await server.restore();
  $("#shared-signin").hidden = Boolean(session);
  $("#sign-up").hidden = Boolean(session);
  if (session) {
    $("#logout").hidden = false;
    $("#retry-account").hidden = false;
    $("#account-description").textContent = `Signed in as ${session.profile.display_name || session.profile.username}. Opening your journal...`;
    await enterAccount();
  }
});
