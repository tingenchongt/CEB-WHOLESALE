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
};

type Listing = { id: string; name: string; brand: string; model: string | null; sku: string | null };

const FIELDS = ["status", "model", "brand", "cost", "date", "scanner", "vendor", "sku", "upc"] as const;

function text(value: string | null | undefined): string {
  return value == null || value === "" ? "" : value;
}

function money(cents: number | null): string {
  if (cents == null) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function scanDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric", year: "numeric" }).format(date);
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
  const dialog = root.querySelector<HTMLDialogElement>("#serial-dialog");
  const form = root.querySelector<HTMLFormElement>("#serial-form");
  const formError = root.querySelector<HTMLElement>("#serial-form-error");
  const listingSearch = root.querySelector<HTMLInputElement>("#serial-listing-search");
  const listingMatches = root.querySelector<HTMLElement>("#serial-listing-matches");
  if (!viewList || !search || !status || !sort || !body || !count || !cost || !pageLabel || !prev || !next || !dialog || !form || !listingSearch || !listingMatches) {
    return () => {};
  }

  let brand = "";
  let page = 1;
  let pages = 1;
  let editing: SerialRow | null = null;
  let timer = 0;

  const showNotice = (message: string, bad = false) => {
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = false;
    notice.dataset.tone = bad ? "bad" : "ok";
  };

  const applyFields = () => {
    for (const field of FIELDS) {
      const shown = root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)?.checked ?? true;
      root.querySelectorAll<HTMLElement>(`[data-field="${field}"]`).forEach((node) => {
        if (node instanceof HTMLInputElement) return;
        node.hidden = !shown;
      });
    }
  };

  const renderViews = (views: Array<{ brand: string; count: number }>) => {
    viewList.replaceChildren();
    for (const view of views) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${view.brand} (${view.count})`;
      if (brand === view.brand) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => {
        brand = view.brand;
        page = 1;
        root.querySelector('.serial-views > button')?.removeAttribute("aria-current");
        void load();
      });
      viewList.append(button);
    }
    const all = root.querySelector<HTMLButtonElement>('.serial-views > button');
    if (all) {
      if (brand === "") all.setAttribute("aria-current", "page");
      else all.removeAttribute("aria-current");
    }
  };

  const renderRows = (rows: SerialRow[]) => {
    body.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement("tr");
      const values: Array<[string | null, string]> = [
        [null, row.serialNumber],
        ["status", row.status],
        ["model", text(row.model)],
        ["brand", row.brand],
        ["cost", money(row.costCents)],
        ["date", scanDate(row.receivedAt ?? row.createdAt)],
        ["scanner", text(row.scanner)],
        ["vendor", text(row.supplierReference)],
        ["sku", text(row.sku)],
        ["upc", text(row.upc)],
      ];
      for (const [field, value] of values) {
        const td = document.createElement("td");
        if (field) td.dataset.field = field;
        td.textContent = value;
        tr.append(td);
      }
      tr.addEventListener("click", () => openForm(row));
      body.append(tr);
    }
    applyFields();
  };

  const load = async () => {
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
    if (!response.ok) {
      showNotice("Serial numbers could not be loaded.", true);
      return;
    }
    const payload = await response.json() as {
      rows?: SerialRow[];
      total?: number;
      costCents?: number;
      page?: number;
      pageSize?: number;
      views?: Array<{ brand: string; count: number }>;
    };
    const total = payload.total ?? 0;
    const pageSize = payload.pageSize ?? 100;
    pages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, pages);
    renderViews(payload.views ?? []);
    renderRows(payload.rows ?? []);
    count.textContent = `${total.toLocaleString("en-US")} devices`;
    cost.textContent = money(payload.costCents ?? 0);
    pageLabel.textContent = `Page ${page} of ${pages}`;
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
  };

  const openForm = (row: SerialRow | null) => {
    editing = row;
    form.reset();
    const title = root.querySelector("#serial-form-title");
    if (title) title.textContent = row ? "Edit serial" : "Add serial";
    const set = (name: string, value: string) => {
      const input = form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
      if (input) input.value = value;
    };
    set("id", row?.id ?? "");
    set("productId", row?.productId ?? "");
    set("serialNumber", row?.serialNumber ?? "");
    set("status", row?.status ?? "available");
    set("model", row?.model ?? "");
    set("brand", row?.brand ?? "");
    set("costUsd", row?.costCents == null ? "" : (row.costCents / 100).toFixed(2));
    set("scannedAt", (row?.receivedAt ?? "").slice(0, 10));
    set("scanner", row?.scanner ?? "");
    set("supplierReference", row?.supplierReference ?? "");
    const serialInput = form.querySelector<HTMLInputElement>('[name="serialNumber"]');
    if (serialInput) serialInput.readOnly = Boolean(row);
    listingSearch.value = "";
    listingMatches.replaceChildren();
    if (formError) formError.hidden = true;
    dialog.showModal();
  };

  const findListings = async () => {
    const query = listingSearch.value.trim();
    listingMatches.replaceChildren();
    if (query.length < 2) return;
    const response = await fetch(`/api/admin/stock/?q=${encodeURIComponent(query)}`, { headers: { accept: "application/json" } });
    if (!response.ok) return;
    const payload = await response.json() as { listings?: Listing[] };
    for (const listing of payload.listings ?? []) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${listing.name} · ${listing.id} · ${listing.model ?? "no model"}`;
      button.addEventListener("click", () => {
        const productId = form.querySelector<HTMLInputElement>('[name="productId"]');
        const model = form.querySelector<HTMLInputElement>('[name="model"]');
        const brandInput = form.querySelector<HTMLInputElement>('[name="brand"]');
        if (productId) productId.value = listing.id;
        if (model) model.value = listing.model ?? "";
        if (brandInput) brandInput.value = listing.brand;
        listingMatches.replaceChildren();
      });
      listingMatches.append(button);
    }
  };

  root.querySelector('.serial-views > button')?.addEventListener("click", () => {
    brand = "";
    page = 1;
    void load();
  });
  search.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { page = 1; void load(); }, 180);
  });
  status.addEventListener("change", () => { page = 1; void load(); });
  sort.addEventListener("change", () => { page = 1; void load(); });
  prev.addEventListener("click", () => { page -= 1; void load(); });
  next.addEventListener("click", () => { page += 1; void load(); });
  root.querySelector("#serial-add")?.addEventListener("click", () => openForm(null));
  root.querySelector("#serial-cancel")?.addEventListener("click", () => dialog.close());
  listingSearch.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { void findListings(); }, 180);
  });
  root.querySelectorAll<HTMLInputElement>("input[data-field]").forEach((input) => {
    input.addEventListener("change", applyFields);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (formError) formError.hidden = true;
    const data = new FormData(form);
    const id = String(data.get("id") ?? "");
    const payload = {
      csrf,
      productId: String(data.get("productId") ?? ""),
      serialNumber: String(data.get("serialNumber") ?? ""),
      status: String(data.get("status") ?? ""),
      model: String(data.get("model") ?? ""),
      brand: String(data.get("brand") ?? ""),
      costUsd: String(data.get("costUsd") ?? ""),
      scannedAt: String(data.get("scannedAt") ?? ""),
      scanner: String(data.get("scanner") ?? ""),
      supplierReference: String(data.get("supplierReference") ?? ""),
    };
    const response = await fetch(id ? `/api/admin/stock/${encodeURIComponent(id)}/` : "/api/admin/stock/", {
      method: id ? "PATCH" : "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      if (formError) {
        formError.hidden = false;
        formError.textContent = result.error ?? "The serial could not be saved.";
      }
      return;
    }
    dialog.close();
    showNotice(id ? `Updated serial ${payload.serialNumber}.` : `Saved serial ${payload.serialNumber}.`);
    await load();
  });

  void load();
  return () => window.clearTimeout(timer);
}
