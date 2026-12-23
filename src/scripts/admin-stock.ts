type Listing = {
  id: string;
  name: string;
  brand: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  stockQty: number | null;
  visibility: "visible" | "archived";
  recordedUnits: number;
  availableUnits: number;
};

type RecordRow = {
  id: string;
  productId: string;
  serialNumber: string;
  status: string;
  warehouse: string | null;
  salesOrderReference: string | null;
  name: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  listingStock: number | null;
  createdAt: string;
};

type EventRow = {
  eventType: string;
  previousStatus: string | null;
  newStatus: string | null;
  actorReference: string;
  notes: string | null;
  createdAt: string;
};

function text(value: string | number | null | undefined): string {
  return value == null || value === "" ? "—" : String(value);
}

function when(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function mountAdminStock(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  const search = root.querySelector<HTMLInputElement>("#stock-search");
  const notice = root.querySelector<HTMLElement>("#stock-notice");
  const listingCount = root.querySelector<HTMLElement>("#stock-listing-count");
  const listingBody = root.querySelector<HTMLTableSectionElement>("#stock-listings");
  const count = root.querySelector<HTMLElement>("#stock-count");
  const body = root.querySelector<HTMLTableSectionElement>("#stock-rows");
  const dialog = root.querySelector<HTMLDialogElement>("#stock-dialog");
  const form = root.querySelector<HTMLFormElement>("#stock-form");
  const formError = root.querySelector<HTMLElement>("#stock-form-error");
  const listingLabel = root.querySelector<HTMLElement>("#stock-listing-label");
  const detail = root.querySelector<HTMLDialogElement>("#stock-detail");
  const statusForm = root.querySelector<HTMLFormElement>("#stock-status-form");
  const detailBody = root.querySelector<HTMLElement>("#stock-detail-body");
  const history = root.querySelector<HTMLElement>("#stock-history");
  const detailError = root.querySelector<HTMLElement>("#stock-detail-error");
  if (!search || !listingCount || !listingBody || !count || !body || !dialog || !form || !listingLabel || !detail || !statusForm || !detailBody || !history) {
    return () => {};
  }

  let selected: Listing | null = null;
  let openUnit: RecordRow | null = null;
  let timer = 0;

  const showNotice = (message: string, bad = false) => {
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = false;
    notice.dataset.tone = bad ? "bad" : "ok";
  };

  const cell = (value: string) => {
    const td = document.createElement("td");
    td.textContent = value;
    return td;
  };

  const openRecorder = (listing: Listing | null) => {
    selected = listing;
    form.reset();
    const productId = form.querySelector<HTMLInputElement>('[name="productId"]');
    if (productId) productId.value = listing?.id ?? "";
    listingLabel.textContent = listing
      ? `${listing.name} · ${listing.id} · SKU ${text(listing.sku)} · UPC ${text(listing.upc)}`
      : "Search for a listing, then choose Record.";
    if (formError) formError.hidden = true;
    dialog.showModal();
    form.querySelector<HTMLInputElement>('[name="serialNumber"]')?.focus();
  };

  const renderListings = (listings: Listing[]) => {
    listingBody.replaceChildren();
    const query = search.value.trim();
    if (query.length < 2) {
      listingCount.textContent = "Type at least 2 characters to find a listing.";
      return;
    }
    listingCount.textContent = listings.length === 1 ? "1 matching listing" : `${listings.length} matching listings`;
    for (const listing of listings) {
      const tr = document.createElement("tr");
      tr.append(
        cell(listing.name),
        cell(listing.id),
        cell(listing.brand),
        cell(text(listing.model)),
        cell(text(listing.sku)),
        cell(text(listing.upc)),
        cell(listing.stockQty == null ? "—" : listing.stockQty.toLocaleString("en-US")),
        cell(`${listing.availableUnits.toLocaleString("en-US")} available / ${listing.recordedUnits.toLocaleString("en-US")} recorded`),
        cell(listing.visibility === "archived" ? "Archived" : "Visible"),
      );
      const actions = document.createElement("td");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Record";
      button.addEventListener("click", () => openRecorder(listing));
      actions.append(button);
      tr.append(actions);
      listingBody.append(tr);
    }
  };

  const renderRecords = (records: RecordRow[]) => {
    body.replaceChildren();
    for (const record of records) {
      const tr = document.createElement("tr");
      tr.append(
        cell(record.serialNumber),
        cell(record.name),
        cell(record.productId),
        cell(text(record.model)),
        cell(text(record.sku)),
        cell(text(record.upc)),
        cell(record.status),
        cell(text(record.warehouse)),
        cell(record.listingStock == null ? "—" : record.listingStock.toLocaleString("en-US")),
        cell(when(record.createdAt)),
      );
      const actions = document.createElement("td");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Open";
      button.addEventListener("click", () => openDetail(record));
      actions.append(button);
      tr.append(actions);
      body.append(tr);
    }
    count.textContent = records.length === 1 ? "1 recorded unit" : `${records.length} recorded units`;
  };

  const load = async () => {
    const query = search.value.trim();
    const response = await fetch(`/api/admin/stock/?q=${encodeURIComponent(query)}`, { headers: { accept: "application/json" } });
    if (!response.ok) {
      showNotice("Stock records could not be loaded.", true);
      return;
    }
    const payload = await response.json() as { records?: RecordRow[]; listings?: Listing[] };
    renderListings(payload.listings ?? []);
    renderRecords(payload.records ?? []);
  };

  const openDetail = async (record: RecordRow) => {
    openUnit = record;
    if (detailError) detailError.hidden = true;
    statusForm.reset();
    const response = await fetch(`/api/admin/stock/${encodeURIComponent(record.id)}/`, { headers: { accept: "application/json" } });
    if (!response.ok) {
      showNotice("That unit record could not be opened.", true);
      return;
    }
    const payload = await response.json() as { record: RecordRow; events: EventRow[] };
    const current = payload.record;
    openUnit = current;
    detailBody.replaceChildren();
    for (const line of [
      `Serial ${current.serialNumber}`,
      `${current.name} · ${current.productId}`,
      `Model ${text(current.model)} · SKU ${text(current.sku)} · UPC ${text(current.upc)}`,
      `Listing stock ${current.listingStock == null ? "—" : current.listingStock}`,
    ]) {
      const p = document.createElement("p");
      p.textContent = line;
      detailBody.append(p);
    }
    const status = statusForm.querySelector<HTMLSelectElement>('[name="status"]');
    const sales = statusForm.querySelector<HTMLInputElement>('[name="salesOrderReference"]');
    if (status) status.value = current.status;
    if (sales) sales.value = current.salesOrderReference ?? "";
    history.replaceChildren();
    const heading = document.createElement("p");
    heading.textContent = "History";
    history.append(heading);
    for (const event of payload.events) {
      const p = document.createElement("p");
      const change = event.previousStatus ? `${event.previousStatus} → ${event.newStatus ?? "—"}` : (event.newStatus ?? event.eventType);
      p.textContent = `${when(event.createdAt)} · ${event.actorReference} · ${change}${event.notes ? ` · ${event.notes}` : ""}`;
      history.append(p);
    }
    detail.showModal();
  };

  search.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { void load(); }, 180);
  });
  root.querySelector("#stock-record")?.addEventListener("click", () => openRecorder(selected));
  root.querySelector("#stock-cancel")?.addEventListener("click", () => dialog.close());
  root.querySelector("#stock-detail-cancel")?.addEventListener("click", () => detail.close());

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (formError) formError.hidden = true;
    const data = new FormData(form);
    const response = await fetch("/api/admin/stock/", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        csrf,
        productId: String(data.get("productId") ?? ""),
        serialNumber: String(data.get("serialNumber") ?? ""),
        warehouse: String(data.get("warehouse") ?? ""),
        binLocation: String(data.get("binLocation") ?? ""),
        condition: String(data.get("condition") ?? ""),
        supplierReference: String(data.get("supplierReference") ?? ""),
        purchaseOrderReference: String(data.get("purchaseOrderReference") ?? ""),
        notes: String(data.get("notes") ?? ""),
      }),
    });
    const payload = await response.json() as { error?: string; record?: RecordRow };
    if (!response.ok || !payload.record) {
      if (formError) {
        formError.hidden = false;
        formError.textContent = payload.error ?? "The unit could not be recorded.";
      }
      return;
    }
    dialog.close();
    showNotice(`Recorded serial ${payload.record.serialNumber} on ${payload.record.productId}.`);
    await load();
  });

  statusForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!openUnit) return;
    if (detailError) detailError.hidden = true;
    const data = new FormData(statusForm);
    const response = await fetch(`/api/admin/stock/${encodeURIComponent(openUnit.id)}/`, {
      method: "PATCH",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        csrf,
        status: String(data.get("status") ?? ""),
        salesOrderReference: String(data.get("salesOrderReference") ?? ""),
        notes: String(data.get("notes") ?? ""),
      }),
    });
    const payload = await response.json() as { error?: string };
    if (!response.ok) {
      if (detailError) {
        detailError.hidden = false;
        detailError.textContent = payload.error ?? "The unit could not be updated.";
      }
      return;
    }
    detail.close();
    showNotice(`Updated serial ${openUnit.serialNumber}.`);
    await load();
  });

  void load();
  return () => window.clearTimeout(timer);
}
