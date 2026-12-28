import { duplicateSerialKeys, serialKey } from "../lib/serial-duplicates";
import { copiedNotice, parseTsv, pasteTargets, rangeSize, toTsv, type GridRange } from "../lib/serial-grid-clipboard";

type SerialRow = {
  id: string;
  productId: string;
  serialNumber: string;
  status: string;
  costCents: number | null;
  scanner: string | null;
  supplierReference: string | null;
  receivedAt: string | null;
  createdAt: string;
  brand: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  partNumber: string | null;
};

type ListingMatch = {
  id: string;
  brand: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  partNumber: string | null;
  costCents: number | null;
};

type Draft = {
  serialNumber: string;
  status: string;
  model: string;
  brand: string;
  costUsd: string;
  scannedAt: string;
  scanner: string;
  vendor: string;
  sku: string;
  upc: string;
  partNumber: string;
};

type ViewRow =
  | { kind: "saved"; row: SerialRow }
  | { kind: "draft"; draft: Draft };

const COLUMNS = ["serial", "status", "model", "brand", "cost", "date", "scanner", "vendor", "sku", "upc"] as const;
type Column = (typeof COLUMNS)[number];
const FIELDS = ["status", "model", "brand", "cost", "date", "scanner", "vendor", "sku", "upc"] as const;
const STATUSES = ["available", "received", "reserved", "sold", "returned", "damaged", "retired"];
const EMPTY_ROWS = 28;

function text(value: string | null | undefined): string {
  return value == null ? "" : value;
}

function money(cents: number | null): string {
  if (cents == null) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function scanDate(value: string | null): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${Number(match[2])}/${Number(match[3])}/${match[1]}` : value;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function nyParts(value: string): Record<string, string> {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return {};
  return Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date).map((part) => [part.type, part.value]));
}

function dateInput(value: string | null): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return value;
  const parts = nyParts(value);
  if (!parts.year) return "";
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function scannedAtValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
    const wanted = trimmed.slice(0, 16);
    let utc = Date.parse(`${wanted}:00Z`);
    for (let step = 0; step < 4; step += 1) {
      const shown = dateInput(new Date(utc).toISOString());
      if (shown === wanted) return new Date(utc).toISOString();
      utc += Date.parse(`${wanted}:00Z`) - Date.parse(`${shown}:00Z`);
    }
    return new Date(utc).toISOString();
  }
  return trimmed;
}

function emptyDraft(): Draft {
  return { serialNumber: "", status: "available", model: "", partNumber: "", brand: "", costUsd: "", scannedAt: "", scanner: "", vendor: "", sku: "", upc: "" };
}

function draftFilled(draft: Draft): boolean {
  return Boolean(draft.serialNumber || draft.model || draft.partNumber || draft.sku || draft.upc || draft.brand || draft.costUsd || draft.scanner || draft.vendor || draft.scannedAt);
}

export function mountSerialGrid(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  const viewList = root.querySelector<HTMLElement>("#serial-view-list");
  const search = root.querySelector<HTMLInputElement>("#serial-search");
  const status = root.querySelector<HTMLSelectElement>("#serial-status");
  const sort = root.querySelector<HTMLSelectElement>("#serial-sort");
  const body = root.querySelector<HTMLTableSectionElement>("#serial-rows");
  const count = root.querySelector<HTMLElement>("#serial-count");
  const cost = root.querySelector<HTMLElement>("#serial-cost");
  const pageLabel = root.querySelector<HTMLElement>("#serial-page");
  const prev = root.querySelector<HTMLButtonElement>("#serial-prev");
  const next = root.querySelector<HTMLButtonElement>("#serial-next");
  const deleteButton = root.querySelector<HTMLButtonElement>("#serial-delete");
  const confirmBar = root.querySelector<HTMLElement>("#serial-confirm");
  const confirmTitle = root.querySelector<HTMLElement>("#serial-confirm-title");
  const confirmText = root.querySelector<HTMLElement>("#serial-confirm-text");
  const confirmYes = root.querySelector<HTMLButtonElement>("#serial-confirm-yes");
  const confirmNo = root.querySelector<HTMLButtonElement>("#serial-confirm-no");
  const confirmOk = root.querySelector<HTMLButtonElement>("#serial-confirm-ok");
  const menu = root.querySelector<HTMLElement>("#serial-menu");
  if (!viewList || !search || !status || !sort || !body || !count || !cost || !pageLabel || !prev || !next || !deleteButton || !confirmBar || !confirmTitle || !confirmText || !confirmYes || !confirmNo || !confirmOk || !menu) return () => {};

  let brand = "";
  let page = 1;
  let pages = 1;
  let rows: SerialRow[] = [];
  let view: ViewRow[] = Array.from({ length: EMPTY_ROWS }, () => ({ kind: "draft" as const, draft: emptyDraft() }));
  let timer = 0;
  let loadId = 0;
  let saving = false;
  let saveChain = Promise.resolve();
  let active: { row: number; col: number } | null = null;
  let selectedRow: number | null = null;
  let pendingDelete: { kind: "saved"; id: string; serialNumber: string } | { kind: "draft"; index: number } | null = null;
  let editing = false;
  let committing = false;
  let commitDepth = 0;
  let placedSerial = "";
  let duplicateAlert: { row: number; serial: string } | null = null;
  let selection: GridRange | null = null;
  let copiedRange: GridRange | null = null;
  let selecting = false;
  let noticeTimer = 0;
  const pendingSerials = new Map<string, string>();
  const remoteTaken = new Map<string, string>();
  const listingCache = new Map<string, { at: number; result: { error?: string; match?: ListingMatch | null } }>();
  const remoteCache = new Map<string, { at: number; exists: boolean; id: string | null }>();

  const playDuplicateSound = () => {
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const start = () => {
      const now = context.currentTime;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(1, now + 0.015);
      gain.gain.setValueAtTime(1, now + 0.42);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      gain.connect(context.destination);
      const tones: Array<[number, number, number]> = [[920, 0, 0.16], [620, 0.18, 0.16], [310, 0.36, 0.3]];
      for (const [frequency, offset, duration] of tones) {
        const oscillator = context.createOscillator();
        oscillator.type = "square";
        oscillator.frequency.setValueAtTime(frequency, now + offset);
        oscillator.connect(gain);
        oscillator.start(now + offset);
        oscillator.stop(now + offset + duration);
      }
      window.setTimeout(() => { void context.close(); }, 900);
    };
    if (context.state === "suspended") void context.resume().then(start, start);
    else start();
  };

  const hideConfirm = () => {
    pendingDelete = null;
    window.clearTimeout(noticeTimer);
    confirmBar.hidden = true;
    confirmBar.dataset.mode = "";
    confirmBar.dataset.tone = "";
    confirmTitle.textContent = "Delete this row?";
    confirmText.textContent = "";
    confirmYes.hidden = false;
    confirmNo.hidden = false;
    confirmOk.hidden = true;
  };

  const restoreGridFocus = () => {
    editing = false;
    paint();
    if (duplicateAlert) {
      focusCell(duplicateAlert.row, 0, false);
      revealCell(duplicateAlert.row);
      return;
    }
    root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
  };

  const showNotice = (message: string, bad = false) => {
    pendingDelete = null;
    window.clearTimeout(noticeTimer);
    confirmBar.dataset.mode = "notice";
    confirmBar.dataset.tone = bad ? "bad" : "ok";
    confirmTitle.textContent = bad ? "Please check this" : "Done";
    confirmText.textContent = message;
    confirmYes.hidden = true;
    confirmNo.hidden = true;
    confirmOk.hidden = false;
    confirmBar.hidden = false;
    if (bad) confirmOk.focus();
    else {
      noticeTimer = window.setTimeout(() => {
        if (confirmBar.dataset.mode === "notice" && confirmBar.dataset.tone === "ok") hideConfirm();
      }, 2600);
    }
  };

  const showToast = (message: string) => {
    showNotice(message);
  };

  const showConfirm = () => {
    window.clearTimeout(noticeTimer);
    confirmBar.dataset.mode = "confirm";
    confirmBar.dataset.tone = "bad";
    confirmYes.hidden = false;
    confirmNo.hidden = false;
    confirmOk.hidden = true;
    confirmBar.hidden = false;
    confirmNo.focus();
  };

  const hideMenu = () => {
    menu.hidden = true;
  };

  const rowFromTarget = (target: EventTarget | null) => {
    const cell = (target as HTMLElement | null)?.closest<HTMLTableCellElement>("td");
    const tr = cell?.parentElement as HTMLTableRowElement | null;
    if (!tr || (tr.dataset.kind !== "saved" && tr.dataset.kind !== "draft")) return null;
    const index = Number(tr.dataset.index);
    return Number.isInteger(index) ? index : null;
  };

  const rowChecked = (row: number) => selectedRow === row && active == null;

  const clearRowCheck = () => {
    selectedRow = null;
    selection = null;
    copiedRange = null;
    active = null;
    body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
  };

  const selectRow = (row: number) => {
    hideConfirm();
    hideMenu();
    editing = false;
    active = null;
    selectedRow = row;
    const lastCol = Math.max(0, visibleColumns().length - 1);
    selection = { r1: row, c1: 0, r2: row, c2: lastCol };
    body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
    paint();
    root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
  };

  const toggleRowCheck = (row: number) => {
    if (rowChecked(row)) {
      hideConfirm();
      hideMenu();
      clearRowCheck();
      paint();
      root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
      return;
    }
    selectRow(row);
  };

  const openMenu = (row: number, x: number, y: number) => {
    selectRow(row);
    menu.hidden = false;
    const width = menu.offsetWidth || 196;
    const height = menu.offsetHeight || 180;
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
    menu.querySelector<HTMLButtonElement>("button")?.focus();
  };

  const syncDeleteButton = () => {
    deleteButton.disabled = selectedRow == null && active == null;
  };

  const fieldName = (column: Column): keyof Draft | null => {
    if (column === "serial") return "serialNumber";
    if (column === "cost") return "costUsd";
    if (column === "date") return "scannedAt";
    if (column === "vendor") return "vendor";
    if (column === "status" || column === "model" || column === "brand" || column === "scanner" || column === "sku" || column === "upc") return column;
    return null;
  };

  const savedSerial = (row: SerialRow) => pendingSerials.get(row.id) ?? row.serialNumber;

  const savedValue = (row: SerialRow, column: Column): string => {
    if (column === "serial") return savedSerial(row);
    if (column === "status") return row.status;
    if (column === "model") return text(row.model);
    if (column === "brand") return row.brand;
    if (column === "cost") return money(row.costCents);
    if (column === "date") return scanDate(row.receivedAt ?? row.createdAt);
    if (column === "scanner") return text(row.scanner);
    if (column === "vendor") return text(row.supplierReference);
    if (column === "sku") return text(row.sku);
    return text(row.upc);
  };

  const draftValue = (draft: Draft, column: Column): string => {
    if (column === "serial") return draft.serialNumber;
    if (column === "status") return draftFilled(draft) ? draft.status : "";
    if (column === "model") return draft.model;
    if (column === "brand") return draft.brand;
    if (column === "cost") return draft.costUsd;
    if (column === "date") return draft.scannedAt ? scanDate(draft.scannedAt) : "";
    if (column === "scanner") return draft.scanner;
    if (column === "vendor") return draft.vendor;
    if (column === "sku") return draft.sku;
    if (column === "upc") return draft.upc;
    return "";
  };

  const draftReady = (draft: Draft) => Boolean(draft.serialNumber && (draft.model || draft.partNumber || draft.sku || draft.upc));

  const draftFromSaved = (row: SerialRow): Draft => ({
    serialNumber: savedSerial(row),
    status: row.status || "available",
    model: text(row.model),
    partNumber: text(row.partNumber),
    brand: row.brand,
    costUsd: row.costCents == null ? "" : (row.costCents / 100).toFixed(2),
    scannedAt: row.receivedAt ?? row.createdAt,
    scanner: text(row.scanner),
    vendor: text(row.supplierReference),
    sku: text(row.sku),
    upc: text(row.upc),
  });

  const visibleSerials = () => view.map((item) => item.kind === "saved" ? savedSerial(item.row) : item.draft.serialNumber);

  const localDuplicates = () => duplicateSerialKeys(visibleSerials());

  const isDuplicateSerial = (value: string, selfId?: string) => {
    const key = serialKey(value);
    if (!key) return false;
    if (localDuplicates().has(key)) return true;
    const remoteId = remoteTaken.get(key);
    return Boolean(remoteId && remoteId !== selfId);
  };

  const scanCount = (value: string) => value.trim().length;

  const columnScanError = async (column: Column, value: string) => {
    const scanned = value.trim();
    if (!scanned) return null;
    if (column === "upc") {
      if (!/^\d{12}$/.test(scanned)) return `UPC is always 12 digits. This entry has ${scanCount(scanned)}. A serial number goes in the Serial Number column.`;
      return null;
    }
    if (column !== "serial") return null;
    if (/^\d{12}$/.test(scanned)) {
      return "upc-scan";
    }
    if (!/^[A-Za-z0-9-]+$/.test(scanned)) {
      return "That scan is not a serial number. A serial uses letters, numbers, or hyphens.";
    }
    const found = await lookupListing(scanned);
    if ("error" in found) return null;
    const match = found.match;
    if (!match) return null;
    const key = scanned.toLowerCase();
    if ((match.upc ?? "") === scanned) return "That scan is a UPC. Scan it in the UPC column.";
    if ((match.partNumber ?? "").toLowerCase() === key || (match.model ?? "").toLowerCase() === key) {
      return "That scan is a part number or model. Enter it in the Model# column.";
    }
    if ((match.sku ?? "").toLowerCase() === key) return "That scan is a SKU. Scan it in the SKU column.";
    return null;
  };

  const lookupListing = async (query: string) => {
    const key = query.trim().toLowerCase();
    const cached = listingCache.get(key);
    if (cached && Date.now() - cached.at < 30000) return cached.result;
    const response = await fetch(`/api/admin/stock/?lookup=${encodeURIComponent(query.trim())}`, {
      headers: { accept: "application/json" },
    });
    const payload = await response.json() as { error?: string; match?: ListingMatch | null };
    const result = !response.ok
      ? { error: payload.error ?? "That listing could not be looked up." }
      : { match: payload.match ?? null };
    listingCache.set(key, { at: Date.now(), result });
    return result;
  };

  const applyListing = (draft: Draft, match: ListingMatch) => {
    draft.model = text(match.model);
    draft.partNumber = text(match.partNumber);
    draft.brand = match.brand;
    draft.sku = text(match.sku);
    draft.upc = text(match.upc);
    if (match.costCents != null) draft.costUsd = (match.costCents / 100).toFixed(2);
  };

  const lookupRemoteSerial = async (serial: string, excludeId?: string) => {
    const key = serialKey(serial);
    if (!key) return false;
    const cached = remoteCache.get(key);
    let exists = false;
    let id: string | null = null;
    if (cached && Date.now() - cached.at < 15000) {
      exists = cached.exists;
      id = cached.id;
    } else {
      const response = await fetch(`/api/admin/stock/?exactSerial=${encodeURIComponent(serial.trim())}`, {
        headers: { accept: "application/json" },
      });
      if (!response.ok) return false;
      const payload = await response.json() as { exists?: boolean; id?: string | null };
      exists = Boolean(payload.exists);
      id = payload.id ?? null;
      remoteCache.set(key, { at: Date.now(), exists, id });
    }
    if (exists && id && id !== excludeId) {
      remoteTaken.set(key, id);
      return true;
    }
    if (remoteTaken.get(key) && remoteTaken.get(key) !== excludeId) remoteTaken.delete(key);
    return false;
  };

  const rememberSerial = (serial: string, id: string) => {
    const key = serialKey(serial);
    if (!key) return;
    remoteTaken.set(key, id);
    remoteCache.set(key, { at: Date.now(), exists: true, id });
  };

  const forgetSerial = (serial: string) => {
    const key = serialKey(serial);
    if (!key) return;
    remoteTaken.delete(key);
    remoteCache.delete(key);
  };

  const refreshRemoteDuplicates = async () => {
    const serials = new Set(visibleSerials().map((value) => value.trim()).filter(Boolean));
    await Promise.all([...serials].map((serial) => lookupRemoteSerial(serial)));
  };

  const ensureEmptyRows = () => {
    const emptyCount = view.filter((item) => item.kind === "draft" && !draftFilled(item.draft)).length;
    for (let index = emptyCount; index < EMPTY_ROWS; index += 1) {
      view.push({ kind: "draft", draft: emptyDraft() });
    }
  };

  const syncView = (saved: SerialRow[]) => {
    const anchors = view.flatMap((item, index) => {
      if (item.kind !== "draft") return [];
      const before = view.slice(index + 1).find((next) => next.kind === "saved");
      const after = [...view.slice(0, index)].reverse().find((prev) => prev.kind === "saved");
      // Blank rows under the last saved row are grid padding and are rebuilt at the end.
      if (!draftFilled(item.draft) && !before) return [];
      return [{
        draft: item.draft,
        beforeId: before && before.kind === "saved" ? before.row.id : null,
        afterId: after && after.kind === "saved" ? after.row.id : null,
      }];
    });
    const next: ViewRow[] = saved.map((row) => ({ kind: "saved", row }));
    for (const anchor of [...anchors].reverse()) {
      const draftRow: ViewRow = { kind: "draft", draft: anchor.draft };
      if (anchor.beforeId) {
        const at = next.findIndex((item) => item.kind === "saved" && item.row.id === anchor.beforeId);
        next.splice(at < 0 ? next.length : at, 0, draftRow);
      } else if (anchor.afterId) {
        const at = next.findIndex((item) => item.kind === "saved" && item.row.id === anchor.afterId);
        next.splice(at < 0 ? next.length : at + 1, 0, draftRow);
      } else {
        next.push(draftRow);
      }
    }
    view = next;
    ensureEmptyRows();
  };

  const applyFields = () => {
    for (const field of FIELDS) {
      const shown = root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)?.checked ?? true;
      root.querySelectorAll<HTMLElement>(`[data-field="${field}"]`).forEach((node) => {
        if (node instanceof HTMLInputElement && node.type === "checkbox") return;
        node.hidden = !shown;
      });
    }
  };

  const visibleColumns = () => COLUMNS.filter((column) => {
    if (column === "serial") return true;
    const box = root.querySelector<HTMLInputElement>(`input[data-field="${column}"]`);
    return box?.checked ?? true;
  });

  const renderViews = (views: Array<{ brand: string; count: number }>) => {
    const signature = views.map((item) => `${item.brand}:${item.count}`).join("|");
    if (viewList.dataset.signature === signature && viewList.dataset.brand === brand) return;
    viewList.dataset.signature = signature;
    viewList.dataset.brand = brand;
    viewList.replaceChildren();
    for (const item of views) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${item.brand} (${item.count})`;
      if (brand === item.brand) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => {
        brand = item.brand;
        page = 1;
        void load();
      });
      viewList.append(button);
    }
    const all = root.querySelector<HTMLButtonElement>(".serial-views > button");
    if (all) {
      if (brand === "") all.setAttribute("aria-current", "page");
      else all.removeAttribute("aria-current");
    }
  };

  const cellEditor = (column: Column, value: string): HTMLInputElement | HTMLSelectElement => {
    if (column === "status") {
      const select = document.createElement("select");
      for (const item of STATUSES) select.append(new Option(item, item, false, item === value));
      return select;
    }
    const input = document.createElement("input");
    input.value = column === "date" ? dateInput(value) || value : value.replace(/^\$/, "").replace(/,/g, "");
    input.autocomplete = "off";
    if (column === "date") input.type = "datetime-local";
    if (column === "cost") input.inputMode = "decimal";
    return input;
  };

  const statusCell = (td: HTMLTableCellElement, _serial: string, statusText: string, _selfId?: string) => {
    const span = document.createElement("span");
    span.textContent = statusText;
    td.append(span);
  };

  const cellText = (item: ViewRow, column: Column) => (
    item.kind === "saved" ? savedValue(item.row, column) : draftValue(item.draft, column)
  );

  const fillCell = (td: HTMLTableCellElement, item: ViewRow, column: Column, rowIndex: number) => {
    td.className = "";
    td.dataset.col = column;
    if (column !== "serial") td.dataset.field = column;
    else delete td.dataset.field;
    td.replaceChildren();
    if (item.kind === "saved") {
      if (column === "status") statusCell(td, savedSerial(item.row), item.row.status, item.row.id);
      else {
        const span = document.createElement("span");
        span.textContent = savedValue(item.row, column);
        td.append(span);
      }
    } else if (column === "status") {
      statusCell(td, item.draft.serialNumber, draftValue(item.draft, column));
    } else {
      const span = document.createElement("span");
      span.textContent = draftValue(item.draft, column);
      td.append(span);
    }
    if (column === "serial" && duplicateAlert?.row === rowIndex) {
      td.classList.add("serial-scan-duplicate");
      let span = td.querySelector("span");
      if (!span) {
        span = document.createElement("span");
        td.replaceChildren(span);
      }
      span.classList.add("serial-rejected");
      span.textContent = duplicateAlert.serial;
    }
  };

  const structureKey = () => `${visibleColumns().join(",")}|${view.map((item) => item.kind === "saved" ? item.row.id : "draft").join(",")}`;

  const inRange = (range: GridRange | null, row: number, col: number) => {
    if (!range) return false;
    const r1 = Math.min(range.r1, range.r2);
    const r2 = Math.max(range.r1, range.r2);
    const c1 = Math.min(range.c1, range.c2);
    const c2 = Math.max(range.c1, range.c2);
    return row >= r1 && row <= r2 && col >= c1 && col <= c2;
  };

  const applySelection = () => {
    const columns = visibleColumns();
    body.querySelectorAll<HTMLTableRowElement>("tr").forEach((tr) => {
      const row = Number(tr.dataset.index);
      const checked = selectedRow === row && !active;
      tr.classList.toggle("serial-row-selected", checked);
      tr.classList.toggle("serial-row-checked", checked);
      const circle = tr.querySelector<HTMLButtonElement>(".serial-row-circle");
      if (circle) {
        circle.setAttribute("aria-pressed", checked ? "true" : "false");
        circle.setAttribute("aria-label", checked ? `Unselect row ${row + 1}` : `Select row ${row + 1}`);
      }
      columns.forEach((column, col) => {
        const td = tr.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`);
        if (!td) return;
        td.classList.toggle("serial-range", inRange(selection, row, col));
        td.classList.toggle("serial-copied", inRange(copiedRange, row, col));
        td.classList.toggle("serial-active", Boolean(active && active.row === row && active.col === col));
      });
    });
    if (active && !editing) {
      const column = columns[active.col];
      const td = column ? rowElement(active.row)?.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`) : null;
      if (td) placeFillHandle(td);
    }
    syncDeleteButton();
  };

  const paint = () => {
    const columns = visibleColumns();
    const key = structureKey();
    const keepEditor = editing && active
      ? body.querySelector<HTMLInputElement | HTMLSelectElement>("td.serial-active input, td.serial-active select")
      : null;
    const keptValue = keepEditor?.value;
    const rebuilt = body.dataset.structure !== key || body.children.length !== view.length;
    if (rebuilt) {
      const fragment = document.createDocumentFragment();
      view.forEach((item, rowIndex) => {
        const tr = document.createElement("tr");
        tr.dataset.kind = item.kind;
        tr.dataset.index = String(rowIndex);
        if (item.kind === "draft") tr.className = "serial-draft";
        const num = document.createElement("td");
        num.className = "serial-rownum";
        const label = document.createElement("span");
        label.className = "serial-rownum-label";
        label.textContent = String(rowIndex + 1);
        const circle = document.createElement("button");
        circle.type = "button";
        circle.className = "serial-row-circle";
        circle.setAttribute("aria-pressed", "false");
        circle.setAttribute("aria-label", `Select row ${rowIndex + 1}`);
        num.append(label, circle);
        tr.append(num);
        for (const column of columns) {
          const td = document.createElement("td");
          fillCell(td, item, column, rowIndex);
          tr.append(td);
        }
        fragment.append(tr);
      });
      body.replaceChildren(fragment);
      body.dataset.structure = key;
    } else {
      view.forEach((item, rowIndex) => {
        const tr = rowElement(rowIndex);
        if (!tr) return;
        tr.dataset.kind = item.kind;
        tr.classList.toggle("serial-draft", item.kind === "draft");
        const label = tr.querySelector(".serial-rownum-label");
        if (label) label.textContent = String(rowIndex + 1);
        const circle = tr.querySelector<HTMLButtonElement>(".serial-row-circle");
        if (circle) circle.setAttribute("aria-label", `Select row ${rowIndex + 1}`);
        for (const column of columns) {
          const td = tr.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`);
          if (!td) continue;
          if (keepEditor && active && active.row === rowIndex && columns[active.col] === column) continue;
          fillCell(td, item, column, rowIndex);
        }
      });
    }
    applyFields();
    if (rebuilt && keepEditor && active && keptValue != null) {
      const row = active.row;
      const col = active.col;
      editing = false;
      focusCell(row, col, true);
      const editor = body.querySelector<HTMLInputElement | HTMLSelectElement>("td.serial-active input, td.serial-active select");
      if (editor) {
        editor.value = keptValue;
        if (editor instanceof HTMLInputElement) editor.setSelectionRange(keptValue.length, keptValue.length);
      }
      return;
    }
    applySelection();
  };

  const rowElement = (row: number) => body.querySelector<HTMLTableRowElement>(`tr[data-index="${row}"]`);

  const revealCell = (row: number) => {
    const tr = rowElement(row);
    const scroller = root.querySelector<HTMLElement>(".serial-scroll");
    if (!tr || !scroller) return;
    const rowBox = tr.getBoundingClientRect();
    const viewBox = scroller.getBoundingClientRect();
    if (rowBox.top < viewBox.top + 32 || rowBox.bottom > viewBox.bottom) {
      tr.scrollIntoView({ block: "nearest" });
    }
  };

  const focusCell = (row: number, col: number, edit: boolean, extend = false) => {
    const columns = visibleColumns();
    const column = columns[col];
    const tr = rowElement(row);
    const td = column ? tr?.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`) : null;
    const item = view[row];
    if (!td || !column || !item) return;
    if (!extend || !selection) selection = { r1: row, c1: col, r2: row, c2: col };
    else selection = { ...selection, r2: row, c2: col };
    active = { row, col };
    selectedRow = row;
    editing = false;
    applySelection();
    if (!edit) {
      root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
      return;
    }
    editing = true;
    const current = item.kind === "saved"
      ? (column === "status" ? item.row.status : savedValue(item.row, column))
      : column === "serial" && duplicateAlert?.row === row
        ? ""
        : column === "status" && !draftFilled(item.draft)
          ? item.draft.status
          : draftValue(item.draft, column);
    const editorSeed = column === "date"
      ? (item.kind === "saved" ? dateInput(item.row.receivedAt ?? item.row.createdAt) : item.draft.scannedAt)
      : current;
    const editor = cellEditor(column, editorSeed);
    td.replaceChildren(editor);
    editor.focus();
    if (editor instanceof HTMLInputElement) editor.select();
    const commit = (move: "down" | "right" | "left" | "none") => {
      const value = editor.value;
      committing = true;
      editing = false;
      commitDepth += 1;
      const lastRow = view.length - 1;
      const lastCol = visibleColumns().length - 1;
      if (move === "down") {
        const nextRow = Math.min(row + 1, lastRow);
        focusCell(nextRow, col, true);
        revealCell(nextRow);
      } else if (move === "right") {
        focusCell(row, Math.min(col + 1, lastCol), true);
      } else if (move === "left") {
        focusCell(row, Math.max(col - 1, 0), true);
      } else {
        focusCell(row, col, false);
      }
      void saveCell(row, column, value).then((result) => {
        if (result !== "duplicate" && result !== "error") return;
        const nextEditor = body.querySelector<HTMLInputElement>("td.serial-active input");
        const nextBusy = Boolean(editing && nextEditor && nextEditor.value.trim());
        if (!nextBusy) {
          editing = false;
          paint();
          focusCell(row, col, false);
          revealCell(row);
        }
      }).finally(() => {
        commitDepth = Math.max(0, commitDepth - 1);
        committing = commitDepth > 0;
      });
    };
    editor.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit("down");
      } else if (event.key === "Tab") {
        event.preventDefault();
        commit(event.shiftKey ? "left" : "right");
      } else if (event.key === "Escape") {
        event.preventDefault();
        editing = false;
        paint();
        focusCell(row, col, false);
      }
    });
    editor.addEventListener("blur", () => {
      window.setTimeout(() => {
        if (committing || !editing || !editor.isConnected || td.contains(document.activeElement)) return;
        editing = false;
        void saveCell(row, column, editor.value);
      }, 0);
    });
  };

  type SaveResult = "saved" | "duplicate" | "error" | "noop";

  const asSerialRow = (record: SerialRow): SerialRow => ({
    id: record.id,
    productId: record.productId,
    serialNumber: record.serialNumber,
    status: record.status,
    costCents: record.costCents,
    scanner: record.scanner,
    supplierReference: record.supplierReference,
    receivedAt: record.receivedAt,
    createdAt: record.createdAt,
    brand: record.brand,
    model: record.model,
    sku: record.sku,
    upc: record.upc,
    partNumber: record.partNumber,
  });

  const refreshSummary = async () => {
    const [sortKey, dir] = sort.value.split("-");
    const params = new URLSearchParams({
      q: search.value.trim(),
      brand,
      status: status.value,
      sort: sortKey ?? "date",
      dir: dir ?? "desc",
      page: String(page),
    });
    const response = await fetch(`/api/admin/stock/?${params}`, { headers: { accept: "application/json" } });
    if (!response.ok) return;
    const payload = await response.json() as {
      total?: number;
      costCents?: number;
      pageSize?: number;
      views?: Array<{ brand: string; count: number }>;
    };
    const total = payload.total ?? 0;
    const pageSize = payload.pageSize ?? 100;
    pages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, pages);
    renderViews(payload.views ?? []);
    count.textContent = `${total.toLocaleString("en-US")} devices`;
    cost.textContent = money(payload.costCents ?? 0);
    pageLabel.textContent = `Page ${page} of ${pages}`;
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
  };

  const saveCell = (row: number, column: Column, value: string) => {
    const run = saveChain.then(async () => {
      saving = true;
      try {
        return await saveCellNow(row, column, value);
      } finally {
        saving = false;
      }
    });
    saveChain = run.then(() => undefined, () => undefined);
    return run;
  };

  const flagDuplicate = (serial: string, row: number): SaveResult => {
    const item = view[row];
    if (item?.kind === "draft") {
      item.draft.serialNumber = "";
      if (!item.draft.model && !item.draft.partNumber && !item.draft.sku && !item.draft.upc && !item.draft.brand && !item.draft.costUsd && !item.draft.scanner && !item.draft.vendor) {
        item.draft.scannedAt = "";
        item.draft.status = "available";
      }
    } else if (item?.kind === "saved") {
      pendingSerials.delete(item.row.id);
    }
    duplicateAlert = { row, serial };
    paint();
    playDuplicateSound();
    showNotice(`Serial ${serial} is already recorded. The second scan was not saved.`, true);
    return "duplicate";
  };

  const saveCellNow = async (row: number, column: Column, value: string): Promise<SaveResult> => {
    placedSerial = "";
    const item = view[row];
    if (!item) return "noop";
    if (duplicateAlert?.row === row && (column !== "serial" || value.trim() !== duplicateAlert.serial)) duplicateAlert = null;
    if (item.kind === "saved") {
      const current = item.row;
      const key = fieldName(column);
      if (!key) {
        paint();
        return "noop";
      }
      const nextValue = column === "date" ? scannedAtValue(value) : value.trim();
      const scanError = await columnScanError(column, nextValue);
      if (scanError === "upc-scan") {
        const found = await lookupListing(nextValue);
        if ("error" in found || !found.match) {
          showNotice(found && "error" in found ? (found.error ?? "That UPC could not be looked up.") : "No listing matches that 12-digit UPC.", true);
          paint();
          return "error";
        }
        const tr = rowElement(row);
        tr?.classList.add("serial-saving");
        const response = await fetch(`/api/admin/stock/${encodeURIComponent(current.id)}/`, {
          method: "PATCH",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            csrf,
            serialNumber: savedSerial(current),
            status: current.status,
            productId: found.match.id,
            model: found.match.model ?? "",
            brand: found.match.brand,
            sku: found.match.sku ?? "",
            upc: found.match.upc ?? "",
            partNumber: found.match.partNumber ?? "",
            costUsd: current.costCents == null && found.match.costCents != null
              ? (found.match.costCents / 100).toFixed(2)
              : (current.costCents == null ? "" : (current.costCents / 100).toFixed(2)),
            scannedAt: current.receivedAt ?? current.createdAt,
            scanner: current.scanner ?? "",
            supplierReference: current.supplierReference ?? "",
          }),
        });
        const payload = await response.json() as { error?: string; record?: SerialRow };
        if (!response.ok || !payload.record) {
          showNotice(payload.error ?? "That UPC could not be saved.", true);
          paint();
          return "error";
        }
        view[row] = { kind: "saved", row: asSerialRow(payload.record) };
        showNotice(`That 12-digit scan is a UPC. Serial ${payload.record.serialNumber} was updated from the listing.`);
        paint();
        void refreshSummary();
        return "saved";
      }
      if (scanError) {
        showNotice(scanError, true);
        paint();
        return "error";
      }
      const previous = column === "cost"
        ? (current.costCents == null ? "" : (current.costCents / 100).toFixed(2))
        : column === "date"
          ? (current.receivedAt ?? current.createdAt)
          : column === "serial"
            ? savedSerial(current)
            : savedValue(current, column);
      const sameScan = column === "date" && dateInput(nextValue) === dateInput(previous);
      if (nextValue === previous || sameScan || (column === "cost" && nextValue === previous)) {
        paint();
        return "noop";
      }
      let listing: ListingMatch | null = null;
      if (column === "model" || column === "sku" || column === "upc") {
        const found = await lookupListing(nextValue);
        if ("error" in found) {
          showNotice(found.error ?? "That listing could not be looked up.", true);
          paint();
          return "error";
        }
        if (!found.match) {
          showNotice("No listing matches that model, SKU, or UPC.", true);
          paint();
          return "error";
        }
        listing = found.match;
      }
      if (column === "serial") {
        pendingSerials.set(current.id, nextValue);
        const localHit = Boolean(nextValue) && localDuplicates().has(serialKey(nextValue));
        const remoteHit = nextValue ? await lookupRemoteSerial(nextValue, current.id) : false;
        if (localHit || remoteHit) {
          return flagDuplicate(nextValue, row);
        }
      } else if (isDuplicateSerial(savedSerial(current), current.id)) {
        return flagDuplicate(savedSerial(current), row);
      }
      const tr = rowElement(row);
      tr?.classList.add("serial-saving");
      const response = await fetch(`/api/admin/stock/${encodeURIComponent(current.id)}/`, {
        method: "PATCH",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          csrf,
          serialNumber: column === "serial" ? nextValue : savedSerial(current),
          status: column === "status" ? nextValue : current.status,
          ...(listing ? {
            productId: listing.id,
            model: listing.model ?? "",
            brand: listing.brand,
            sku: listing.sku ?? "",
            upc: listing.upc ?? "",
            partNumber: listing.partNumber ?? "",
          } : {}),
          ...(column === "model" && !listing ? { model: nextValue, brand: current.brand } : {}),
          ...(column === "brand" ? { brand: nextValue, model: current.model ?? "" } : {}),
          ...(column === "sku" && !listing ? { sku: nextValue } : {}),
          ...(column === "upc" && !listing ? { upc: nextValue } : {}),
          costUsd: column === "cost"
            ? nextValue
            : listing?.costCents != null && current.costCents == null
              ? (listing.costCents / 100).toFixed(2)
              : (current.costCents == null ? "" : (current.costCents / 100).toFixed(2)),
          scannedAt: column === "date" ? nextValue : (current.receivedAt ?? current.createdAt),
          scanner: column === "scanner" ? nextValue : (current.scanner ?? ""),
          supplierReference: column === "vendor" ? nextValue : (current.supplierReference ?? ""),
        }),
      });
      const payload = await response.json() as { error?: string; record?: SerialRow };
      if (!response.ok || !payload.record) {
        if (/already recorded/i.test(payload.error ?? "")) {
          pendingSerials.set(current.id, column === "serial" ? nextValue : savedSerial(current));
          await lookupRemoteSerial(savedSerial(current), current.id);
          return flagDuplicate(savedSerial(current), row);
        }
        pendingSerials.delete(current.id);
        showNotice(payload.error ?? "That cell could not be saved to the database.", true);
        paint();
        return "error";
      }
      pendingSerials.delete(current.id);
      if (column === "serial") {
        forgetSerial(current.serialNumber);
        rememberSerial(payload.record.serialNumber, payload.record.id);
      }
      view[row] = { kind: "saved", row: asSerialRow(payload.record) };
      showNotice(`Updated serial ${payload.record.serialNumber} in the database.`);
      paint();
      void refreshSummary();
      return "saved";
    }

    const draft = item.draft;
    const key = fieldName(column);
    if (!key) return "noop";
    const incoming = column === "date" ? scannedAtValue(value) : value.trim();
    const scanError = await columnScanError(column, incoming);
    if (scanError === "upc-scan") {
      draft.upc = incoming;
      const found = await lookupListing(incoming);
      if ("error" in found || !found.match) {
        draft.upc = "";
        showNotice(found && "error" in found ? (found.error ?? "That UPC could not be looked up.") : "No listing matches that 12-digit UPC.", true);
        paint();
        return "error";
      }
      applyListing(draft, found.match);
      showNotice(`That 12-digit scan is a UPC. It was placed in the UPC column for ${found.match.brand}.`);
      if (!draft.serialNumber || !draftReady(draft)) {
        paint();
        return "noop";
      }
    } else if (scanError) {
      showNotice(scanError, true);
      paint();
      return "error";
    } else {
      draft[key] = incoming;
    }
    if (column === "serial" && draft.serialNumber) {
      const scanned = draft.serialNumber;
      const localHit = localDuplicates().has(serialKey(scanned));
      const remoteHit = await lookupRemoteSerial(scanned);
      if (localHit || remoteHit) {
        return flagDuplicate(scanned, row);
      }
    }
    if (column === "serial" && draft.serialNumber && !draft.scannedAt) draft.scannedAt = new Date().toISOString();
    if ((column === "model" || column === "sku" || column === "upc") && draft[key]) {
      const found = await lookupListing(draft[key]);
      if ("error" in found) {
        showNotice(found.error ?? "That listing could not be looked up.", true);
        paint();
        return "error";
      }
      if (!found.match) {
        paint();
        showNotice("No listing matches that model, SKU, or UPC.", true);
        return "error";
      }
      applyListing(draft, found.match);
    }
    if (draft.serialNumber) {
      const localHit = localDuplicates().has(serialKey(draft.serialNumber));
      const remoteHit = await lookupRemoteSerial(draft.serialNumber);
      if (localHit || remoteHit) {
        return flagDuplicate(draft.serialNumber, row);
      }
    }
    if (!draftReady(draft)) {
      paint();
      if (draft.serialNumber) showNotice("Enter a matching model, SKU, or UPC to save this row to the database.", true);
      return "noop";
    }
    const tr = rowElement(row);
    tr?.classList.add("serial-saving");
    const response = await fetch("/api/admin/stock/", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        csrf,
        serialNumber: draft.serialNumber,
        status: draft.status || "available",
        model: draft.model,
        partNumber: draft.partNumber,
        brand: draft.brand,
        sku: draft.sku,
        upc: draft.upc,
        costUsd: draft.costUsd,
        scannedAt: draft.scannedAt || new Date().toISOString(),
        scanner: draft.scanner,
        supplierReference: draft.vendor,
      }),
    });
    const payload = await response.json() as { error?: string; record?: SerialRow };
    if (!response.ok || !payload.record) {
      if (/already recorded/i.test(payload.error ?? "")) {
        await lookupRemoteSerial(draft.serialNumber);
        return flagDuplicate(draft.serialNumber, row);
      }
      showNotice(payload.error ?? "That row could not be saved to the database.", true);
      paint();
      return "error";
    }
    rememberSerial(payload.record.serialNumber, payload.record.id);
    view[row] = { kind: "saved", row: asSerialRow(payload.record) };
    ensureEmptyRows();
    showNotice(`Saved serial ${payload.record.serialNumber} to the database.`);
    paint();
    void refreshSummary();
    return "saved";
  };

  const load = async () => {
    const requestId = ++loadId;
    const [sortKey, dir] = sort.value.split("-");
    const params = new URLSearchParams({
      q: search.value.trim(),
      brand,
      status: status.value,
      sort: sortKey ?? "date",
      dir: dir ?? "desc",
      page: String(page),
    });
    const response = await fetch(`/api/admin/stock/?${params}`, { headers: { accept: "application/json" } });
    if (requestId !== loadId) return;
    if (!response.ok) {
      showNotice("Serial numbers could not be loaded.", true);
      return;
    }
    const payload = await response.json() as {
      rows?: SerialRow[];
      total?: number;
      costCents?: number;
      pageSize?: number;
      views?: Array<{ brand: string; count: number }>;
    };
    if (requestId !== loadId) return;
    rows = payload.rows ?? [];
    for (const id of [...pendingSerials.keys()]) {
      if (!rows.some((row) => row.id === id)) pendingSerials.delete(id);
    }
    syncView(rows);
    const total = payload.total ?? 0;
    const pageSize = payload.pageSize ?? 100;
    pages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, pages);
    if (selectedRow != null && selectedRow >= view.length) selectedRow = null;
    renderViews(payload.views ?? []);
    if (requestId !== loadId) return;
    paint();
    void refreshRemoteDuplicates().then(() => {
      if (requestId === loadId) paint();
    });
    count.textContent = `${total.toLocaleString("en-US")} devices`;
    cost.textContent = money(payload.costCents ?? 0);
    pageLabel.textContent = `Page ${page} of ${pages}`;
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
  };

  const fillValue = (row: number, column: Column) => {
    const item = view[row];
    if (!item) return "";
    if (item.kind === "saved") {
      if (column === "cost") return item.row.costCents == null ? "" : (item.row.costCents / 100).toFixed(2);
      if (column === "date") return item.row.receivedAt ?? item.row.createdAt;
      if (column === "status") return item.row.status;
      return savedValue(item.row, column);
    }
    if (column === "date") return item.draft.scannedAt;
    if (column === "cost") return item.draft.costUsd;
    if (column === "status") return item.draft.status;
    return draftValue(item.draft, column);
  };

  const placeFillHandle = (td: HTMLTableCellElement) => {
    body.querySelectorAll(".serial-fill").forEach((node) => node.remove());
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "serial-fill";
    handle.setAttribute("aria-label", "Drag to copy this cell");
    td.append(handle);
  };

  let fillDrag: { row: number; col: number; value: string } | null = null;

  const markFillRange = (toRow: number, toCol: number) => {
    body.querySelectorAll(".serial-fill-target").forEach((node) => node.classList.remove("serial-fill-target"));
    if (!fillDrag) return;
    const rowStart = Math.min(fillDrag.row, toRow);
    const rowEnd = Math.max(fillDrag.row, toRow);
    const colStart = Math.min(fillDrag.col, toCol);
    const colEnd = Math.max(fillDrag.col, toCol);
    const columns = visibleColumns();
    for (let row = rowStart; row <= rowEnd; row += 1) {
      for (let col = colStart; col <= colEnd; col += 1) {
        const column = columns[col];
        rowElement(row)?.querySelector(`td[data-col="${column}"]`)?.classList.add("serial-fill-target");
      }
    }
  };

  const finishFill = async (toRow: number, toCol: number) => {
    const drag = fillDrag;
    fillDrag = null;
    body.querySelectorAll(".serial-fill-target").forEach((node) => node.classList.remove("serial-fill-target"));
    if (!drag) return;
    const columns = visibleColumns();
    const rowStart = Math.min(drag.row, toRow);
    const rowEnd = Math.max(drag.row, toRow);
    const colStart = Math.min(drag.col, toCol);
    const colEnd = Math.max(drag.col, toCol);
    let copied = 0;
    for (let row = rowStart; row <= rowEnd; row += 1) {
      for (let col = colStart; col <= colEnd; col += 1) {
        if (row === drag.row && col === drag.col) continue;
        const column = columns[col];
        if (!column) continue;
        const result = await saveCell(row, column, drag.value);
        if (result === "saved" || result === "noop") copied += 1;
        if (result === "duplicate") break;
      }
    }
    if (copied) {
      selection = { r1: rowStart, c1: colStart, r2: rowEnd, c2: colEnd };
      showNotice(`Copied ${drag.value || "the blank cell"} to ${copied} ${copied === 1 ? "cell" : "cells"}.`);
    }
    if (active) focusCell(active.row, active.col, false);
  };

  const selectionGrid = () => {
    if (!selection && active) selection = { r1: active.row, c1: active.col, r2: active.row, c2: active.col };
    if (!selection) return [] as string[][];
    const r1 = Math.min(selection.r1, selection.r2);
    const r2 = Math.max(selection.r1, selection.r2);
    const c1 = Math.min(selection.c1, selection.c2);
    const c2 = Math.max(selection.c1, selection.c2);
    const columns = visibleColumns();
    const grid: string[][] = [];
    for (let row = r1; row <= r2; row += 1) {
      const line: string[] = [];
      for (let col = c1; col <= c2; col += 1) {
        const column = columns[col];
        line.push(column ? fillValue(row, column) : "");
      }
      grid.push(line);
    }
    return grid;
  };

  const copySelection = () => {
    const grid = selectionGrid();
    if (!grid.length || !selection) return "";
    copiedRange = {
      r1: Math.min(selection.r1, selection.r2),
      c1: Math.min(selection.c1, selection.c2),
      r2: Math.max(selection.r1, selection.r2),
      c2: Math.max(selection.c1, selection.c2),
    };
    applySelection();
    showToast(copiedNotice(rangeSize(selection).cells));
    return toTsv(grid);
  };

  const pasteText = async (text: string) => {
    const originRow = active?.row ?? selectedRow;
    const originCol = active?.col ?? 0;
    if (originRow == null) return;
    const clipboard = parseTsv(text);
    const columns = visibleColumns();
    const targets = pasteTargets(
      { row: Math.min(selection?.r1 ?? originRow, selection?.r2 ?? originRow), col: Math.min(selection?.c1 ?? originCol, selection?.c2 ?? originCol) },
      clipboard,
      selection,
      view.length - 1,
      columns.length - 1,
    );
    if (!targets.length) return;
    copiedRange = null;
    for (const target of targets) {
      const column = columns[target.col];
      if (!column) continue;
      const result = await saveCell(target.row, column, target.value);
      if (result === "duplicate") break;
    }
    const last = targets[targets.length - 1] ?? targets[0];
    selection = {
      r1: targets[0].row,
      c1: targets[0].col,
      r2: last.row,
      c2: last.col,
    };
    focusCell(targets[0].row, targets[0].col, false);
    applySelection();
  };

  const gridClipboardActive = () => {
    const current = document.activeElement;
    if (editing) return false;
    if (!active && !selection && selectedRow == null) return false;
    if (current === search || current === status || current === sort) return false;
    return Boolean(current && (root.contains(current) || current === document.body));
  };

  const cellUnderPoint = (x: number, y: number) => {
    const node = document.elementFromPoint(x, y);
    const td = node instanceof Element ? node.closest<HTMLTableCellElement>("td[data-col]") : null;
    return td ? cellPosition(td) : null;
  };

  const cellPosition = (td: HTMLTableCellElement) => {
    const tr = td.parentElement as HTMLTableRowElement | null;
    if (!tr) return null;
    const row = Number(tr.dataset.index);
    const col = visibleColumns().indexOf(td.dataset.col as Column);
    if (!Number.isInteger(row) || col < 0) return null;
    return { row, col };
  };

  const insertDraft = (row: number, where: "above" | "below", draft = emptyDraft()) => {
    const at = where === "above" ? row : row + 1;
    view.splice(Math.max(0, Math.min(at, view.length)), 0, { kind: "draft", draft });
    selectedRow = where === "above" ? row : row + 1;
    active = null;
    paint();
    focusCell(selectedRow, 0, true);
    rowElement(selectedRow)?.scrollIntoView({ block: "nearest" });
  };

  const duplicateRow = async () => {
    const row = selectedRow ?? active?.row;
    if (row == null) return;
    const item = view[row];
    if (!item) return;
    const draft = item.kind === "saved" ? draftFromSaved(item.row) : { ...item.draft };
    insertDraft(row, "below", draft);
    const copyRow = selectedRow;
    if (!draft.serialNumber) {
      showNotice("Duplicated the row. Enter a unique serial number before it can save.");
    } else {
      const localHit = localDuplicates().has(serialKey(draft.serialNumber));
      const remoteHit = await lookupRemoteSerial(draft.serialNumber);
      if (localHit || remoteHit) flagDuplicate(draft.serialNumber, copyRow ?? row);
      else if (draftReady(draft)) showNotice("Duplicated the row. Change the serial number before it can save.");
      else showNotice("Duplicated the row.");
    }
    if (copyRow != null) focusCell(copyRow, 0, true);
  };

  body.addEventListener("mousedown", (event) => {
    if (event.button === 2) return;
    const handle = (event.target as HTMLElement).closest<HTMLElement>(".serial-fill");
    if (handle && active) {
      event.preventDefault();
      event.stopPropagation();
      const column = visibleColumns()[active.col];
      if (!column) return;
      fillDrag = { row: active.row, col: active.col, value: fillValue(active.row, column) };
      markFillRange(active.row, active.col);
      return;
    }
    hideMenu();
    const rownum = (event.target as HTMLElement).closest<HTMLTableCellElement>("td.serial-rownum");
    if (rownum) {
      const row = rowFromTarget(event.target);
      if (row == null) return;
      event.preventDefault();
      const now = Date.now();
      const doubled = lastRowClick.row === row && now - lastRowClick.at < 400;
      lastRowClick = doubled ? { row: -1, at: 0 } : { row, at: now };
      const circle = (event.target as HTMLElement).closest(".serial-row-circle");
      if (circle && !doubled) toggleRowCheck(row);
      else selectRow(row);
      if (doubled) askDelete();
      return;
    }
    const td = (event.target as HTMLElement).closest<HTMLTableCellElement>("td[data-col]");
    if (!td) return;
    const position = cellPosition(td);
    if (!position) return;
    if (editing && active && active.row === position.row && active.col === position.col) return;
    event.preventDefault();
    hideConfirm();
    if (event.shiftKey && selection) {
      selecting = true;
      focusCell(position.row, position.col, false, true);
      return;
    }
    selecting = true;
    focusCell(position.row, position.col, false);
  });
  body.addEventListener("dblclick", (event) => {
    const rownum = (event.target as HTMLElement).closest<HTMLTableCellElement>("td.serial-rownum");
    if (rownum) {
      const row = rowFromTarget(event.target);
      if (row == null) return;
      event.preventDefault();
      selectRow(row);
      askDelete();
      return;
    }
    const td = (event.target as HTMLTableCellElement).closest<HTMLTableCellElement>("td[data-col]");
    if (!td) return;
    const position = cellPosition(td);
    if (!position) return;
    focusCell(position.row, position.col, true);
  });
  body.addEventListener("contextmenu", (event) => {
    const row = rowFromTarget(event.target);
    if (row == null) return;
    event.preventDefault();
    openMenu(row, event.clientX, event.clientY);
  });
  let lastRowClick = { row: -1, at: 0 };
  let lastTap = { row: -1, at: 0 };
  body.addEventListener("touchend", (event) => {
    const rownum = (event.target as HTMLElement).closest<HTMLTableCellElement>("td.serial-rownum");
    if (!rownum) return;
    const row = rowFromTarget(event.target);
    if (row == null) return;
    const now = Date.now();
    if (lastTap.row === row && now - lastTap.at < 350) {
      event.preventDefault();
      selectRow(row);
      askDelete();
      lastTap = { row: -1, at: 0 };
      return;
    }
    lastTap = { row, at: now };
  });

  const scroll = root.querySelector<HTMLElement>(".serial-scroll");
  if (scroll) scroll.tabIndex = 0;
  scroll?.addEventListener("keydown", (event) => {
    if (!confirmBar.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        hideConfirm();
      }
      return;
    }
    if (editing) return;
    if (!active && selectedRow == null) return;
    if (!active && selectedRow != null) {
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        askDelete();
      } else if (event.key === "Escape") {
        selectedRow = null;
        hideConfirm();
        paint();
      }
      return;
    }
    if (!active) return;
    const lastRow = view.length - 1;
    const lastCol = visibleColumns().length - 1;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusCell(active.row, Math.min(active.col + 1, lastCol), false, event.shiftKey);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusCell(active.row, Math.max(active.col - 1, 0), false, event.shiftKey);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      focusCell(Math.min(active.row + 1, lastRow), active.col, false, event.shiftKey);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusCell(Math.max(active.row - 1, 0), active.col, false, event.shiftKey);
    } else if (event.key === "Enter") {
      event.preventDefault();
      focusCell(active.row, active.col, true);
    } else if (event.key === "Tab") {
      event.preventDefault();
      focusCell(active.row, event.shiftKey ? Math.max(active.col - 1, 0) : Math.min(active.col + 1, lastCol), false);
    } else if (event.key === "Escape") {
      active = null;
      selectedRow = null;
      selection = null;
      copiedRange = null;
      hideConfirm();
      body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
      paint();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      askDelete();
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      focusCell(active.row, active.col, true);
      const editor = body.querySelector<HTMLInputElement>("td.serial-active input");
      if (editor) {
        editor.value = event.key;
        editor.setSelectionRange(editor.value.length, editor.value.length);
      }
    }
  });

  root.querySelector(".serial-views > button")?.addEventListener("click", () => {
    brand = "";
    page = 1;
    void load();
  });
  search.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { page = 1; void load(); }, 220);
  });
  status.addEventListener("change", () => { page = 1; void load(); });
  sort.addEventListener("change", () => { page = 1; void load(); });
  prev.addEventListener("click", () => { page -= 1; void load(); });
  next.addEventListener("click", () => { page += 1; void load(); });

  const askDelete = () => {
    const row = selectedRow ?? active?.row;
    if (row == null) {
      showNotice("Select a row to delete.", true);
      return;
    }
    const item = view[row];
    if (!item) return;
    if (item.kind === "saved") {
      pendingDelete = { kind: "saved", id: item.row.id, serialNumber: savedSerial(item.row) };
      confirmTitle.textContent = "Delete this row?";
      confirmText.textContent = `Serial ${savedSerial(item.row)} will be removed from the database.`;
    } else {
      if (!draftFilled(item.draft)) {
        showNotice("That row is already empty.");
        return;
      }
      pendingDelete = { kind: "draft", index: row };
      confirmTitle.textContent = "Clear this row?";
      confirmText.textContent = "This unsaved row will be cleared from the grid.";
    }
    showConfirm();
  };

  const deleteNow = () => {
    const run = saveChain.then(async () => {
      const target = pendingDelete;
      hideConfirm();
      if (!target) return;
      if (target.kind === "draft") {
        view.splice(target.index, 1);
        ensureEmptyRows();
        selectedRow = null;
        active = null;
        selection = null;
        copiedRange = null;
        paint();
        showNotice("Cleared the unsaved row.");
        return;
      }
      saving = true;
      try {
        const response = await fetch(`/api/admin/stock/${encodeURIComponent(target.id)}/`, {
          method: "DELETE",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ csrf }),
        });
        const payload = await response.json() as { error?: string; serialNumber?: string };
        if (!response.ok) {
          showNotice(payload.error ?? "That row could not be deleted from the database.", true);
          return;
        }
        pendingSerials.delete(target.id);
        selectedRow = null;
        active = null;
        selection = null;
        copiedRange = null;
        paint();
        showNotice(`Deleted serial ${payload.serialNumber ?? target.serialNumber} from the database.`);
        await load();
      } finally {
        saving = false;
      }
    });
    saveChain = run.then(() => undefined, () => undefined);
    return run;
  };

  root.querySelector("#serial-add")?.addEventListener("click", () => {
    hideConfirm();
    hideMenu();
    const firstEmpty = view.findIndex((item) => item.kind === "draft" && !draftFilled(item.draft));
    const row = firstEmpty < 0 ? view.length : firstEmpty;
    if (firstEmpty < 0) view.push({ kind: "draft", draft: emptyDraft() });
    focusCell(row, 0, true);
    rowElement(row)?.scrollIntoView({ block: "nearest" });
  });
  deleteButton.addEventListener("click", () => {
    hideMenu();
    askDelete();
  });
  menu.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-menu]");
    if (!button) return;
    const action = button.dataset.menu;
    const row = selectedRow ?? active?.row;
    hideMenu();
    if (row == null) return;
    if (action === "insert-above") insertDraft(row, "above");
    else if (action === "insert-below") insertDraft(row, "below");
    else if (action === "duplicate") void duplicateRow();
    else if (action === "delete") askDelete();
  });
  confirmYes.addEventListener("click", () => { void deleteNow(); });
  confirmNo.addEventListener("click", () => hideConfirm());
  confirmOk.addEventListener("click", () => {
    hideConfirm();
    restoreGridFocus();
  });
  confirmBar.addEventListener("click", (event) => {
    if (!(event.target as HTMLElement).closest("[data-confirm-cancel]")) return;
    const noticeMode = confirmBar.dataset.mode === "notice";
    hideConfirm();
    if (noticeMode) restoreGridFocus();
  });
  document.addEventListener("mousedown", (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target as Node)) return;
    hideMenu();
  });
  document.addEventListener("mousemove", (event) => {
    if (fillDrag) {
      const position = cellUnderPoint(event.clientX, event.clientY);
      if (position) markFillRange(position.row, position.col);
      return;
    }
    if (!selecting || !selection) return;
    const position = cellUnderPoint(event.clientX, event.clientY);
    if (!position) return;
    selection = { ...selection, r2: position.row, c2: position.col };
    active = { row: position.row, col: position.col };
    selectedRow = position.row;
    applySelection();
  });
  document.addEventListener("mouseup", (event) => {
    selecting = false;
    if (!fillDrag) return;
    const position = cellUnderPoint(event.clientX, event.clientY) ?? { row: fillDrag.row, col: fillDrag.col };
    void finishFill(position.row, position.col);
  });
  document.addEventListener("copy", (event) => {
    if (!gridClipboardActive()) return;
    const text = copySelection();
    if (!text) return;
    event.preventDefault();
    event.clipboardData?.setData("text/plain", text);
  });
  document.addEventListener("paste", (event) => {
    if (!gridClipboardActive()) return;
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!text && text !== "") return;
    event.preventDefault();
    void pasteText(text);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hideMenu();
      if (!confirmBar.hidden) {
        hideConfirm();
        return;
      }
      if (copiedRange) {
        copiedRange = null;
        applySelection();
      }
    }
  });
  root.querySelector(".serial-scroll")?.addEventListener("scroll", () => hideMenu());
  root.querySelectorAll<HTMLInputElement>("input[data-field]").forEach((input) => {
    input.addEventListener("change", () => paint());
  });

  const refresh = window.setInterval(() => {
    if (saving || active || selectedRow != null || pendingDelete) return;
    if (view.some((item) => item.kind === "draft" && draftFilled(item.draft))) return;
    if (document.hidden) return;
    void load();
  }, 3000);

  void load();
  return () => {
    window.clearTimeout(timer);
    window.clearTimeout(noticeTimer);
    window.clearInterval(refresh);
    hideMenu();
  };
}
