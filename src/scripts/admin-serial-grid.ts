import { AMBIGUOUS_LISTING, pickListing } from "../lib/listing-match";
import { duplicateSerialKeys, serialKey } from "../lib/serial-duplicates";
import { copiedNotice, normalizeRange, parseTsv, pasteTargets, rangeSize, toTsv, type GridRange } from "../lib/serial-grid-clipboard";
import { isSerialCharset, looksLikePartNumber, normalizeScan, stripPartIdentifier } from "../lib/serial-scan";

type SerialRow = {
  id: string;
  productId: string | null;
  serialNumber: string;
  status: string;
  costCents: number | null;
  scanner: string | null;
  supplierReference: string | null;
  receivedAt: string | null;
  createdAt: string;
  brand: string | null;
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
  visibility?: string;
};

type Draft = {
  productId: string;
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

type PastedCell = { column: Column; value: string };

type RowRef = { kind: "saved"; id: string } | { kind: "draft"; draft: Draft };

const COLUMNS = ["serial", "status", "model", "upc", "brand", "cost", "date", "scanner", "vendor", "sku"] as const;
type Column = (typeof COLUMNS)[number];
const FIELDS = ["status", "model", "upc", "brand", "cost", "date", "scanner", "vendor", "sku"] as const;
const STATUSES = ["available", "received", "reserved", "sold", "returned", "damaged", "retired"];
const EMPTY_ROWS = 28;
const LISTED_SERIALS = 10;
const LISTING_COLUMNS: readonly Column[] = ["model", "brand", "sku", "upc"];
const COLUMN_LABELS: Record<Column, string> = {
  serial: "Serial Number",
  status: "Status",
  model: "Model#",
  brand: "Brand name",
  cost: "Cost",
  date: "Date/scan",
  scanner: "Scanner",
  vendor: "Vendor",
  sku: "SKU",
  upc: "UPC",
};
const CLEAR_FIELDS: Partial<Record<Column, string>> = {
  cost: "costUsd",
  date: "scannedAt",
  scanner: "scanner",
  vendor: "supplierReference",
};

/** These can also be cleared while a device has no website listing. With one, they belong to the listing. */
const ENTERED_FIELDS: Partial<Record<Column, string>> = { model: "model", brand: "brand", sku: "sku", upc: "upc" };
const MATCH_FIELDS: readonly Column[] = ["model", "brand", "sku", "upc", "cost"];

function text(value: string | null | undefined): string {
  return value == null ? "" : value;
}

/** StockFlow can store an 11-digit UPC. UPC-A is 12 digits and EAN-13 is 13. Keep the value as a string so leading zeros stay. */
function isUpcValue(value: string): boolean {
  return /^\d{11,13}$/.test(value.trim());
}

function clearsMatchedProduct(column: Column): boolean {
  return column === "model" || column === "upc";
}

function money(cents: number | null): string {
  if (cents == null) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function dollars(cents: number | null): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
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
  }).format(date);
}

/** The New York calendar day as YYYY-MM-DD, or "" when the value is not a date. */
function dayOf(value: string | null): string {
  const trimmed = (value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const typed = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (typed) return `${typed[3]}-${typed[1].padStart(2, "0")}-${typed[2].padStart(2, "0")}`;
  const date = new Date(trimmed);
  if (!trimmed || Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function emptyDraft(): Draft {
  return { productId: "", serialNumber: "", status: "available", model: "", partNumber: "", brand: "", costUsd: "", scannedAt: "", scanner: "", vendor: "", sku: "", upc: "" };
}

function draftFilled(draft: Draft): boolean {
  return Boolean(draft.serialNumber || draft.model || draft.partNumber || draft.sku || draft.upc || draft.brand || draft.costUsd || draft.scanner || draft.vendor || draft.scannedAt);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function wordList(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function serialList(serials: string[]): string {
  const extra = serials.length - LISTED_SERIALS;
  return serials.slice(0, LISTED_SERIALS).join(", ") + (extra > 0 ? ` and ${extra} more` : "");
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
  const clearButton = root.querySelector<HTMLButtonElement>("#serial-clear");
  const selectionLabel = root.querySelector<HTMLElement>("#serial-selection");
  const confirmBar = root.querySelector<HTMLElement>("#serial-confirm");
  const confirmTitle = root.querySelector<HTMLElement>("#serial-confirm-title");
  const confirmText = root.querySelector<HTMLElement>("#serial-confirm-text");
  const confirmYes = root.querySelector<HTMLButtonElement>("#serial-confirm-yes");
  const confirmNo = root.querySelector<HTMLButtonElement>("#serial-confirm-no");
  const confirmOk = root.querySelector<HTMLButtonElement>("#serial-confirm-ok");
  const menu = root.querySelector<HTMLElement>("#serial-menu");
  if (!viewList || !search || !status || !sort || !body || !count || !cost || !pageLabel || !prev || !next || !deleteButton || !clearButton || !selectionLabel || !confirmBar || !confirmTitle || !confirmText || !confirmYes || !confirmNo || !confirmOk || !menu) return () => {};

  let brand = "";
  let page = 1;
  let pages = 1;
  let rows: SerialRow[] = [];
  let view: ViewRow[] = Array.from({ length: EMPTY_ROWS }, () => ({ kind: "draft" as const, draft: emptyDraft() }));
  let timer = 0;
  let loadId = 0;
  let saving = false;
  let saveStamp = 0;
  let saveChain = Promise.resolve();
  let active: { row: number; col: number } | null = null;
  let selectedRow: number | null = null;
  let pendingDelete: Array<{ ref: RowRef; serialNumber: string }> | null = null;
  let pendingClear: { targets: Array<{ ref: RowRef; column: Column; serialNumber: string }>; kept: Set<Column> } | null = null;
  let menuRow: RowRef | null = null;
  let loading = 0;
  let editing = false;
  let committing = false;
  let commitDepth = 0;
  let duplicateAlert: { ref: RowRef; serial: string } | null = null;
  let selection: GridRange | null = null;
  let checked: RowRef[] = [];
  let checkAnchor: RowRef | null = null;
  let checkDrag: { from: number; last: number; on: boolean; before: number[] } | null = null;
  let bulk = false;
  let bulkProblem = "";
  let rejected: Array<{ ref: RowRef; serial: string }> = [];
  let copiedRowText = "";
  let pendingPaste: string | null = null;
  let pendingReplace: { ref: RowRef; value: string } | null = null;
  let copiedRange: GridRange | null = null;
  let copiedRows: RowRef[] = [];
  let selecting = false;
  let selectOrigin: { row: number; col: number; x: number; y: number } | null = null;
  let noticeTimer = 0;
  let confirmShownAt = 0;
  let openEditor: { ref: RowRef; column: Column; seed: string; value: () => string } | null = null;
  let catalog: Map<string, ListingMatch[]> | null = null;
  let catalogAt = 0;
  let summaryTimer = 0;
  // What a row will show once its save finishes, so matched details appear without waiting for the server.
  let previews: Array<{ ref: RowRef; cells: Partial<Record<Column, string>> }> = [];
  const scannerName = root.dataset.scanner ?? "";
  const busyDrafts = new Map<Draft, number>();
  const savedDrafts = new WeakMap<Draft, string>();
  const pendingSerials = new Map<string, string>();
  const remoteTaken = new Map<string, string>();
  const listingCache = new Map<string, { at: number; result: { error?: string; match?: ListingMatch | null } }>();
  const remoteCache = new Map<string, { at: number; exists: boolean; id: string | null }>();
  const inflightSerials = new Map<string, RowRef>();
  let audioContext: AudioContext | null = null;

  const refOf = (item: ViewRow): RowRef => (
    item.kind === "saved" ? { kind: "saved", id: item.row.id } : { kind: "draft", draft: item.draft }
  );

  const refAt = (row: number): RowRef | null => (view[row] ? refOf(view[row]) : null);

  const isRef = (ref: RowRef | null | undefined, item: ViewRow | undefined) => {
    if (!ref || !item) return false;
    if (item.kind === "draft") return ref.kind === "draft" && ref.draft === item.draft;
    return item.row.id === (ref.kind === "saved" ? ref.id : savedDrafts.get(ref.draft));
  };

  const rowOf = (ref: RowRef | null | undefined) => view.findIndex((item) => isRef(ref, item));

  const duplicateMarker = (item: ViewRow) => {
    if (duplicateAlert && isRef(duplicateAlert.ref, item)) return duplicateAlert;
    return rejected.find((entry) => isRef(entry.ref, item)) ?? null;
  };

  const isRejected = (item: ViewRow) => Boolean(duplicateMarker(item));

  const audioContextClass = () => (
    window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );

  let audioUnlocked = false;

  const unlockAudio = () => {
    const AudioContextClass = audioContextClass();
    if (!AudioContextClass) return;
    try {
      if (!audioContext || audioContext.state === "closed") {
        audioContext = new AudioContextClass();
        audioUnlocked = false;
      }
      const context = audioContext;
      if (context.state !== "running") void context.resume().catch(() => undefined);
      if (audioUnlocked) return;
      // Safari needs a sound started inside the user gesture before later beeps can play.
      const source = context.createBufferSource();
      source.buffer = context.createBuffer(1, 1, context.sampleRate || 22050);
      source.connect(context.destination);
      source.onended = () => {
        if (context.state === "running") audioUnlocked = true;
        source.disconnect();
      };
      source.start(0);
    } catch {
      // Audio is optional; scanning must keep working without it.
    }
  };

  const playDuplicateSound = () => {
    unlockAudio();
    const context = audioContext;
    if (!context || context.state === "closed") return;
    const start = () => {
      const now = context.currentTime;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      gain.connect(context.destination);
      const oscillator = context.createOscillator();
      oscillator.type = "square";
      oscillator.frequency.setValueAtTime(740, now);
      oscillator.connect(gain);
      oscillator.start(now);
      oscillator.stop(now + 0.18);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    };
    try {
      // The context clock stands still while suspended, so a beep queued now plays as soon as it resumes.
      start();
    } catch {
      // Audio is optional; scanning must keep working without it.
    }
  };

  /** Serials the database refused as duplicates. Their marker stays until a fresh lookup says they are free. */
  const refusedByServer = new Set<string>();

  const confirmServerDuplicate = (serial: string, excludeId?: string) => {
    const key = serialKey(serial);
    refusedByServer.add(key);
    remoteCache.delete(key);
    void lookupRemoteSerial(serial, excludeId).then((exists) => {
      if (exists || remoteCache.has(key)) refusedByServer.delete(key);
    }, () => undefined);
  };

  const markerStands = (marker: { ref: RowRef; serial: string }) => (
    rowOf(marker.ref) >= 0 && (refusedByServer.has(serialKey(marker.serial)) || serialTaken(marker.serial, marker.ref))
  );

  const pruneDuplicateMarkers = () => {
    if (duplicateAlert && !markerStands(duplicateAlert)) {
      duplicateAlert = null;
      if (confirmBar.dataset.kind === "duplicate") hideConfirm();
    }
    rejected = rejected.filter(markerStands);
  };

  const hideConfirm = () => {
    if (bulk) return;
    pendingDelete = null;
    pendingClear = null;
    pendingPaste = null;
    pendingReplace = null;
    window.clearTimeout(noticeTimer);
    confirmBar.hidden = true;
    confirmBar.dataset.mode = "";
    confirmBar.dataset.tone = "";
    confirmBar.dataset.kind = "";
    confirmTitle.textContent = "Delete this row?";
    confirmText.textContent = "";
    confirmYes.hidden = false;
    confirmYes.textContent = "Delete";
    confirmNo.hidden = false;
    confirmOk.hidden = true;
    const panel = confirmBar.querySelector<HTMLElement>(".serial-confirm-panel");
    panel?.setAttribute("role", "dialog");
    panel?.setAttribute("aria-modal", "true");
  };

  const restoreGridFocus = () => {
    editing = false;
    paint();
    const alertRow = duplicateAlert ? rowOf(duplicateAlert.ref) : -1;
    if (alertRow >= 0) {
      focusCell(alertRow, 0, true);
      revealCell(alertRow);
      return;
    }
    root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
  };

  const showNotice = (message: string, bad = false, kind: "" | "duplicate" = "") => {
    if (bulk) {
      if (bad) bulkProblem = message;
      return;
    }
    const outranked = confirmBar.dataset.mode === "confirm" || (confirmBar.dataset.kind === "duplicate" && duplicateAlert);
    if (!bad && !confirmBar.hidden && outranked) return;
    pendingDelete = null;
    pendingClear = null;
    pendingPaste = null;
    pendingReplace = null;
    window.clearTimeout(noticeTimer);
    confirmBar.dataset.mode = "notice";
    confirmBar.dataset.tone = bad ? "bad" : "ok";
    confirmBar.dataset.kind = kind;
    confirmTitle.textContent = bad ? "Please check this" : "Done";
    confirmText.textContent = message;
    confirmYes.hidden = true;
    confirmNo.hidden = true;
    confirmOk.hidden = kind === "duplicate";
    confirmBar.hidden = false;
    const panel = confirmBar.querySelector<HTMLElement>(".serial-confirm-panel");
    if (kind === "duplicate") {
      // A duplicate must not cover the grid or wait for OK. The next scan stays in the serial cell.
      panel?.setAttribute("role", "status");
      panel?.removeAttribute("aria-modal");
      noticeTimer = window.setTimeout(() => {
        if (confirmBar.dataset.kind === "duplicate") hideConfirm();
      }, 4000);
    } else if (bad) {
      panel?.setAttribute("role", "dialog");
      panel?.setAttribute("aria-modal", "true");
      // Taking focus from an open cell would swallow the rest of a barcode scan.
      if (!editing) confirmOk.focus();
    } else {
      panel?.setAttribute("role", "dialog");
      panel?.setAttribute("aria-modal", "true");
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
    confirmBar.dataset.kind = "";
    confirmYes.hidden = false;
    confirmNo.hidden = false;
    confirmOk.hidden = true;
    confirmBar.hidden = false;
    const panel = confirmBar.querySelector<HTMLElement>(".serial-confirm-panel");
    panel?.setAttribute("role", "dialog");
    panel?.setAttribute("aria-modal", "true");
    confirmShownAt = Date.now();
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

  const checkedIndexes = () => checked.map(rowOf).filter((row) => row >= 0).sort((a, b) => a - b);

  const clearSelection = () => {
    selectedRow = null;
    selection = null;
    checked = [];
    checkDrag = null;
    copiedRange = null;
    copiedRows = [];
    active = null;
    editing = false;
    selecting = false;
    selectOrigin = null;
    fillDrag = null;
    body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
  };

  const setChecked = (indexes: number[]) => {
    leaveEditor();
    const wasEditing = editing;
    const next = [...new Set(indexes)].filter((row) => view[row]).sort((a, b) => a - b);
    hideConfirm();
    hideMenu();
    editing = false;
    active = null;
    selection = null;
    checked = next.map((row) => refOf(view[row]));
    selectedRow = next[0] ?? null;
    body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
    if (wasEditing) paint();
    else applySelection();
    root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
  };

  const span = (from: number, to: number) => (
    Array.from({ length: Math.abs(to - from) + 1 }, (_, index) => Math.min(from, to) + index)
  );

  const selectRow = (row: number) => {
    setChecked([row]);
    checkAnchor = refAt(row);
  };

  const openMenu = (row: number, col: number | null, x: number, y: number) => {
    if (col == null || checkedIndexes().includes(row)) {
      if (!checkedIndexes().includes(row)) selectRow(row);
    } else {
      hideConfirm();
      if (!inRange(selection, row, col)) focusCell(row, col, false);
    }
    menuRow = refAt(row);
    const cellCount = selectedCells().length;
    const rowCount = selectedRowIndexes().length;
    const labels: Record<string, string> = {
      duplicate: rowCount > 1 ? `Duplicate row ${row + 1} only` : "Duplicate row",
      clear: cellCount > 1 ? `Clear ${cellCount} cells` : "Clear cell",
      delete: rowCount > 1 ? `Delete ${rowCount} rows` : "Delete row",
    };
    for (const [action, label] of Object.entries(labels)) {
      const button = menu.querySelector(`button[data-menu="${action}"]`);
      if (button) button.textContent = label;
    }
    menu.hidden = false;
    const width = menu.offsetWidth || 196;
    const height = menu.offsetHeight || 180;
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
    menu.querySelector<HTMLButtonElement>("button")?.focus();
  };

  const selectedCells = () => {
    const columns = visibleColumns();
    const lastRow = view.length - 1;
    const lastCol = columns.length - 1;
    if (checked.length) {
      return checkedIndexes().flatMap((row) => columns.map((_, col) => ({ row, col })));
    }
    if (selection) {
      const range = {
        r1: Math.max(0, Math.min(selection.r1, selection.r2)),
        r2: Math.min(lastRow, Math.max(selection.r1, selection.r2)),
        c1: Math.max(0, Math.min(selection.c1, selection.c2)),
        c2: Math.min(lastCol, Math.max(selection.c1, selection.c2)),
      };
      const cells: Array<{ row: number; col: number }> = [];
      if (range.r1 > range.r2 || range.c1 > range.c2) return cells;
      for (let row = range.r1; row <= range.r2; row += 1) {
        for (let col = range.c1; col <= range.c2; col += 1) cells.push({ row, col });
      }
      return cells;
    }
    if (active && active.row >= 0 && active.row <= lastRow && active.col >= 0 && active.col <= lastCol) {
      return [{ row: active.row, col: active.col }];
    }
    return [] as Array<{ row: number; col: number }>;
  };

  const selectedRowIndexes = () => [...new Set(selectedCells().map((cell) => cell.row))].sort((a, b) => a - b);

  const syncDeleteButton = () => {
    const cells = selectedCells();
    const rows = selectedRowIndexes();
    deleteButton.disabled = rows.length === 0;
    clearButton.disabled = cells.length === 0;
    deleteButton.textContent = rows.length > 1 ? "Delete rows" : "Delete row";
    clearButton.textContent = cells.length > 1 ? "Clear cells" : "Clear cell";
    if (!cells.length) {
      selectionLabel.hidden = true;
      selectionLabel.textContent = "";
      return;
    }
    selectionLabel.hidden = false;
    if (checked.length) selectionLabel.textContent = rows.length === 1 ? "1 row selected" : `${rows.length} rows selected`;
    else selectionLabel.textContent = cells.length === 1 ? "1 cell selected" : `${cells.length} cells selected`;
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
    if (column === "brand") return text(row.brand);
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

  const draftReady = (draft: Draft) => Boolean(draft.serialNumber);

  const draftFromSaved = (row: SerialRow): Draft => ({
    productId: row.productId ?? "",
    serialNumber: savedSerial(row),
    status: row.status || "available",
    model: text(row.model),
    partNumber: text(row.partNumber),
    brand: text(row.brand),
    costUsd: row.costCents == null ? "" : (row.costCents / 100).toFixed(2),
    scannedAt: row.receivedAt ?? row.createdAt,
    scanner: text(row.scanner),
    vendor: text(row.supplierReference),
    sku: text(row.sku),
    upc: text(row.upc),
  });

  const visibleSerials = () => view.map((item) => item.kind === "saved" ? savedSerial(item.row) : item.draft.serialNumber);

  const localDuplicates = () => duplicateSerialKeys(visibleSerials());

  const serialTaken = (value: string, self?: RowRef | null) => {
    const key = serialKey(value);
    if (!key) return false;
    const claimed = inflightSerials.get(key);
    if (claimed && !(self && (
      (self.kind === "saved" && claimed.kind === "saved" && self.id === claimed.id)
      || (self.kind === "draft" && claimed.kind === "draft" && self.draft === claimed.draft)
    ))) return true;
    for (const item of view) {
      if (self && isRef(self, item)) continue;
      const serial = item.kind === "saved" ? savedSerial(item.row) : item.draft.serialNumber;
      if (serialKey(serial) === key) return true;
    }
    for (const preview of previews) {
      if (self && ((self.kind === "saved" && preview.ref.kind === "saved" && self.id === preview.ref.id)
        || (self.kind === "draft" && preview.ref.kind === "draft" && self.draft === preview.ref.draft))) continue;
      if (preview.cells.serial && serialKey(preview.cells.serial) === key) return true;
    }
    const remoteId = remoteTaken.get(key);
    const selfId = self?.kind === "saved" ? self.id : self?.kind === "draft" ? savedDrafts.get(self.draft) : undefined;
    return Boolean(remoteId && remoteId !== selfId);
  };

  const isDuplicateSerial = (value: string, selfId?: string) => {
    const key = serialKey(value);
    if (!key) return false;
    if (localDuplicates().has(key)) return true;
    const remoteId = remoteTaken.get(key);
    return Boolean(remoteId && remoteId !== selfId);
  };

  const scanCount = (value: string) => value.trim().length;

  const noListing = (column: Column, value: string) => (
    `${COLUMN_LABELS[column]} ${value} does not match this device's product listing, so it was not saved. To change the product, enter its model number.`
  );

  const clearField = (row: SerialRow, column: Column) => (
    clearsMatchedProduct(column) ? column : CLEAR_FIELDS[column] ?? (row.productId ? undefined : ENTERED_FIELDS[column])
  );

  const rowHasPulledMatch = (row: SerialRow) => Boolean(row.productId || (row.brand && row.sku));

  /** Tells the person why the other columns stayed empty, so a mistyped model is noticed. */
  const unlistedNote = (row: SerialRow, column: Column) => {
    if (row.productId || row.brand || !["model", "sku", "upc", "serial"].includes(column)) return "";
    const known = row.model ? `Model# ${row.model}` : row.sku ? `SKU ${row.sku}` : row.upc ? `UPC ${row.upc}` : "";
    return known ? ` ${known} is not in the StockFlow catalog, so the other details were not filled in.` : "";
  };

  const listingScanError = (scanned: string, match: ListingMatch) => {
    const key = scanned.toLowerCase();
    const part = stripPartIdentifier(scanned).toLowerCase();
    if ((match.upc ?? "") === scanned) return "That scan is a UPC. Scan it in the UPC column.";
    if ((match.partNumber ?? "").toLowerCase() === key || (match.model ?? "").toLowerCase() === key) {
      return "That scan is a part number or model. Enter it in the Model# column.";
    }
    if ((match.partNumber ?? "").toLowerCase() === part || (match.model ?? "").toLowerCase() === part) {
      return "That scan is a part number or model. Enter it in the Model# column.";
    }
    if ((match.sku ?? "").toLowerCase() === key) return "That scan is a SKU. Scan it in the SKU column.";
    return null;
  };

  const columnScanError = async (column: Column, value: string) => {
    const scanned = normalizeScan(value);
    if (!scanned) return null;
    if (column === "upc") {
      if (!isUpcValue(scanned)) return `UPC is 11, 12, or 13 digits. This entry has ${scanCount(scanned)}. A serial number goes in the Serial Number column.`;
      return null;
    }
    if (column === "model" || column === "sku") return null;
    if (column !== "serial") return null;
    if (isUpcValue(scanned)) {
      return "upc-scan";
    }
    const partQuery = stripPartIdentifier(scanned);
    const found = await lookupListing(partQuery, isSerialCharset(scanned) && partQuery === scanned);
    if (!("error" in found) && found.match) {
      const listed = listingScanError(scanned, found.match);
      if (listed) return listed;
    }
    if (looksLikePartNumber(scanned)) {
      return "That scan is a part number or model. Enter it in the Model# column.";
    }
    if (!isSerialCharset(scanned)) {
      return "That scan is not a serial number. A serial uses letters, numbers, or hyphens.";
    }
    return null;
  };

  const loadCatalog = async () => {
    catalogAt = Date.now();
    try {
      const response = await fetch("/api/admin/stock/?listings=1", { headers: { accept: "application/json" } });
      if (!response.ok) return;
      const { listings } = await response.json() as { listings: ListingMatch[] };
      const next = new Map<string, ListingMatch[]>();
      for (const listing of listings) {
        const keys = new Set([listing.model, listing.sku, listing.upc, listing.partNumber].map((value) => text(value).trim().toLowerCase()));
        for (const key of keys) if (key) next.set(key, [...(next.get(key) ?? []), listing]);
      }
      catalog = next;
    } catch {
      // Lookups go to the server while the list is missing.
    }
  };

  const catalogMatch = (query: string): { error?: string; match?: ListingMatch | null } | null => {
    const found = catalog?.get(query.trim().toLowerCase());
    if (!found) return null;
    const match = pickListing(found);
    return match ? { match } : { error: AMBIGUOUS_LISTING };
  };

  const lookupListing = async (query: string, catalogOnly = false): Promise<{ error?: string; match?: ListingMatch | null }> => {
    if (Date.now() - catalogAt > 300000) void loadCatalog();
    const known = catalogMatch(query);
    if (known) return known;
    // A serial is expected to match no listing, so it is not worth a request. A model may belong to a listing added since.
    if (catalogOnly) return { match: null };
    const key = query.trim().toLowerCase();
    const cached = listingCache.get(key);
    if (cached && Date.now() - cached.at < (bulk ? 600000 : 30000)) return cached.result;
    const response = await fetch(`/api/admin/stock/?lookup=${encodeURIComponent(query.trim())}`, {
      headers: { accept: "application/json" },
    });
    const payload = await response.json() as { error?: string; match?: ListingMatch | null };
    const result = !response.ok
      ? { error: payload.error ?? "That listing could not be looked up." }
      : { match: payload.match ?? null };
    // A miss is not cached. A product added in StockFlow after that miss must match on the next try.
    if (result.match || result.error) listingCache.set(key, { at: Date.now(), result });
    else listingCache.delete(key);
    return result;
  };

  const listingCost = (id: string | null) => (
    [...(catalog?.values() ?? [])].flat().find((listing) => listing.id === id)?.costCents ?? null
  );

  /** A blank cost takes the listing's cost. So does one that only came from the listing the row had before. */
  const matchedCost = (cents: number | null, previousId: string | null, match: ListingMatch) => {
    if (cents == null) return match.costCents;
    if (!previousId || previousId === match.id || match.costCents == null) return cents;
    return listingCost(previousId) === cents ? match.costCents : cents;
  };

  const applyListing = (draft: Draft, match: ListingMatch) => {
    draft.productId = match.id;
    draft.model = text(match.model);
    draft.partNumber = text(match.partNumber);
    draft.brand = match.brand;
    draft.sku = text(match.sku);
    draft.upc = text(match.upc);
    if (match.costCents != null) draft.costUsd = (match.costCents / 100).toFixed(2);
  };

  /** An unsaved row given a model that has no listing must not keep the details of the listing it had before. */
  const dropListing = (draft: Draft) => {
    if (dollars(listingCost(draft.productId)) === draft.costUsd) draft.costUsd = "";
    Object.assign(draft, { productId: "", partNumber: "", brand: "", sku: "", upc: "" });
  };

  const lookupRemoteSerial = async (serial: string, excludeId?: string) => {
    const key = serialKey(serial);
    if (!key) return false;
    const cached = remoteCache.get(key);
    let exists = false;
    let id: string | null = null;
    if (cached && Date.now() - cached.at < (bulk ? 600000 : 15000)) {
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
    refusedByServer.delete(key);
  };

  const refreshRemoteDuplicates = async () => {
    const serials = new Set(view.map((item) => (item.kind === "draft" ? item.draft.serialNumber.trim() : "")).filter(Boolean));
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
      // Blank rows under the last saved row stay in place so a clicked cell remains on that row.
      const padding = !draftFilled(item.draft) && !before;
      return [{
        draft: item.draft,
        padding,
        beforeId: before && before.kind === "saved" ? before.row.id : null,
        afterId: after && after.kind === "saved" ? after.row.id : null,
      }];
    });
    const next: ViewRow[] = saved.map((row) => ({ kind: "saved", row }));
    for (const anchor of [...anchors.filter((item) => !item.padding)].reverse()) {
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
    for (const anchor of anchors.filter((item) => item.padding)) {
      next.push({ kind: "draft", draft: anchor.draft });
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
        changeView();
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
    input.value = column === "date" ? dayOf(value) : value.replace(/^\$/, "").replace(/,/g, "");
    input.autocomplete = "off";
    if (column === "date") input.type = "date";
    if (column === "cost") input.inputMode = "decimal";
    if (column === "upc" || column === "serial") input.inputMode = "text";
    return input;
  };

  const statusCell = (td: HTMLTableCellElement, _serial: string, statusText: string, _selfId?: string) => {
    const span = document.createElement("span");
    span.textContent = statusText;
    td.append(span);
  };

  const cellText = (item: ViewRow, column: Column) => (
    previews.findLast((entry) => entry.cells[column] != null && isRef(entry.ref, item))?.cells[column]
      ?? (item.kind === "saved" ? savedValue(item.row, column) : draftValue(item.draft, column))
  );

  const showPreview = (ref: RowRef, column: Column, value: string) => {
    const item = view[rowOf(ref)];
    const wanted = value.trim();
    if (!item || !wanted || bulk) return null;
    const cells: Partial<Record<Column, string>> = {};
    const matched = column === "model" || column === "sku" || column === "upc" || (column === "serial" && isUpcValue(wanted));
    const match = matched ? catalogMatch(wanted)?.match : null;
    if (match) {
      Object.assign(cells, { model: text(match.model), brand: match.brand, sku: text(match.sku), upc: text(match.upc) });
      if (item.kind === "saved") cells.cost = money(matchedCost(item.row.costCents, item.row.productId, match));
      else if (match.costCents != null) cells.cost = dollars(match.costCents);
    } else if (column === "cost") {
      cells.cost = item.kind === "saved" && /^\$?[\d,]+(\.\d{1,2})?$/.test(wanted) ? money(Math.round(Number(wanted.replace(/[$,]/g, "")) * 100)) : wanted;
    } else cells[column] = column === "date" ? scanDate(dayOf(wanted)) || wanted : wanted;
    if (column === "serial" && item.kind === "draft" && !match) {
      cells.status = item.draft.status;
      cells.date = scanDate(item.draft.scannedAt || new Date().toISOString());
      cells.scanner = item.draft.scanner || scannerName;
    }
    const entry = { ref, cells };
    previews.push(entry);
    paint();
    return entry;
  };

  const dropPreviews = (dropped: Array<(typeof previews)[number] | null>) => {
    const left = previews.filter((entry) => !dropped.includes(entry));
    if (left.length === previews.length) return;
    previews = left;
    paint();
  };

  const showClearPreview = (ref: RowRef, columns: Column[]) => {
    const item = view[rowOf(ref)];
    if (!item || bulk || !columns.length) return null;
    const cells: Partial<Record<Column, string>> = {};
    for (const column of columns) {
      cells[column] = "";
      const pulled = item.kind === "saved" ? rowHasPulledMatch(item.row) : Boolean(item.draft.productId || (item.draft.brand && item.draft.sku));
      if (column === "model" || (column === "upc" && pulled)) {
        cells.model = "";
        cells.brand = "";
        cells.sku = "";
        cells.upc = "";
        cells.cost = "";
      }
    }
    const entry = { ref, cells };
    previews.push(entry);
    paint();
    return entry;
  };

  const fillCell = (td: HTMLTableCellElement, item: ViewRow, column: Column, rowIndex: number) => {
    td.className = "";
    td.dataset.col = column;
    if (column !== "serial") td.dataset.field = column;
    else delete td.dataset.field;
    td.replaceChildren();
    if (item.kind === "saved") {
      if (column === "status") statusCell(td, savedSerial(item.row), cellText(item, column), item.row.id);
      else {
        const span = document.createElement("span");
        span.textContent = cellText(item, column);
        td.append(span);
      }
    } else if (column === "status") {
      statusCell(td, item.draft.serialNumber, cellText(item, column));
    } else {
      const span = document.createElement("span");
      span.textContent = cellText(item, column);
      td.append(span);
    }
    const refused = column === "serial" ? [duplicateAlert, ...rejected].find((entry) => isRef(entry?.ref, item)) : null;
    if (refused) {
      td.classList.add("serial-scan-duplicate");
      let span = td.querySelector("span");
      if (!span) {
        span = document.createElement("span");
        td.replaceChildren(span);
      }
      span.classList.add("serial-rejected");
      span.textContent = refused.serial;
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
    const checkedRows = new Set(checkedIndexes());
    const copied = new Set(copiedRows.map(rowOf));
    body.querySelectorAll<HTMLTableRowElement>("tr").forEach((tr) => {
      const row = Number(tr.dataset.index);
      const isChecked = checkedRows.has(row);
      tr.classList.toggle("serial-row-selected", isChecked);
      tr.classList.toggle("serial-row-checked", isChecked);
      const circle = tr.querySelector<HTMLButtonElement>(".serial-row-circle");
      if (circle) {
        circle.setAttribute("aria-pressed", isChecked ? "true" : "false");
        circle.setAttribute("aria-label", isChecked ? `Unselect row ${row + 1}` : `Select row ${row + 1}`);
      }
      columns.forEach((column, col) => {
        const td = tr.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`);
        if (!td) return;
        td.classList.toggle("serial-range", isChecked || inRange(selection, row, col));
        td.classList.toggle("serial-copied", copied.has(row) || inRange(copiedRange, row, col));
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

  /** Saves the open cell when the pointer moves on without Enter or Tab. */
  const leaveEditor = () => {
    const left = editing ? openEditor : null;
    openEditor = null;
    if (!left) return;
    editing = false;
    const value = left.value();
    if (value !== left.seed || (left.ref.kind === "draft" && value.trim()) || unmatchedListingCell(left.ref, left.column, value)) {
      void saveCell(left.ref, left.column, value);
    }
    paint();
  };

  const unmatchedListingCell = (ref: RowRef | null, column: Column, value: string) => {
    if (!ref || (column !== "model" && column !== "sku" && column !== "upc") || !value.trim()) return false;
    const item = view[rowOf(ref)];
    return item?.kind === "saved" && !item.row.productId && !item.row.brand;
  };

  const focusCell = (row: number, col: number, edit: boolean, extend = false) => {
    leaveEditor();
    if (confirmBar.dataset.mode === "notice" && confirmBar.dataset.tone === "ok") hideConfirm();
    if (confirmBar.dataset.mode === "confirm") edit = false;
    const columns = visibleColumns();
    const column = columns[col];
    const tr = rowElement(row);
    const td = column ? tr?.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`) : null;
    const item = view[row];
    if (!td || !column || !item) return;
    const ref = refOf(item);
    checked = [];
    if (!extend || !selection) selection = { r1: row, c1: col, r2: row, c2: col };
    else selection = { ...selection, r2: row, c2: col };
    active = { row, col };
    selectedRow = row;
    editing = false;
    applySelection();
    if (!edit) {
      if (confirmBar.dataset.mode !== "confirm") root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
      return;
    }
    editing = true;
    const current = item.kind === "draft" && column === "serial" && isRef(duplicateAlert?.ref, item)
      ? ""
      : item.kind === "draft" && column === "status" && !draftFilled(item.draft)
        ? item.draft.status
        : cellText(item, column);
    const editorSeed = column === "date"
      ? (item.kind === "saved" ? dayOf(item.row.receivedAt ?? item.row.createdAt) : item.draft.scannedAt)
      : current;
    const editor = cellEditor(column, editorSeed);
    td.replaceChildren(editor);
    editor.focus();
    if (editor instanceof HTMLInputElement) editor.select();
    // A half-typed date reads as blank, which must not clear the stored date.
    const seed = editor.value;
    const editorValue = () => (editor.validity.badInput ? seed : editor.value);
    openEditor = { ref, column, seed, value: editorValue };
    const commit = (move: "down" | "right" | "left" | "none") => {
      const value = editorValue();
      openEditor = null;
      committing = true;
      editing = false;
      commitDepth += 1;
      const asks = Boolean(replacesSerial(ref, column, value));
      const scanned = column === "serial" ? normalizeScan(value) : value.trim();
      const serialScan = column === "serial" && Boolean(scanned) && !asks;
      if (serialScan && serialTaken(scanned, ref)) {
        const item = view[rowOf(ref)];
        if (item) flagDuplicate(scanned, item);
        focusCell(row, col, true);
        revealCell(row);
        commitDepth = Math.max(0, commitDepth - 1);
        committing = commitDepth > 0;
        return;
      }
      if (serialScan) inflightSerials.set(serialKey(scanned), ref);
      // An untouched cell may have been filled by a match since it opened, so its old value must not be sent.
      // An unmatched model, SKU, or UPC is looked up again, because the product may have been added since.
      const retryUnmatched = unmatchedListingCell(ref, column, value);
      const untouched = value === seed && !(ref.kind === "draft" && value.trim()) && !retryUnmatched;
      if (untouched) paint();
      const saved = untouched ? Promise.resolve<SaveResult>("noop") : saveCell(ref, column, value);
      const lastRow = view.length - 1;
      const lastCol = visibleColumns().length - 1;
      if (move === "none" || asks) {
        focusCell(row, col, false);
      } else if (move === "down") {
        const nextRow = Math.min(row + 1, lastRow);
        focusCell(nextRow, col, true);
        revealCell(nextRow);
      } else if (move === "right") {
        focusCell(row, Math.min(col + 1, lastCol), true);
      } else {
        focusCell(row, Math.max(col - 1, 0), true);
      }
      void saved.then((result) => {
        if (serialScan && inflightSerials.get(serialKey(scanned)) === ref) inflightSerials.delete(serialKey(scanned));
        if (result !== "duplicate" && result !== "error") return;
        const at = rowOf(ref);
        if (at < 0) return;
        const nextEditor = body.querySelector<HTMLInputElement>("td.serial-active input");
        const nextBusy = Boolean(editing && nextEditor && nextEditor.value.trim());
        if (!nextBusy) {
          focusCell(at, col, true);
          revealCell(at);
        }
      }).finally(() => {
        commitDepth = Math.max(0, commitDepth - 1);
        committing = commitDepth > 0;
      });
    };
    editor.addEventListener("keydown", (event) => {
      const shown = view[rowOf(ref)];
      if ((event.key === "Backspace" || event.key === "Delete") && !event.repeat && column === "serial"
        && !seed && !editor.value && shown?.kind === "draft" && isRejected(shown)) {
        event.preventDefault();
        event.stopPropagation();
        openEditor = null;
        editing = false;
        paint();
        askDelete();
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        commit("down");
      } else if (event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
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
        leaveEditor();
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

  const refreshSummary = () => {
    if (bulk) return;
    window.clearTimeout(summaryTimer);
    summaryTimer = window.setTimeout(() => { void loadSummary().catch(() => undefined); }, 700);
  };

  const loadSummary = async () => {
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

  /** The serial an entry would overwrite. Entries that are refused or read as a UPC never overwrite one. */
  const replacesSerial = (ref: RowRef, column: Column, value: string): string | null => {
    const item = view[rowOf(ref)];
    const wanted = normalizeScan(value);
    if (column !== "serial" || item?.kind !== "saved") return null;
    if (!isSerialCharset(wanted) || isUpcValue(wanted)) return null;
    const old = savedSerial(item.row);
    if (!old || serialKey(old) === serialKey(wanted)) return null;
    const recorded = view.some((other) => other.kind === "saved" && serialKey(savedSerial(other.row)) === serialKey(wanted));
    return recorded ? null : old;
  };

  const askReplace = (ref: RowRef, old: string, value: string) => {
    hideConfirm();
    paint();
    pendingReplace = { ref, value };
    confirmTitle.textContent = "Replace this saved serial?";
    confirmText.textContent = `${old} will be changed to ${value}.\nTo add a new device instead, press Cancel, then New row, and scan it again.`;
    confirmYes.textContent = "Replace";
    showConfirm();
    // A scanner ends each scan with Enter, which would press a focused button.
    confirmBar.querySelector<HTMLElement>(".serial-confirm-panel")?.focus();
  };

  const saveCell = (ref: RowRef | null, column: Column, value: string, confirmed = false): Promise<SaveResult> => {
    if (!ref) return Promise.resolve("noop");
    const old = bulk || confirmed ? null : replacesSerial(ref, column, value);
    if (old) {
      askReplace(ref, old, normalizeScan(value));
      return Promise.resolve("noop");
    }
    const preview = showPreview(ref, column, value);
    saveStamp += 1;
    if (ref.kind === "draft") busyDrafts.set(ref.draft, (busyDrafts.get(ref.draft) ?? 0) + 1);
    const run = saveChain.then(async (): Promise<SaveResult> => {
      saving = true;
      try {
        const row = rowOf(ref);
        if (row < 0) {
          showNotice(`That row is no longer on this page, so ${value.trim() ? `"${value.trim()}"` : "the change"} was not saved.`, true);
          return "error";
        }
        return await saveCellNow(row, column, value);
      } catch {
        showNotice("The server could not be reached, so that entry may not be saved.", true);
        paint();
        return "error";
      } finally {
        saving = false;
        dropPreviews([preview]);
        if (ref.kind === "draft") {
          const left = (busyDrafts.get(ref.draft) ?? 1) - 1;
          if (left > 0) busyDrafts.set(ref.draft, left);
          else busyDrafts.delete(ref.draft);
        }
      }
    });
    saveChain = run.then(() => undefined, () => undefined);
    return run;
  };

  const placeRecord = (item: ViewRow, record: SerialRow) => {
    const at = rowOf(refOf(item));
    if (item.kind === "draft") savedDrafts.set(item.draft, record.id);
    if (record.costCents) {
      const listing = catalogMatch(text(record.sku) || text(record.model))?.match;
      if (listing && listing.id === record.productId) listing.costCents = record.costCents;
    }
    if (at >= 0) view[at] = { kind: "saved", row: asSerialRow(record) };
  };

  const resetBlankDraft = (draft: Draft) => {
    if (draftFilled({ ...draft, scannedAt: "" })) return;
    draft.scannedAt = "";
    draft.status = "available";
  };

  const hasStoredValue = (row: SerialRow, column: Column) => {
    if (column === "cost") return row.costCents != null;
    if (column === "date") return row.receivedAt != null;
    return Boolean(savedValue(row, column));
  };

  const clearSavedCells = async (id: string, columns: Column[]): Promise<{ error: string } | { record: SerialRow }> => {
    try {
      const current = view.find((item) => item.kind === "saved" && item.row.id === id);
      const matchedUpc = columns.includes("upc") && current?.kind === "saved" && rowHasPulledMatch(current.row);
      // Clearing Model # or a matched UPC also drops the matched product details so they do not return on reload.
      const cleared = columns.includes("model") || matchedUpc ? [...new Set([...columns, ...MATCH_FIELDS])] : columns;
      const body = Object.fromEntries(cleared.map((column) => [CLEAR_FIELDS[column] ?? ENTERED_FIELDS[column] ?? column, ""]));
      const response = await fetch(`/api/admin/stock/${encodeURIComponent(id)}/`, {
        method: "PATCH",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ csrf, ...body }),
      });
      const payload = await response.json() as { error?: string; record?: SerialRow };
      if (!response.ok || !payload.record) return { error: payload.error ?? "The database did not accept the change." };
      const record = payload.record;
      const at = rowOf({ kind: "saved", id });
      if (at >= 0) view[at] = { kind: "saved", row: asSerialRow(record) };
      if (cleared.some((column) => hasStoredValue(record, column)) || ((columns.includes("model") || matchedUpc) && record.productId)) {
        return { error: "The database kept the old value." };
      }
      return { record };
    } catch {
      return { error: "The server could not be reached." };
    }
  };

  const flagDuplicate = (serial: string, item: ViewRow): SaveResult => {
    if (item.kind === "draft") {
      item.draft.serialNumber = "";
      resetBlankDraft(item.draft);
    } else {
      pendingSerials.delete(item.row.id);
    }
    if (bulk) return "duplicate";
    duplicateAlert = { ref: refOf(item), serial };
    paint();
    playDuplicateSound();
    showNotice(`Serial ${serial} is already recorded. The second scan was not saved.`, true, "duplicate");
    const at = rowOf(duplicateAlert.ref);
    if (at >= 0 && !(editing && body.querySelector<HTMLInputElement>("td.serial-active input")?.value.trim())) {
      focusCell(at, 0, true);
      revealCell(at);
    }
    return "duplicate";
  };

  const saveCellNow = async (row: number, column: Column, value: string): Promise<SaveResult> => {
    const item = view[row];
    if (!item) return "noop";
    if (column === "serial" && value.trim()) rejected = rejected.filter((entry) => !isRef(entry.ref, item));
    if (duplicateAlert && isRef(duplicateAlert.ref, item) && (column !== "serial" || value.trim() !== duplicateAlert.serial)) {
      duplicateAlert = null;
      if (confirmBar.dataset.kind === "duplicate") hideConfirm();
    }
    if (item.kind === "saved") {
      const current = item.row;
      const key = fieldName(column);
      if (!key) {
        paint();
        return "noop";
      }
      const nextValue = column === "date" ? dayOf(value) || value.trim() : normalizeScan(value);
      const scanError = await columnScanError(column, nextValue);
      if (scanError === "upc-scan") {
        const found = await lookupListing(nextValue);
        if (!found.error && !found.match && !current.productId) return await saveCellNow(row, "upc", nextValue);
        if ("error" in found || !found.match) {
          showNotice(found && "error" in found ? (found.error ?? "That UPC could not be looked up.") : noListing("upc", nextValue), true);
          paint();
          return "error";
        }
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
            costUsd: dollars(matchedCost(current.costCents, current.productId, found.match)),
            scannedAt: current.receivedAt ?? "",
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
        placeRecord(item, payload.record);
        if (column !== "serial") showNotice(`That ${nextValue.length}-digit scan is a UPC. Serial ${payload.record.serialNumber} was updated from the listing.`);
        paint();
        refreshSummary();
        return "saved";
      }
      if (scanError) {
        showNotice(scanError, true);
        paint();
        return "error";
      }
      if (!nextValue && column !== "serial" && column !== "status") {
        if (!hasStoredValue(current, column)) {
          paint();
          return "noop";
        }
        if (!clearField(current, column)) {
          showNotice(`${COLUMN_LABELS[column]} comes from the matched product listing, so it was left in place. To change the product, enter its model, SKU, or UPC.`, true);
          paint();
          return "error";
        }
        const result = await clearSavedCells(current.id, [column]);
        paint();
        if ("error" in result) {
          showNotice(`${COLUMN_LABELS[column]} on serial ${current.serialNumber} was not cleared. ${result.error}`, true);
          return "error";
        }
        showNotice(`Cleared ${COLUMN_LABELS[column]} on serial ${current.serialNumber}.${clearsMatchedProduct(column) && (column === "model" || rowHasPulledMatch(current)) ? " Model #, brand, SKU, UPC, cost, and the product match were cleared too." : ""}${column === "date" ? " Date/scan now shows the date the row was added." : ""}`);
        refreshSummary();
        return "saved";
      }
      const previous = column === "cost"
        ? (current.costCents == null ? "" : (current.costCents / 100).toFixed(2))
        : column === "date"
          ? (current.receivedAt ?? current.createdAt)
          : column === "serial"
            ? savedSerial(current)
            : savedValue(current, column);
      const sameScan = column === "date" && dayOf(nextValue) === dayOf(previous);
      const unmatchedListing = (column === "model" || column === "sku" || column === "upc")
        && Boolean(nextValue)
        && !current.productId
        && !current.brand;
      if ((nextValue === previous || sameScan || (column === "cost" && nextValue === previous)) && !unmatchedListing) {
        paint();
        return "noop";
      }
      if (column === "brand" && current.productId) {
        showNotice("Brand comes from the matched product listing, so it was left in place. To change the product, enter its model number.", true);
        paint();
        return "error";
      }
      let listing: ListingMatch | null = null;
      if (column === "model" || column === "sku" || column === "upc") {
        const found = await lookupListing(column === "model" ? stripPartIdentifier(nextValue) : nextValue);
        if ("error" in found) {
          showNotice(found.error ?? "That listing could not be looked up.", true);
          paint();
          return "error";
        }
        if (!found.match && column !== "model" && current.productId) {
          showNotice(noListing(column, nextValue), true);
          paint();
          return "error";
        }
        listing = found.match ?? null;
      }
      if (column === "serial") {
        pendingSerials.set(current.id, nextValue);
        const localHit = Boolean(nextValue) && (serialTaken(nextValue, refOf(item)) || localDuplicates().has(serialKey(nextValue)));
        // The database refuses a serial recorded on another page, so no separate check is needed.
        if (localHit) {
          return flagDuplicate(nextValue, item);
        }
      } else if (isDuplicateSerial(savedSerial(current), current.id)) {
        return flagDuplicate(savedSerial(current), item);
      }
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
          ...(column === "model" && !listing ? { model: nextValue } : {}),
          ...(column === "brand" ? { brand: nextValue } : {}),
          ...(column === "sku" && !listing ? { sku: nextValue } : {}),
          ...(column === "upc" && !listing ? { upc: nextValue } : {}),
          costUsd: column === "cost"
            ? nextValue
            : dollars(listing
              ? matchedCost(current.costCents, current.productId, listing)
              : clearsMatchedProduct(column) && current.productId && listingCost(current.productId) === current.costCents ? null : current.costCents),
          scannedAt: column === "date" ? nextValue : (current.receivedAt ?? ""),
          scanner: column === "scanner" ? nextValue : (current.scanner ?? ""),
          supplierReference: column === "vendor" ? nextValue : (current.supplierReference ?? ""),
        }),
      });
      const payload = await response.json() as { error?: string; record?: SerialRow };
      if (!response.ok || !payload.record) {
        if (/already recorded/i.test(payload.error ?? "")) {
          pendingSerials.set(current.id, column === "serial" ? nextValue : savedSerial(current));
          confirmServerDuplicate(savedSerial(current), current.id);
          return flagDuplicate(savedSerial(current), item);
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
      placeRecord(item, payload.record);
      if (column !== "serial") showNotice(`Updated serial ${payload.record.serialNumber} in the database.${unlistedNote(payload.record, column)}`);
      paint();
      refreshSummary();
      return "saved";
    }

    const draft = item.draft;
    const key = fieldName(column);
    if (!key) return "noop";
    const incoming = column === "date" ? dayOf(value) || value.trim() : normalizeScan(value);
    const scanError = await columnScanError(column, incoming);
    if (scanError === "upc-scan") {
      draft.upc = incoming;
      const found = await lookupListing(incoming);
      if (found.error) {
        draft.upc = "";
        showNotice(found.error, true);
        paint();
        return "error";
      }
      if (found.match) applyListing(draft, found.match);
      showNotice(`That ${incoming.length}-digit scan is a UPC. It was placed in the UPC column${found.match ? ` for ${found.match.brand}` : ". It is not in the StockFlow catalog, so enter the model"}.`);
      if (!draft.serialNumber || !draftReady(draft)) {
        paint();
        return "noop";
      }
    } else if (scanError) {
      showNotice(scanError, true);
      paint();
      return "error";
    } else {
      if (column === "model" || column === "sku" || column === "upc") {
        const found = incoming ? await lookupListing(column === "model" ? stripPartIdentifier(incoming) : incoming) : { match: null };
        if (found.error) {
          showNotice(found.error, true);
          paint();
          return "error";
        }
        if (incoming && !found.match && draft.productId) {
          if (column !== "model") {
            showNotice(noListing(column, incoming), true);
            paint();
            return "error";
          }
          dropListing(draft);
        }
        draft[key] = incoming;
        draft.productId = "";
        if (column === "model") draft.partNumber = "";
        if (!incoming && clearsMatchedProduct(column) && (draft.productId || (draft.brand && draft.sku))) {
          dropListing(draft);
          draft.model = "";
          draft.upc = "";
          draft.sku = "";
          draft.brand = "";
        }
        if (found.match) applyListing(draft, found.match);
      } else draft[key] = incoming;
    }
    if (column === "serial" && draft.serialNumber) {
      const scanned = draft.serialNumber;
      if (serialTaken(scanned, refOf(item)) || localDuplicates().has(serialKey(scanned))) {
        return flagDuplicate(scanned, item);
      }
    }
    if (column === "serial" && draft.serialNumber && !draft.scannedAt) draft.scannedAt = new Date().toISOString();
    if (draft.serialNumber && (serialTaken(draft.serialNumber, refOf(item)) || localDuplicates().has(serialKey(draft.serialNumber)))) {
      return flagDuplicate(draft.serialNumber, item);
    }
    if (!draftReady(draft)) {
      paint();
      return "noop";
    }
    const response = await fetch("/api/admin/stock/", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        csrf,
        serialNumber: draft.serialNumber,
        status: draft.status || "available",
        productId: draft.productId,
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
        confirmServerDuplicate(draft.serialNumber);
        return flagDuplicate(draft.serialNumber, item);
      }
      showNotice(payload.error ?? "That row could not be saved to the database.", true);
      paint();
      return "error";
    }
    rememberSerial(payload.record.serialNumber, payload.record.id);
    placeRecord(item, payload.record);
    ensureEmptyRows();
    if (column !== "serial") showNotice(`Saved serial ${payload.record.serialNumber} to the database.${unlistedNote(payload.record, column)}`);
    paint();
    refreshSummary();
    return "saved";
  };

  const gridBusy = () => Boolean(
    saving || pendingDelete || pendingClear || pendingPaste != null || pendingReplace || !menu.hidden
    || checked.length
    || (selection && (selection.r1 !== selection.r2 || selection.c1 !== selection.c2))
    || view.some((item, index) => item.kind === "draft" && draftFilled(item.draft) && !(editing && active?.row === index)),
  );

  const changeView = () => {
    hideMenu();
    clearSelection();
    paint();
    void load();
  };

  const load = async (auto = false) => {
    loading += 1;
    try {
      await loadRows(auto);
    } finally {
      loading -= 1;
    }
  };

  const loadRows = async (auto: boolean) => {
    const requestId = ++loadId;
    const startedSave = saveStamp;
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
    if (requestId !== loadId || (auto && (gridBusy() || saveStamp !== startedSave))) return;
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
    if (requestId !== loadId || (auto && (gridBusy() || saveStamp !== startedSave))) return;
    rows = payload.rows ?? [];
    for (const id of [...pendingSerials.keys()]) {
      if (!rows.some((row) => row.id === id)) pendingSerials.delete(id);
    }
    const typing = editing && active ? { ref: refAt(active.row), col: active.col } : null;
    const heldItem = auto && !typing && active ? view[active.row] : null;
    const held = auto && !typing && active ? {
      ref: refAt(active.row),
      row: active.row,
      col: active.col,
      blank: heldItem?.kind === "draft" && !draftFilled(heldItem.draft),
      range: selection,
    } : null;
    syncView(rows);
    pruneDuplicateMarkers();
    const typingRow = typing ? rowOf(typing.ref) : -1;
    const heldRow = held ? rowOf(held.ref) : -1;
    const heldBlankRow = held?.blank && heldRow < 0 && view[held.row]?.kind === "draft" && !draftFilled(view[held.row].draft)
      ? held.row
      : -1;
    const restoreRow = heldRow >= 0 ? heldRow : heldBlankRow;
    if (typing && typingRow >= 0) {
      // The row can move without changing the structure key, so rebuild to carry the open editor along.
      body.dataset.structure = "";
      active = { row: typingRow, col: typing.col };
      selectedRow = typingRow;
      selection = { r1: typingRow, c1: typing.col, r2: typingRow, c2: typing.col };
      copiedRange = null;
    } else if (held && restoreRow >= 0) {
      const shift = restoreRow - held.row;
      active = { row: restoreRow, col: held.col };
      selectedRow = restoreRow;
      selection = held.range
        ? {
          r1: held.range.r1 + shift,
          c1: held.range.c1,
          r2: held.range.r2 + shift,
          c2: held.range.c2,
        }
        : { r1: restoreRow, c1: held.col, r2: restoreRow, c2: held.col };
    } else {
      clearSelection();
    }
    const total = payload.total ?? 0;
    const pageSize = payload.pageSize ?? 100;
    pages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, pages);
    renderViews(payload.views ?? []);
    if (requestId !== loadId) return;
    paint();
    if (held && restoreRow >= 0 && !editing && confirmBar.dataset.mode !== "confirm") {
      root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
    }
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
      if (column === "status") return item.row.status;
      return savedValue(item.row, column);
    }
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
    let problem = "";
    const refs = view.slice(rowStart, rowEnd + 1).map(refOf);
    const shown = colStart === colEnd && columns[drag.col] !== "serial"
      ? refs.map((ref, offset) => (rowStart + offset === drag.row ? null : showPreview(ref, columns[drag.col], drag.value)))
      : [];
    for (const [offset, ref] of refs.entries()) {
      for (let col = colStart; col <= colEnd; col += 1) {
        if (rowStart + offset === drag.row && col === drag.col) continue;
        const column = columns[col];
        if (!column) continue;
        const result = await saveCell(ref, column, drag.value);
        if (result === "saved" || result === "noop") copied += 1;
        else problem = confirmText.textContent ?? "";
        if (result === "duplicate") break;
      }
    }
    dropPreviews(shown);
    if (problem) {
      if (confirmBar.dataset.kind !== "duplicate") showNotice(`Copied to ${plural(copied, "cell")}. ${problem}`, true);
    } else if (copied) {
      showNotice(`Copied ${drag.value || "the blank cell"} to ${copied} ${copied === 1 ? "cell" : "cells"}.`);
    }
    if (active) focusCell(active.row, active.col, false);
  };

  const selectionGrid = () => {
    if (checked.length) {
      const columns = visibleColumns();
      return checkedIndexes().map((row) => columns.map((column) => fillValue(row, column)));
    }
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
    copiedRange = null;
    copiedRows = [];
    if (checked.length) {
      copiedRows = [...checked];
      copiedRowText = toTsv(grid);
      applySelection();
      showToast(grid.length === 1 ? "1 row copied" : `${grid.length} rows copied`);
      return toTsv(grid);
    }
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

  const showProgress = (message: string) => {
    window.clearTimeout(noticeTimer);
    confirmBar.dataset.mode = "notice";
    confirmBar.dataset.tone = "ok";
    confirmBar.dataset.kind = "progress";
    confirmTitle.textContent = "Saving, please wait";
    confirmText.textContent = message;
    confirmYes.hidden = true;
    confirmNo.hidden = true;
    confirmOk.hidden = true;
    confirmBar.hidden = false;
  };

  /** Puts one pasted row into an unsaved row, then saves it with a single request. */
  const pasteIntoDraft = async (draft: Draft, cells: PastedCell[], base: number, index: number): Promise<SaveResult> => {
    const scannedAt = new Date(base - index).toISOString();
    const pasted = new Map(cells.map((cell) => [cell.column, normalizeScan(cell.value)]));
    for (const [column, value] of pasted) {
      const key = fieldName(column);
      if (!key || column === "serial") continue;
      if (column === "status") {
        const wanted = value.toLowerCase();
        if (!wanted) continue;
        if (!STATUSES.includes(wanted)) {
          bulkProblem = `"${value}" is not a status.`;
          return "error";
        }
        draft.status = wanted;
      } else if (column === "date") {
        const day = dayOf(value);
        // Rows pasted for one day keep their pasted order through the time that is stored but not shown.
        if (day && day !== dayOf(scannedAt)) draft.scannedAt = new Date(Date.parse(`${day}T17:00:00Z`) - index).toISOString();
      } else draft[key] = value;
    }
    const upcError = await columnScanError("upc", pasted.get("upc") ?? "");
    if (upcError) {
      bulkProblem = upcError;
      return "error";
    }
    const query = pasted.get("model") || pasted.get("sku") || pasted.get("upc");
    if (query) {
      const found = await lookupListing(pasted.get("model") ? stripPartIdentifier(query) : query);
      if (found.error) {
        bulkProblem = `${query}: ${found.error}`;
        return "error";
      }
      if (found.match) applyListing(draft, found.match);
      else {
        draft.productId = "";
        draft.partNumber = "";
      }
      if (pasted.get("cost")) draft.costUsd = pasted.get("cost") ?? "";
    }
    const serial = pasted.get("serial") || draft.serialNumber;
    if (!serial) return "noop";
    if (!draft.scannedAt) draft.scannedAt = scannedAt;
    const result = await saveCell({ kind: "draft", draft }, "serial", serial);
    if (result === "duplicate") draft.scannedAt = "";
    return result;
  };

  const pasteIntoSaved = async (ref: RowRef, cells: PastedCell[]): Promise<SaveResult[]> => {
    const results: SaveResult[] = [];
    const hasModel = cells.some((cell) => cell.column === "model" && cell.value.trim());
    let problem = "";
    for (const { column, value } of cells) {
      const row = view[rowOf(ref)];
      if (hasModel && row?.kind === "saved" && row.row.productId && (column === "brand" || column === "sku" || column === "upc")) continue;
      const wanted = column === "status" ? value.trim().toLowerCase() : value;
      if (column === "status" && !STATUSES.includes(wanted)) {
        if (wanted) {
          problem = `"${value.trim()}" is not a status.`;
          results.push("error");
        }
        continue;
      }
      bulkProblem = "";
      results.push(await saveCell(ref, column, wanted));
      problem ||= bulkProblem;
    }
    bulkProblem = problem;
    return results;
  };

  type RowResult = { results: SaveResult[]; problem: string };

  /**
   * Saves the pasted cells of a saved row in one request, so several rows can save side by side.
   * Returns null when the cells need the one-at-a-time path: serials, blanks, and lone brands.
   */
  const pasteSavedRow = async (ref: RowRef, cells: PastedCell[]): Promise<RowResult | null> => {
    const item = view[rowOf(ref)];
    if (item?.kind !== "saved") return null;
    const values = new Map(cells.map((cell) => [cell.column, normalizeScan(cell.value)]));
    const pasted = new Map(values);
    if (values.get("model")) for (const column of ["brand", "sku", "upc"] as const) values.delete(column);
    if (values.has("serial") || values.has("brand") || [...values.values()].some((value) => !value)) return null;
    if (values.has("upc") && !isUpcValue(values.get("upc") ?? "")) return null;
    const same = (column: Column, value: string) => (
      column === "date" ? dayOf(value) === dayOf(fillValue(rowOf(ref), column)) : fillValue(rowOf(ref), column).toLowerCase() === value.toLowerCase()
    );
    if ([...values].every(([column, value]) => same(column, value))) return { results: ["noop"], problem: "" };
    const body: Record<string, string> = {};
    const status = values.get("status")?.toLowerCase();
    if (status && !STATUSES.includes(status)) return null;
    if (status) body.status = status;
    if (values.has("cost")) body.costUsd = values.get("cost") ?? "";
    if (values.has("scanner")) body.scanner = values.get("scanner") ?? "";
    if (values.has("vendor")) body.supplierReference = values.get("vendor") ?? "";
    const date = values.get("date");
    if (date && !same("date", date)) body.scannedAt = dayOf(date) || date;
    const listings: ListingMatch[] = [];
    for (const column of ["model", "sku", "upc"] as const) {
      const query = values.get(column);
      if (!query) continue;
      const found = await lookupListing(column === "model" ? stripPartIdentifier(query) : query);
      if (found.error) return { results: ["error"], problem: `${query}: ${found.error}` };
      if (found.match) listings.push(found.match);
      else if (column !== "model" && item.row.productId) return { results: ["error"], problem: noListing(column, query) };
      else for (const entered of column === "model" ? ["model", "brand", "sku", "upc"] as const : [column]) {
        const value = pasted.get(entered);
        if (entered === "upc" && value && !isUpcValue(value)) return { results: ["error"], problem: "UPC is 11, 12, or 13 digits." };
        if (value) body[entered] = value;
        if (column === "model" && item.row.productId && listingCost(item.row.productId) === item.row.costCents) body.costUsd ??= "";
      }
    }
    if (listings.some((listing) => listing.id !== listings[0].id)) return { results: ["error"], problem: "The pasted SKU and UPC belong to different listings." };
    if (listings[0]) {
      body.productId = listings[0].id;
      body.costUsd ??= dollars(matchedCost(item.row.costCents, item.row.productId, listings[0]));
    }
    const response = await fetch(`/api/admin/stock/${encodeURIComponent(item.row.id)}/`, {
      method: "PATCH",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ csrf, ...body }),
    });
    const payload = await response.json() as { error?: string; record?: SerialRow };
    if (!response.ok || !payload.record) return { results: ["error"], problem: payload.error ?? "This row could not be saved." };
    placeRecord(item, payload.record);
    return { results: ["saved"], problem: "" };
  };

  const pasteText = async (text: string, confirmed = false) => {
    if (bulk) return;
    const checkedRows = checkedIndexes();
    const range = selection ? normalizeRange(selection) : null;
    const originRow = checkedRows[0] ?? range?.r1 ?? active?.row;
    if (originRow == null) return;
    const wholeRows = copiedRowText !== "" && text.replace(/\r\n/g, "\n") === copiedRowText;
    const originCol = wholeRows || checkedRows.length ? 0 : range?.c1 ?? active?.col ?? 0;
    const clipboard = parseTsv(text);
    const columns = visibleColumns();
    while (view.length < originRow + clipboard.length) view.push({ kind: "draft", draft: emptyDraft() });
    const targets = pasteTargets({ row: originRow, col: originCol }, clipboard, wholeRows ? null : selection, view.length - 1, columns.length - 1);
    if (!targets.length) return;
    const groups = new Map<number, PastedCell[]>();
    for (const target of targets) {
      const column = columns[target.col];
      if (column) groups.set(target.row, [...(groups.get(target.row) ?? []), { column, value: target.value }]);
    }
    if (!confirmed) {
      let replaced = 0;
      let serials = 0;
      const touched = new Set<number>();
      for (const [row, cells] of groups) {
        if (view[row]?.kind !== "saved") continue;
        for (const { column, value } of cells) {
          const old = fillValue(row, column).trim();
          if (!old || old.toLowerCase() === value.trim().toLowerCase()) continue;
          replaced += 1;
          if (column === "serial" && value.trim()) serials += 1;
          touched.add(row);
        }
      }
      if (replaced > 1 || (serials && targets.length > 1)) {
        pendingDelete = null;
        pendingClear = null;
        pendingPaste = text;
        pendingReplace = null;
        confirmTitle.textContent = `Replace ${plural(replaced, "filled cell")}?`;
        confirmText.textContent = `Pasting here changes ${plural(touched.size, "saved row")}. To add new rows instead, click an empty row first.`;
        confirmYes.textContent = "Replace";
        showConfirm();
        return;
      }
    }
    const pastedRows = [...groups].flatMap(([row, cells]) => {
      const ref = refAt(row);
      return ref ? [{ ref, cells }] : [];
    });
    copiedRange = null;
    copiedRows = [];
    if (targets.length === 1) {
      const { ref, cells } = pastedRows[0];
      await saveCell(ref, cells[0].column, cells[0].value);
      const at = rowOf(ref);
      if (at >= 0 && !editing) focusCell(at, targets[0].col, false);
      return;
    }
    const duplicates: string[] = [];
    const problems: string[] = [];
    let saved = 0;
    let waiting = 0;
    let refusedRef: RowRef | null = null;
    const base = Date.now();
    await saveChain;
    bulk = true;
    try {
      showProgress(`0 of ${plural(pastedRows.length, "row")}`);
      const values = (wanted: readonly Column[]) => [...new Set(pastedRows.flatMap(({ cells }) => (
        cells.filter((cell) => wanted.includes(cell.column) && cell.value.trim()).map((cell) => cell.value.trim())
      )))];
      const lookups = [
        ...values(["serial"]).map((value) => () => lookupListing(value, true)),
        ...values(["model", "sku", "upc"]).map((value) => () => lookupListing(value)),
      ];
      for (let index = 0; index < lookups.length; index += 8) {
        await Promise.all(lookups.slice(index, index + 8).map((lookup) => lookup().catch(() => null)));
      }
      const done = new Map<number, RowResult>();
      const waitingRows = [...pastedRows.entries()].filter(([, { ref }]) => view[rowOf(ref)]?.kind === "saved");
      await Promise.all(Array.from({ length: 5 }, async () => {
        for (let entry = waitingRows.shift(); entry; entry = waitingRows.shift()) {
          const [index, { ref, cells }] = entry;
          const result = await pasteSavedRow(ref, cells).catch(() => ({ results: ["error" as const], problem: "The server could not be reached." }));
          if (result) done.set(index, result);
          showProgress(`${done.size} of ${plural(pastedRows.length, "row")}`);
        }
      }));
      for (const [index, { ref, cells }] of pastedRows.entries()) {
        const item = view[rowOf(ref)];
        if (!item || !cells.some((cell) => cell.value.trim())) continue;
        const serial = normalizeScan(cells.find((cell) => cell.column === "serial")?.value ?? "")
          || (item.kind === "saved" ? item.row.serialNumber : item.draft.serialNumber);
        const early = done.get(index);
        bulkProblem = early?.problem ?? "";
        let results: SaveResult[];
        try {
          results = early ? early.results : item.kind === "draft"
            // Newest-first is the default order, so later rows get slightly earlier times to keep the pasted order.
            ? [await pasteIntoDraft(item.draft, cells, base, index)]
            : await pasteIntoSaved(ref, cells);
        } catch {
          bulkProblem = "The server could not be reached.";
          results = ["error"];
        }
        if (item.kind === "draft" && results[0] === "noop") waiting += 1;
        if (results.includes("duplicate")) {
          duplicates.push(serial);
          refusedRef ??= ref;
          if (item.kind === "draft") rejected.push({ ref, serial });
        }
        if (results.includes("error")) problems.push(`${serial ? `Serial ${serial}: ` : ""}${bulkProblem || "This row could not be saved."}`);
        if (results.includes("saved")) saved += 1;
        showProgress(`${index + 1} of ${plural(pastedRows.length, "row")}`);
      }
    } finally {
      bulk = false;
      hideConfirm();
    }
    ensureEmptyRows();
    paint();
    refreshSummary();
    const first = rowOf(refusedRef ?? pastedRows[0].ref);
    if (first >= 0) {
      focusCell(first, refusedRef ? 0 : targets[0].col, false);
      if (!refusedRef && rowOf(pastedRows[pastedRows.length - 1].ref) === first + pastedRows.length - 1) {
        selection = { r1: first, c1: targets[0].col, r2: first + pastedRows.length - 1, c2: targets[targets.length - 1].col };
        applySelection();
      }
      revealCell(first);
    }
    const lines = [saved ? `Saved ${plural(saved, "row")} to the database.` : "No rows were changed in the database."];
    if (duplicates.length) {
      playDuplicateSound();
      lines.push(`${duplicates.length === 1 ? "1 serial is" : `${duplicates.length} serials are`} already recorded and not saved again: ${serialList(duplicates)}`);
      if (rejected.length) lines.push("Enter a new serial in each red cell.");
    }
    if (waiting) lines.push(`${plural(waiting, "row")} will save after you enter a serial number.`);
    lines.push(...problems.slice(0, 3));
    if (problems.length > 3) lines.push(`${plural(problems.length - 3, "more row")} could not be saved.`);
    showNotice(lines.join("\n"), Boolean(duplicates.length || problems.length || waiting), duplicates.length ? "duplicate" : "");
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

  const duplicateRow = async (row: number) => {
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
      const copy = view[rowOf({ kind: "draft", draft })];
      if ((localHit || remoteHit) && copy) flagDuplicate(draft.serialNumber, copy);
      else if (draftReady(draft)) showNotice("Duplicated the row. Change the serial number before it can save.");
      else showNotice("Duplicated the row.");
    }
    if (copyRow != null) focusCell(copyRow, 0, true);
  };

  body.addEventListener("mousedown", (event) => {
    if (event.button === 2 || (event.ctrlKey && /Mac/.test(navigator.platform))) return;
    const handle = (event.target as HTMLElement).closest<HTMLElement>(".serial-fill");
    if (handle && active) {
      leaveEditor();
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
      const already = checkedIndexes();
      const anchor = rowOf(checkAnchor);
      if (event.shiftKey && anchor >= 0) {
        setChecked([...already, ...span(anchor, row)]);
        return;
      }
      const toggles = Boolean((event.target as HTMLElement).closest(".serial-row-circle")) || event.metaKey || event.ctrlKey;
      const on = !toggles || !already.includes(row);
      const before = toggles ? already.filter((index) => index !== row) : [];
      checkAnchor = refAt(row);
      setChecked(on ? [...before, row] : before);
      checkDrag = { from: row, last: row, on, before };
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
      selectOrigin = { row: position.row, col: position.col, x: event.clientX, y: event.clientY };
      focusCell(position.row, position.col, false, true);
      return;
    }
    selecting = true;
    selectOrigin = { row: position.row, col: position.col, x: event.clientX, y: event.clientY };
    focusCell(position.row, position.col, false);
  });
  body.addEventListener("dblclick", (event) => {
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
    leaveEditor();
    const td = (event.target as HTMLElement).closest<HTMLTableCellElement>("td[data-col]");
    openMenu(row, td ? cellPosition(td)?.col ?? null : null, event.clientX, event.clientY);
  });
  const scroll = root.querySelector<HTMLElement>(".serial-scroll");
  if (scroll) scroll.tabIndex = 0;
  scroll?.addEventListener("keydown", (event) => {
    if (editing) return;
    if (bulk) {
      event.preventDefault();
      return;
    }
    if (!confirmBar.hidden && confirmBar.dataset.kind !== "duplicate") {
      if (event.key === "Escape") {
        event.preventDefault();
        hideConfirm();
        return;
      }
      if (confirmBar.dataset.mode === "confirm") return;
      if (confirmBar.dataset.mode === "notice" && confirmBar.dataset.tone === "ok") hideConfirm();
      else if (event.key === "Enter" && confirmBar.dataset.tone === "bad") {
        event.preventDefault();
        hideConfirm();
        restoreGridFocus();
        return;
      } else {
        return;
      }
    }
    if (!active && selectedRow == null) return;
    if (!active && selectedRow != null) {
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        askDelete();
      } else if (event.key === "Escape") {
        clearSelection();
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
      clearSelection();
      hideConfirm();
      paint();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const columns = visibleColumns();
      const cells = selectedCells();
      const onlySerials = cells.length > 0 && cells.every((cell) => columns[cell.col] === "serial");
      if (onlySerials) askDelete();
      else askClear(false);
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      focusCell(active.row, active.col, true);
      const editor = body.querySelector<HTMLInputElement>("td.serial-active input");
      if (editor && editor.type !== "date") {
        editor.value = event.key;
        editor.setSelectionRange(editor.value.length, editor.value.length);
      }
    }
  });

  root.querySelector(".serial-views > button")?.addEventListener("click", () => {
    brand = "";
    page = 1;
    changeView();
  });
  search.addEventListener("input", () => {
    window.clearTimeout(timer);
    hideMenu();
    clearSelection();
    paint();
    timer = window.setTimeout(() => { page = 1; void load(); }, 220);
  });
  status.addEventListener("change", () => { page = 1; changeView(); });
  sort.addEventListener("change", () => { page = 1; changeView(); });
  prev.addEventListener("click", () => { page -= 1; changeView(); });
  next.addEventListener("click", () => { page += 1; changeView(); });

  const keptText = (kept: Set<Column>) => {
    const parts: string[] = [];
    if (kept.has("serial")) parts.push("Saved serial numbers stay in place. Use Delete rows to remove a device.");
    const listing = LISTING_COLUMNS.filter((column) => kept.has(column)).map((column) => COLUMN_LABELS[column]);
    if (listing.length) {
      parts.push(`${wordList(listing)} ${listing.length === 1 ? "comes from the matched product listing and stays" : "come from the matched product listing and stay"} in place.`);
    }
    if (kept.has("date")) parts.push("A row with no scan date shows the date it was added, which stays in place.");
    if (kept.has("status")) parts.push("Status stays in place because every device needs one.");
    return parts;
  };

  const askClear = (confirm = true) => {
    const cells = selectedCells();
    if (!cells.length) {
      showNotice("Select a cell to clear.", true);
      return;
    }
    const columns = visibleColumns();
    const targets: Array<{ ref: RowRef; column: Column; serialNumber: string }> = [];
    const kept = new Set<Column>();
    for (const cell of cells) {
      const column = columns[cell.col];
      const item = view[cell.row];
      if (!column || !item || !cellText(item, column)) continue;
      if (item.kind === "saved" ? !clearField(item.row, column) : column === "status") kept.add(column);
      else targets.push({ ref: refOf(item), column, serialNumber: item.kind === "saved" ? item.row.serialNumber : "" });
    }
    if (!targets.length) {
      showNotice(["Nothing was cleared.", ...(kept.size ? keptText(kept) : ["The selected cells have nothing to clear."])].join("\n"), true);
      return;
    }
    const lines = ["Only these cells are cleared. The rows stay in the grid."];
    if (targets.some((target) => clearsMatchedProduct(target.column))) {
      lines.push("Clearing Model # or a matched UPC also clears Model #, brand, SKU, UPC, cost, and the product match.");
    }
    if (targets.some((target) => target.ref.kind === "saved" && target.column === "date")) {
      lines.push("Date/scan will show the date the row was added.");
    }
    pendingDelete = null;
    pendingClear = { targets, kept };
    pendingReplace = null;
    if (!confirm) {
      clearNow();
      return;
    }
    confirmTitle.textContent = targets.length < cells.length
      ? `Clear ${targets.length} of ${cells.length} selected cells?`
      : targets.length === 1 ? "Clear this cell?" : `Clear ${targets.length} cells?`;
    confirmText.textContent = [...lines, ...keptText(kept)].join("\n");
    confirmYes.textContent = targets.length === 1 ? "Clear cell" : "Clear cells";
    showConfirm();
  };

  const askDelete = () => {
    const indexes = selectedRowIndexes();
    if (!indexes.length) {
      showNotice("Select a row to delete.", true);
      return;
    }
    const targets: Array<{ ref: RowRef; serialNumber: string }> = [];
    for (const row of indexes) {
      const item = view[row];
      if (!item) continue;
      if (item.kind === "saved") targets.push({ ref: refOf(item), serialNumber: item.row.serialNumber });
      else if (draftFilled(item.draft) || isRejected(item)) {
        targets.push({ ref: refOf(item), serialNumber: item.draft.serialNumber || duplicateMarker(item)?.serial || "" });
      }
    }
    if (!targets.length) {
      showNotice(indexes.length === 1 ? "That row is already empty." : "Those rows are already empty.");
      return;
    }
    pendingClear = null;
    pendingReplace = null;
    pendingDelete = targets;
    const saved = targets.filter((target) => target.ref.kind === "saved");
    const drafts = targets.filter((target) => target.ref.kind === "draft");
    const lines: string[] = [];
    if (saved.length) {
      lines.push(saved.length === 1
        ? `Serial ${saved[0].serialNumber} will be removed from the database.`
        : `${saved.length} serials will be removed from the database:\n${serialList(saved.map((target) => target.serialNumber))}`);
    }
    if (drafts.length) {
      const serials = drafts.map((target) => target.serialNumber).filter(Boolean);
      lines.push(`${drafts.length === 1 ? "1 unsaved row" : `${drafts.length} unsaved rows`} will be removed from the grid${serials.length ? `: ${serialList(serials)}` : "."}`);
    }
    confirmTitle.textContent = targets.length === 1 ? "Delete this row?" : `Delete ${targets.length} rows?`;
    confirmText.textContent = lines.join("\n");
    confirmYes.textContent = targets.length === 1 ? "Delete" : "Delete rows";
    showConfirm();
  };

  const clearNow = () => {
    const request = pendingClear;
    hideConfirm();
    if (!request) return;
    const drafts = new Map<Draft, Column[]>();
    const saved = new Map<string, { serialNumber: string; columns: Column[] }>();
    for (const { ref, column, serialNumber } of request.targets) {
      if (ref.kind === "saved") {
        const entry = saved.get(ref.id) ?? { serialNumber, columns: [] };
        entry.columns.push(column);
        saved.set(ref.id, entry);
      } else {
        drafts.set(ref.draft, [...(drafts.get(ref.draft) ?? []), column]);
      }
    }
    const clearPreviews = [
      ...[...drafts.entries()].map(([draft, columns]) => showClearPreview({ kind: "draft", draft }, columns)),
      ...[...saved.entries()].map(([id, { columns }]) => showClearPreview({ kind: "saved", id }, columns)),
    ];
    const run = saveChain.then(async () => {
      saving = true;
      try {
        let cleared = 0;
        let changed = 0;
        let dated = false;
        const failures: string[] = [];
        for (const [draft, columns] of drafts) {
          if (view[rowOf({ kind: "draft", draft })]?.kind !== "draft") {
            changed += columns.length;
            continue;
          }
          for (const column of columns) {
            const key = fieldName(column);
            if (key) draft[key] = "";
            if (clearsMatchedProduct(column) && (column === "model" || draft.productId || (draft.brand && draft.sku))) {
              draft.partNumber = "";
              draft.model = "";
              draft.brand = "";
              draft.sku = "";
              draft.upc = "";
              draft.costUsd = "";
              draft.productId = "";
            }
            if (LISTING_COLUMNS.includes(column)) draft.productId = "";
            cleared += 1;
          }
          if (columns.includes("serial")) resetBlankDraft(draft);
        }
        for (const [id, { serialNumber, columns }] of saved) {
          const result = await clearSavedCells(id, columns);
          if ("error" in result) {
            failures.push(`${wordList(columns.map((column) => COLUMN_LABELS[column]))} on serial ${serialNumber} was not cleared. ${result.error}`);
            continue;
          }
          cleared += columns.length;
          dated ||= columns.includes("date");
        }
        clearSelection();
        paint();
        if (failures.length) await load().catch(() => undefined);
        else refreshSummary();
        const lines = [cleared ? `Cleared ${plural(cleared, "cell")}.` : "Nothing was cleared."];
        lines.push(...failures.slice(0, 3));
        if (failures.length > 3) lines.push(`${plural(failures.length - 3, "more row")} could not be cleared.`);
        if (changed) lines.push(`${plural(changed, "cell")} not cleared because the row was saved or removed in the meantime.`);
        if (dated) lines.push("Date/scan now shows the date the row was added.");
        lines.push(...keptText(request.kept));
        showNotice(lines.join("\n"), Boolean(failures.length || changed || request.kept.size));
      } finally {
        saving = false;
        dropPreviews(clearPreviews);
      }
    });
    saveChain = run.then(() => undefined, () => undefined);
  };

  const deleteSaved = async (id: string): Promise<{ error: string } | { serialNumber?: string }> => {
    try {
      const response = await fetch(`/api/admin/stock/${encodeURIComponent(id)}/`, {
        method: "DELETE",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ csrf }),
      });
      const payload = await response.json() as { error?: string; serialNumber?: string };
      return response.ok ? { serialNumber: payload.serialNumber } : { error: payload.error ?? "The database did not accept the change." };
    } catch {
      return { error: "The server could not be reached." };
    }
  };

  const deleteNow = () => {
    const targets = pendingDelete;
    hideConfirm();
    if (!targets?.length) return;
    const run = saveChain.then(async () => {
      saving = true;
      try {
        const deleted: string[] = [];
        let failure = "";
        for (const { ref, serialNumber } of targets) {
          if (ref.kind !== "saved") continue;
          const result = await deleteSaved(ref.id);
          if ("error" in result) {
            failure = `Serial ${serialNumber} could not be deleted. ${result.error}`;
            break;
          }
          pendingSerials.delete(ref.id);
          forgetSerial(serialNumber);
          deleted.push(result.serialNumber ?? serialNumber);
          const at = rowOf(ref);
          if (at >= 0) view.splice(at, 1);
          pruneDuplicateMarkers();
        }
        let removed = 0;
        let changed = 0;
        if (!failure) {
          for (const { ref } of targets) {
            if (ref.kind !== "draft") continue;
            const at = rowOf(ref);
            if (view[at]?.kind === "draft") {
              rejected = rejected.filter((entry) => !isRef(entry.ref, view[at]));
              if (duplicateAlert && isRef(duplicateAlert.ref, view[at])) duplicateAlert = null;
              view.splice(at, 1);
              removed += 1;
            } else changed += 1;
          }
        }
        pruneDuplicateMarkers();
        ensureEmptyRows();
        clearSelection();
        paint();
        refreshSummary();
        if (deleted.length || failure) void load().catch(() => undefined);
        const lines: string[] = [];
        if (failure) {
          const untouched = targets.length - deleted.length - 1;
          lines.push(`Deleted ${deleted.length} of ${plural(targets.length, "row")}${deleted.length ? `: ${serialList(deleted)}` : ""}.`, failure);
          if (untouched) lines.push(`${plural(untouched, "other row")} ${untouched === 1 ? "was" : "were"} not deleted.`);
        } else {
          if (deleted.length === 1) lines.push(`Deleted serial ${deleted[0]} from the database.`);
          else if (deleted.length) lines.push(`Deleted ${deleted.length} serials from the database.`);
          if (removed) lines.push(removed === 1 ? "Cleared the unsaved row." : `Cleared ${removed} unsaved rows.`);
          if (changed) lines.push(`${plural(changed, "row")} not deleted because it was saved or removed in the meantime. Select it again to delete it.`);
        }
        showNotice(lines.join("\n"), Boolean(failure || changed));
      } finally {
        saving = false;
      }
    });
    saveChain = run.then(() => undefined, () => undefined);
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
  clearButton.addEventListener("click", () => {
    hideMenu();
    askClear();
  });
  menu.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-menu]");
    if (!button) return;
    const action = button.dataset.menu;
    const row = rowOf(menuRow);
    hideMenu();
    if (row < 0) return;
    if (action === "insert-above") insertDraft(row, "above");
    else if (action === "insert-below") insertDraft(row, "below");
    else if (action === "duplicate") void duplicateRow(row);
    else if (action === "clear") askClear();
    else if (action === "delete") askDelete();
  });
  confirmYes.addEventListener("click", () => {
    // The panel can open under the pointer, so a fast second click must not confirm it.
    if (Date.now() - confirmShownAt < 500) return;
    if (pendingPaste != null) {
      const pasted = pendingPaste;
      hideConfirm();
      void pasteText(pasted, true);
    } else if (pendingReplace) {
      const { ref, value } = pendingReplace;
      hideConfirm();
      restoreGridFocus();
      void saveCell(ref, "serial", value, true);
    } else if (pendingClear) clearNow();
    else deleteNow();
  });
  confirmNo.addEventListener("click", () => {
    hideConfirm();
    root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
  });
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
  confirmBar.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !pendingReplace || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    playDuplicateSound();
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
    if (checkDrag) {
      const node = document.elementFromPoint(event.clientX, event.clientY);
      const row = rowFromTarget(node);
      if (row == null) return;
      if (row === checkDrag.last) return;
      checkDrag.last = row;
      const swept = span(checkDrag.from, row);
      const drag = checkDrag;
      setChecked(drag.on ? [...drag.before, ...swept] : drag.before.filter((index) => !swept.includes(index)));
      return;
    }
    if (!selecting || !selection) return;
    const position = cellUnderPoint(event.clientX, event.clientY);
    if (!position) return;
    if (selectOrigin) {
      if (position.row === selectOrigin.row && position.col === selectOrigin.col) return;
      if (Math.hypot(event.clientX - selectOrigin.x, event.clientY - selectOrigin.y) < 6) return;
      selectOrigin = null;
    }
    selection = { ...selection, r2: position.row, c2: position.col };
    active = { row: position.row, col: position.col };
    selectedRow = position.row;
    applySelection();
  });
  document.addEventListener("mouseup", (event) => {
    selecting = false;
    selectOrigin = null;
    checkDrag = null;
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
      if (!menu.hidden) {
        hideMenu();
        root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
        return;
      }
      if (!confirmBar.hidden) {
        hideConfirm();
        return;
      }
      if (copiedRange || copiedRows.length) {
        copiedRange = null;
        copiedRows = [];
        applySelection();
      }
    }
  });
  root.querySelector(".serial-scroll")?.addEventListener("scroll", () => hideMenu());
  root.querySelectorAll<HTMLInputElement>("input[data-field]").forEach((input) => {
    input.addEventListener("change", () => {
      hideMenu();
      clearSelection();
      paint();
    });
  });

  const refresh = window.setInterval(() => {
    if (loading || document.hidden) return;
    void loadCatalog();
    if (!gridBusy()) void load(true);
  }, 3000);

  const refreshCatalog = () => {
    if (document.hidden) return;
    void loadCatalog();
  };
  document.addEventListener("visibilitychange", refreshCatalog);
  window.addEventListener("focus", refreshCatalog);
  const audioGestures = ["pointerdown", "keydown", "click", "touchend"] as const;
  for (const gesture of audioGestures) document.addEventListener(gesture, unlockAudio, true);

  void loadCatalog();
  void load();
  return () => {
    window.clearTimeout(timer);
    window.clearTimeout(noticeTimer);
    window.clearTimeout(summaryTimer);
    window.clearInterval(refresh);
    document.removeEventListener("visibilitychange", refreshCatalog);
    window.removeEventListener("focus", refreshCatalog);
    for (const gesture of audioGestures) document.removeEventListener(gesture, unlockAudio, true);
    void audioContext?.close();
    hideMenu();
  };
}
