import { duplicateSerialKeys, serialKey } from "../lib/serial-duplicates";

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
  const notice = root.querySelector<HTMLElement>("#serial-notice");
  const deleteButton = root.querySelector<HTMLButtonElement>("#serial-delete");
  const confirmBar = root.querySelector<HTMLElement>("#serial-confirm");
  const confirmText = root.querySelector<HTMLElement>("#serial-confirm-text");
  const confirmYes = root.querySelector<HTMLButtonElement>("#serial-confirm-yes");
  const confirmNo = root.querySelector<HTMLButtonElement>("#serial-confirm-no");
  const menu = root.querySelector<HTMLElement>("#serial-menu");
  if (!viewList || !search || !status || !sort || !body || !count || !cost || !pageLabel || !prev || !next || !deleteButton || !confirmBar || !confirmText || !confirmYes || !confirmNo || !menu) return () => {};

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
  let placedSerial = "";
  let duplicateAlert: { row: number; serial: string } | null = null;
  const pendingSerials = new Map<string, string>();
  const remoteTaken = new Map<string, string>();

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

  const showNotice = (message: string, bad = false) => {
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = false;
    notice.dataset.tone = bad ? "bad" : "ok";
  };

  const hideConfirm = () => {
    pendingDelete = null;
    confirmBar.hidden = true;
    confirmText.textContent = "";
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

  const selectRow = (row: number) => {
    hideConfirm();
    hideMenu();
    active = null;
    selectedRow = row;
    body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
    paint();
    root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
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
    const response = await fetch(`/api/admin/stock/?lookup=${encodeURIComponent(query.trim())}`, {
      headers: { accept: "application/json" },
    });
    const payload = await response.json() as { error?: string; match?: ListingMatch | null };
    if (!response.ok) return { error: payload.error ?? "That listing could not be looked up." };
    return { match: payload.match ?? null };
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
    const response = await fetch(`/api/admin/stock/?exactSerial=${encodeURIComponent(serial.trim())}`, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) return false;
    const payload = await response.json() as { exists?: boolean; id?: string | null };
    if (payload.exists && payload.id && payload.id !== excludeId) {
      remoteTaken.set(key, payload.id);
      return true;
    }
    if (remoteTaken.get(key) && remoteTaken.get(key) !== excludeId) remoteTaken.delete(key);
    return false;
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

  const statusCell = (td: HTMLTableCellElement, serial: string, statusText: string, selfId?: string) => {
    if (isDuplicateSerial(serial, selfId)) {
      const mark = document.createElement("span");
      mark.className = "serial-dup";
      mark.title = "Duplicate serial number";
      mark.setAttribute("aria-label", "Duplicate serial number");
      const dot = document.createElement("i");
      dot.className = "serial-dup-dot";
      dot.setAttribute("aria-hidden", "true");
      const label = document.createElement("em");
      label.textContent = "Duplicate";
      mark.append(dot, label);
      td.classList.add("serial-duplicate");
      td.append(mark);
      return;
    }
    const span = document.createElement("span");
    span.textContent = statusText;
    td.append(span);
  };

  const paint = () => {
    const fragment = document.createDocumentFragment();
    const columns = visibleColumns();
    view.forEach((item, rowIndex) => {
      const tr = document.createElement("tr");
      tr.dataset.kind = item.kind;
      tr.dataset.index = String(rowIndex);
      if (item.kind === "draft") tr.className = "serial-draft";
      if (selectedRow === rowIndex) tr.classList.add("serial-row-selected");
      const num = document.createElement("td");
      num.className = "serial-rownum";
      const label = document.createElement("span");
      label.className = "serial-rownum-label";
      label.textContent = String(rowIndex + 1);
      const circle = document.createElement("span");
      circle.className = "serial-row-circle";
      circle.setAttribute("aria-hidden", "true");
      num.append(label, circle);
      tr.append(num);
      for (const column of columns) {
        const td = document.createElement("td");
        td.dataset.col = column;
        if (column !== "serial") td.dataset.field = column;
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
          const span = td.querySelector("span");
          if (span) span.textContent = duplicateAlert.serial;
        }
        tr.append(td);
      }
      fragment.append(tr);
    });
    body.replaceChildren(fragment);
    applyFields();
    if (active) focusCell(active.row, active.col, false);
    editing = false;
    syncDeleteButton();
  };

  const rowElement = (row: number) => body.querySelector<HTMLTableRowElement>(`tr[data-index="${row}"]`);

  const focusCell = (row: number, col: number, edit: boolean) => {
    const columns = visibleColumns();
    const column = columns[col];
    const tr = rowElement(row);
    const td = column ? tr?.querySelector<HTMLTableCellElement>(`td[data-col="${column}"]`) : null;
    const item = view[row];
    if (!td || !column || !item) return;
    body.querySelectorAll(".serial-active").forEach((node) => node.classList.remove("serial-active"));
    td.classList.add("serial-active");
    active = { row, col };
    selectedRow = row;
    editing = false;
    syncDeleteButton();
    if (!edit) {
      placeFillHandle(td);
      root.querySelector<HTMLElement>(".serial-scroll")?.focus({ preventScroll: true });
      return;
    }
    editing = true;
    const current = item.kind === "saved"
      ? (column === "status" ? item.row.status : savedValue(item.row, column))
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
      void saveCell(row, column, value).then(() => {
        if (placedSerial) {
          const index = view.findIndex((item) => item.kind === "saved" && item.row.serialNumber === placedSerial);
          placedSerial = "";
          if (index >= 0) {
            focusCell(index, col, false);
            rowElement(index)?.scrollIntoView({ block: "nearest" });
            return;
          }
        }
        const lastRow = view.length - 1;
        const lastCol = visibleColumns().length - 1;
        if (move === "down") focusCell(Math.min(row + 1, lastRow), col, true);
        else if (move === "right") focusCell(row, Math.min(col + 1, lastCol), true);
        else if (move === "left") focusCell(row, Math.max(col - 1, 0), true);
      }).finally(() => {
        committing = false;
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

  const saveCell = (row: number, column: Column, value: string) => {
    const run = saveChain.then(async () => {
      saving = true;
      try {
        await saveCellNow(row, column, value);
      } finally {
        saving = false;
      }
    });
    saveChain = run.then(() => undefined, () => undefined);
    return run;
  };

  const flagDuplicate = (serial: string, row: number) => {
    duplicateAlert = { row, serial };
    paint();
    playDuplicateSound();
    showNotice(`Serial ${serial} is already recorded. The second scan was not saved.`, true);
  };

  const saveCellNow = async (row: number, column: Column, value: string) => {
    placedSerial = "";
    const item = view[row];
    if (!item) return;
    if (duplicateAlert?.row === row && (column !== "serial" || value.trim() !== duplicateAlert.serial)) duplicateAlert = null;
    if (item.kind === "saved") {
      const current = item.row;
      const key = fieldName(column);
      if (!key) {
        paint();
        return;
      }
      const nextValue = column === "date" ? scannedAtValue(value) : value.trim();
      const scanError = await columnScanError(column, nextValue);
      if (scanError === "upc-scan") {
        const found = await lookupListing(nextValue);
        if ("error" in found || !found.match) {
          showNotice(found && "error" in found ? (found.error ?? "That UPC could not be looked up.") : "No listing matches that 12-digit UPC.", true);
          paint();
          return;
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
          return;
        }
        showNotice(`That 12-digit scan is a UPC. Serial ${payload.record.serialNumber} was updated from the listing.`);
        await load();
        return;
      }
      if (scanError) {
        showNotice(scanError, true);
        paint();
        return;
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
        return;
      }
      let listing: ListingMatch | null = null;
      if (column === "model" || column === "sku" || column === "upc") {
        const found = await lookupListing(nextValue);
        if ("error" in found) {
          showNotice(found.error ?? "That listing could not be looked up.", true);
          paint();
          return;
        }
        if (!found.match) {
          showNotice("No listing matches that model, SKU, or UPC.", true);
          paint();
          return;
        }
        listing = found.match;
      }
      if (column === "serial") {
        pendingSerials.set(current.id, nextValue);
        const localHit = Boolean(nextValue) && localDuplicates().has(serialKey(nextValue));
        const remoteHit = nextValue ? await lookupRemoteSerial(nextValue, current.id) : false;
        if (localHit || remoteHit) {
          flagDuplicate(nextValue, row);
          return;
        }
      } else if (isDuplicateSerial(savedSerial(current), current.id)) {
        flagDuplicate(savedSerial(current), row);
        return;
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
          flagDuplicate(savedSerial(current), row);
          return;
        }
        pendingSerials.delete(current.id);
        showNotice(payload.error ?? "That cell could not be saved to the database.", true);
        paint();
        return;
      }
      pendingSerials.delete(current.id);
      showNotice(`Updated serial ${payload.record.serialNumber} in the database.`);
      await load();
      return;
    }

    const draft = item.draft;
    const key = fieldName(column);
    if (!key) return;
    const incoming = column === "date" ? scannedAtValue(value) : value.trim();
    const scanError = await columnScanError(column, incoming);
    if (scanError === "upc-scan") {
      draft.upc = incoming;
      const found = await lookupListing(incoming);
      if ("error" in found || !found.match) {
        draft.upc = "";
        showNotice(found && "error" in found ? (found.error ?? "That UPC could not be looked up.") : "No listing matches that 12-digit UPC.", true);
        paint();
        return;
      }
      applyListing(draft, found.match);
      showNotice(`That 12-digit scan is a UPC. It was placed in the UPC column for ${found.match.brand}.`);
      if (!draft.serialNumber || !draftReady(draft)) {
        paint();
        return;
      }
    } else if (scanError) {
      showNotice(scanError, true);
      paint();
      return;
    } else {
      draft[key] = incoming;
    }
    if (column === "serial" && draft.serialNumber) {
      const scanned = draft.serialNumber;
      const localHit = localDuplicates().has(serialKey(scanned));
      const remoteHit = await lookupRemoteSerial(scanned);
      if (localHit || remoteHit) {
        flagDuplicate(scanned, row);
        return;
      }
    }
    if (column === "serial" && draft.serialNumber && !draft.scannedAt) draft.scannedAt = new Date().toISOString();
    if ((column === "model" || column === "sku" || column === "upc") && draft[key]) {
      const found = await lookupListing(draft[key]);
      if ("error" in found) {
        showNotice(found.error ?? "That listing could not be looked up.", true);
        paint();
        return;
      }
      if (!found.match) {
        paint();
        showNotice("No listing matches that model, SKU, or UPC.", true);
        return;
      }
      applyListing(draft, found.match);
    }
    if (draft.serialNumber) {
      const localHit = localDuplicates().has(serialKey(draft.serialNumber));
      const remoteHit = await lookupRemoteSerial(draft.serialNumber);
      if (localHit || remoteHit) {
        flagDuplicate(draft.serialNumber, row);
        return;
      }
    }
    if (!draftReady(draft)) {
      paint();
      if (draft.serialNumber) showNotice("Enter a matching model, SKU, or UPC to save this row to the database.", true);
      return;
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
        flagDuplicate(draft.serialNumber, row);
        return;
      }
      showNotice(payload.error ?? "That row could not be saved to the database.", true);
      paint();
      return;
    }
    view.splice(row, 1);
    ensureEmptyRows();
    placedSerial = payload.record.serialNumber;
    showNotice(`Saved serial ${payload.record.serialNumber} to the database.`);
    await load();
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
    await refreshRemoteDuplicates();
    if (requestId !== loadId) return;
    paint();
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
        await saveCell(row, column, drag.value);
        copied += 1;
      }
    }
    if (copied) showNotice(`Copied ${drag.value || "the blank cell"} to ${copied} ${copied === 1 ? "cell" : "cells"}.`);
    if (active) focusCell(active.row, active.col, false);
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
      selectRow(row);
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
      focusCell(active.row, Math.min(active.col + 1, lastCol), false);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusCell(active.row, Math.max(active.col - 1, 0), false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      focusCell(Math.min(active.row + 1, lastRow), active.col, false);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusCell(Math.max(active.row - 1, 0), active.col, false);
    } else if (event.key === "Enter") {
      event.preventDefault();
      focusCell(active.row, active.col, true);
    } else if (event.key === "Tab") {
      event.preventDefault();
      focusCell(active.row, event.shiftKey ? Math.max(active.col - 1, 0) : Math.min(active.col + 1, lastCol), false);
    } else if (event.key === "Escape") {
      active = null;
      selectedRow = null;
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
      confirmText.textContent = `Delete serial ${savedSerial(item.row)} from the database?`;
    } else {
      if (!draftFilled(item.draft)) {
        showNotice("That row is already empty.");
        return;
      }
      pendingDelete = { kind: "draft", index: row };
      confirmText.textContent = "Clear this unsaved row?";
    }
    confirmBar.hidden = false;
    if (notice) notice.hidden = true;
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
  document.addEventListener("mousedown", (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target as Node)) return;
    hideMenu();
  });
  document.addEventListener("mousemove", (event) => {
    if (!fillDrag) return;
    const position = cellUnderPoint(event.clientX, event.clientY);
    if (position) markFillRange(position.row, position.col);
  });
  document.addEventListener("mouseup", (event) => {
    if (!fillDrag) return;
    const position = cellUnderPoint(event.clientX, event.clientY) ?? { row: fillDrag.row, col: fillDrag.col };
    void finishFill(position.row, position.col);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideMenu();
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
    window.clearInterval(refresh);
    hideMenu();
  };
}
