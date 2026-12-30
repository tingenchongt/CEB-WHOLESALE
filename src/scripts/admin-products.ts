type Source = { id: string; stock: number; priceUsd: string; reviewFlags: string[]; sourceCardPage: number | null };
type Audit = { adminEmail: string; field: string; previousValue: string | null; newValue: string | null; createdAt: string };
type Product = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  rawIdentifier: string | null;
  item: string | null;
  image: string;
  priceUsd: string | null;
  stockQty: number | null;
  recordedUnits: number;
  availableUnits: number;
  snapshotDate: string | null;
  inventoryUpdatedAt: string | null;
  visibility: "visible" | "archived";
  needsConfirmation: boolean;
  sources: Source[];
  audit: Audit[];
};

const inlineFields = {
  image: "Photo path",
  name: "Product name",
  brand: "Brand",
  model: "Model",
  sku: "SKU",
  upc: "UPC",
  priceUsd: "Price",
  stockQty: "Stock",
  visibility: "Status",
} as const;

type InlineField = keyof typeof inlineFields;

const PAGE = 20;

function text(value: string | number | null | undefined): string {
  return value == null || value === "" ? "—" : String(value);
}

function displayName(product: Product): string {
  const raw = product.name.trim();
  const match = raw.match(/bestbuy\.com\/product\/([^/?#]+)/i);
  if (!match?.[1]) return raw;
  return match[1]
    .split("-")
    .filter(Boolean)
    .map((part) => part.toUpperCase() === part ? part : part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatUsd(value: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

function uniqueText(values: string[]): string[] {
  return [...new Set(values.filter((value) => value !== ""))];
}

function priceText(product: Product): string {
  if (product.priceUsd != null) return formatUsd(product.priceUsd);
  const prices = uniqueText(product.sources.map((source) => source.priceUsd));
  return prices.length ? prices.map(formatUsd).join(" / ") : "—";
}

function stockText(product: Product): string {
  if (product.stockQty != null) return product.stockQty.toLocaleString("en-US");
  const quantities = uniqueText(product.sources.map((source) => String(source.stock)));
  return quantities.length ? quantities.map((value) => Number(value).toLocaleString("en-US")).join(" / ") : "—";
}

function sortPrice(product: Product): number {
  if (product.priceUsd != null) return Number(product.priceUsd);
  const first = product.sources[0]?.priceUsd;
  return first == null ? -1 : Number(first);
}

function sortQuantity(product: Product): number {
  if (product.stockQty != null) return product.stockQty;
  return product.sources[0]?.stock ?? -1;
}

function updated(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function mountAdminProducts(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
  const body = root.querySelector<HTMLTableSectionElement>("#admin-rows");
  const count = root.querySelector<HTMLElement>("#admin-count");
  const notice = root.querySelector<HTMLElement>("#admin-notice");
  const search = root.querySelector<HTMLInputElement>("#admin-search");
  const brand = root.querySelector<HTMLSelectElement>("#admin-brand");
  const category = root.querySelector<HTMLSelectElement>("#admin-category");
  const visibility = root.querySelector<HTMLSelectElement>("#admin-visibility");
  const stock = root.querySelector<HTMLSelectElement>("#admin-stock");
  const sort = root.querySelector<HTMLSelectElement>("#admin-sort");
  const prev = root.querySelector<HTMLButtonElement>("#admin-prev");
  const next = root.querySelector<HTMLButtonElement>("#admin-next");
  const pageLabel = root.querySelector<HTMLElement>("#admin-page");
  const dialog = root.querySelector<HTMLDialogElement>("#admin-dialog");
  const form = root.querySelector<HTMLFormElement>("#admin-form");
  const formError = root.querySelector<HTMLElement>("#admin-form-error");
  const save = root.querySelector<HTMLButtonElement>("#admin-save");
  const sources = root.querySelector<HTMLElement>("#admin-sources");
  const history = root.querySelector<HTMLElement>("#admin-history");
  if (!body || !count || !search || !brand || !category || !visibility || !stock || !sort || !prev || !next || !pageLabel || !dialog || !form || !save) {
    return () => {};
  }

  let products: Product[] = [];
  let page = 1;
  let editing: Product | null = null;
  let closeInline: (() => void) | undefined;
  let inlineSaving = false;

  const field = (name: string) => form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);

  const showNotice = (message: string, bad = false) => {
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = false;
    notice.dataset.tone = bad ? "bad" : "ok";
  };

  const fillFilters = () => {
    const selectedBrand = brand.value;
    const selectedCategory = category.value;
    for (const select of [brand, category]) {
      const key = select === brand ? "brand" : "category";
      const values = [...new Set(products.map((product) => product[key]))].sort((a, b) => a.localeCompare(b));
      select.replaceChildren(new Option(select === brand ? "All brands" : "All categories", ""));
      for (const value of values) select.append(new Option(value, value));
    }
    brand.value = selectedBrand;
    category.value = selectedCategory;
  };

  const filtered = () => {
    const query = search.value.trim().toLowerCase();
    let rows = products.filter((product) => {
      const haystack = [product.name, displayName(product), product.model, product.sku, product.upc].filter(Boolean).join(" ").toLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (brand.value && product.brand !== brand.value) return false;
      if (category.value && product.category !== category.value) return false;
      if (visibility.value && product.visibility !== visibility.value) return false;
      if (stock.value === "needs" && !product.needsConfirmation) return false;
      if (stock.value === "in" && !(product.stockQty != null && product.stockQty > 0)) return false;
      if (stock.value === "out" && product.stockQty !== 0) return false;
      return true;
    });
    const direction = sort.value.endsWith("-desc") ? -1 : 1;
    const key = sort.value.replace(/-asc|-desc/, "");
    rows = [...rows].sort((a, b) => {
      if (key === "name") return displayName(a).localeCompare(displayName(b)) * direction;
      if (key === "price") return (sortPrice(a) - sortPrice(b)) * direction;
      if (key === "quantity") return (sortQuantity(a) - sortQuantity(b)) * direction;
      const left = a.inventoryUpdatedAt ?? "";
      const right = b.inventoryUpdatedAt ?? "";
      return left.localeCompare(right) * direction;
    });
    return rows;
  };

  const makeEditable = (cell: HTMLTableCellElement, product: Product, key: InlineField) => {
    const label = inlineFields[key];
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "inventory-cell-edit";
    trigger.dataset.field = key;
    trigger.title = `Edit ${label.toLowerCase()}`;
    const currentText = cell.textContent?.trim();
    trigger.setAttribute("aria-label", currentText
      ? `Edit ${label.toLowerCase()}: ${currentText}`
      : `Edit ${label.toLowerCase()} for ${displayName(product)}`);
    trigger.append(...cell.childNodes);
    cell.append(trigger);

    trigger.addEventListener("click", () => {
      if (inlineSaving) return;
      closeInline?.();

      const editor = document.createElement("form");
      editor.className = "inventory-inline-editor";
      const input = key === "visibility"
        ? document.createElement("select")
        : document.createElement("input");
      if (input instanceof HTMLSelectElement) {
        input.append(new Option("Visible", "visible"), new Option("Archived", "archived"));
      } else {
        input.type = "text";
        input.autocomplete = "off";
        if (key === "priceUsd") input.inputMode = "decimal";
        if (key === "stockQty") input.inputMode = "numeric";
      }
      const initial = String(product[key] ?? "");
      input.value = initial;
      if (input instanceof HTMLInputElement && !initial && (key === "priceUsd" || key === "stockQty") && currentText) {
        input.placeholder = currentText;
      }
      input.setAttribute("aria-label", label);
      const feedback = document.createElement("span");
      feedback.className = "inventory-inline-error";
      feedback.setAttribute("role", "alert");
      input.addEventListener("input", () => { feedback.textContent = ""; });

      const apply = document.createElement("button");
      apply.type = "submit";
      apply.textContent = "✓";
      apply.title = apply.ariaLabel = `Apply ${label.toLowerCase()}`;

      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "×";
      cancel.title = cancel.ariaLabel = "Cancel edit";

      const dismiss = () => {
        editor.remove();
        trigger.hidden = false;
        closeInline = undefined;
      };
      const cancelEdit = () => {
        dismiss();
        trigger.focus({ preventScroll: true });
      };
      closeInline = dismiss;
      cancel.addEventListener("click", cancelEdit);
      editor.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || inlineSaving) return;
        event.preventDefault();
        cancelEdit();
      });

      editor.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (inlineSaving) return;
        const value = input.value.trim();
        if (value === initial) {
          cancelEdit();
          return;
        }
        if (key === "visibility" && value === "archived" && !window.confirm("Archive this product? You can restore it later.")) return;
        inlineSaving = true;
        for (const control of [input, apply, cancel]) control.disabled = true;
        try {
          await persist(product, { [key]: value });
          fillFilters();
          showNotice(`${label} saved.`);
          const restoreFocus = editor.isConnected;
          render();
          if (restoreFocus) {
            body.querySelector<HTMLButtonElement>(`[data-product-id="${CSS.escape(product.id)}"] [data-field="${key}"]`)?.focus({ preventScroll: true });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "The product could not be saved.";
          showNotice(message, true);
          feedback.textContent = message;
        } finally {
          inlineSaving = false;
          for (const control of [input, apply, cancel]) control.disabled = false;
          if (editor.isConnected) input.focus({ preventScroll: true });
        }
      });

      editor.append(input, apply, cancel, feedback);
      trigger.hidden = true;
      cell.append(editor);
      input.focus({ preventScroll: true });
      if (input instanceof HTMLInputElement) input.select();
    });
  };

  const render = () => {
    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE));
    page = Math.min(page, pages);
    const start = (page - 1) * PAGE;
    const slice = rows.slice(start, start + PAGE);
    closeInline?.();
    body.replaceChildren();
    for (const product of slice) {
      const tr = document.createElement("tr");
      tr.dataset.productId = product.id;
      const thumb = document.createElement("td");
      thumb.className = "admin-photo";
      const img = document.createElement("img");
      img.src = product.image;
      img.alt = "";
      img.width = 56;
      img.height = 56;
      thumb.append(img);
      makeEditable(thumb, product, "image");
      tr.append(thumb);

      const nameCell = document.createElement("td");
      nameCell.className = "admin-product";
      const name = document.createElement("strong");
      name.textContent = displayName(product);
      const id = document.createElement("span");
      id.textContent = product.id;
      nameCell.append(name);
      makeEditable(nameCell, product, "name");
      nameCell.append(id);
      tr.append(nameCell);

      const values: Array<[string, string, InlineField]> = [
        ["admin-brand", product.brand, "brand"],
        ["admin-model", text(product.model), "model"],
        ["admin-sku", text(product.sku), "sku"],
        ["admin-upc", text(product.upc), "upc"],
        ["admin-num", priceText(product), "priceUsd"],
        ["admin-num", stockText(product), "stockQty"],
      ];
      for (const [className, value, key] of values) {
        const td = document.createElement("td");
        td.className = className;
        td.textContent = value;
        makeEditable(td, product, key);
        tr.append(td);
      }

      const units = document.createElement("td");
      units.className = "admin-units";
      const available = document.createElement("strong");
      available.textContent = `${(product.availableUnits ?? 0).toLocaleString("en-US")} available`;
      const recorded = document.createElement("span");
      recorded.textContent = `${(product.recordedUnits ?? 0).toLocaleString("en-US")} recorded`;
      units.append(available, recorded);
      tr.append(units);

      const updatedCell = document.createElement("td");
      updatedCell.className = "admin-updated";
      const confirmed = document.createElement("div");
      confirmed.textContent = updated(product.inventoryUpdatedAt);
      updatedCell.append(confirmed);
      if (product.snapshotDate) {
        const snapshot = document.createElement("div");
        snapshot.className = "admin-snapshot";
        snapshot.textContent = product.snapshotDate;
        updatedCell.append(snapshot);
      }
      tr.append(updatedCell);

      const status = document.createElement("td");
      status.className = "admin-status";
      const badge = document.createElement("span");
      badge.dataset.state = product.visibility;
      badge.textContent = product.visibility === "archived" ? "Archived" : "Visible";
      status.append(badge);
      makeEditable(status, product, "visibility");
      tr.append(status);

      const actions = document.createElement("td");
      actions.className = "admin-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => openEditor(product));
      const archive = document.createElement("button");
      archive.type = "button";
      archive.textContent = product.visibility === "archived" ? "Unarchive" : "Archive";
      archive.addEventListener("click", () => toggleArchive(product));
      actions.append(edit, archive);
      tr.append(actions);
      body.append(tr);
    }
    const noun = rows.length === 1 ? "product" : "products";
    const from = rows.length === 0 ? 0 : start + 1;
    const to = Math.min(start + PAGE, rows.length);
    count.textContent = rows.length ? `${rows.length} ${noun} · Showing ${from}–${to}` : `0 ${noun}`;
    pageLabel.textContent = `Page ${page} of ${pages}`;
    prev.disabled = page === 1;
    next.disabled = page === pages;
  };

  const openEditor = (product: Product | null) => {
    if (inlineSaving) return;
    closeInline?.();
    editing = product;
    form.reset();
    const title = form.querySelector("h2");
    if (title) title.textContent = product ? "Edit product" : "Add product";
    const values: Record<string, string> = {
      name: product?.name ?? "",
      brand: product?.brand ?? "",
      category: product?.category ?? "",
      model: product?.model ?? "",
      sku: product?.sku ?? "",
      upc: product?.upc ?? "",
      item: product?.item ?? "",
      image: product?.image ?? "",
      priceUsd: product?.priceUsd ?? (product && uniqueText(product.sources.map((source) => source.priceUsd)).length === 1 ? product.sources[0]?.priceUsd ?? "" : ""),
      stockQty: product?.stockQty == null
        ? (product && uniqueText(product.sources.map((source) => String(source.stock))).length === 1 ? String(product.sources[0]?.stock ?? "") : "")
        : String(product.stockQty),
      visibility: product?.visibility ?? "visible",
    };
    for (const [name, value] of Object.entries(values)) {
      const input = field(name);
      if (input) input.value = value;
    }
    if (sources) {
      sources.replaceChildren();
      const heading = document.createElement("p");
      heading.textContent = product?.snapshotDate
        ? `Source snapshot ${product.snapshotDate}. The table shows these prices and quantities. Saving stores them as the current inventory.`
        : "No source snapshot is attached to this product.";
      sources.append(heading);
      for (const source of product?.sources ?? []) {
        const line = document.createElement("p");
        line.textContent = `${source.id}: snapshot stock ${source.stock.toLocaleString("en-US")}, snapshot price $${source.priceUsd}${source.reviewFlags.length ? `. ${source.reviewFlags.join(" ")}` : ""}`;
        sources.append(line);
      }
      if (product?.rawIdentifier) {
        const raw = document.createElement("p");
        raw.textContent = `Unlabeled identifier: ${product.rawIdentifier}`;
        sources.append(raw);
      }
    }
    if (history) {
      history.replaceChildren();
      const heading = document.createElement("p");
      heading.textContent = "Price and stock changes";
      history.append(heading);
      if (!product?.audit.length) {
        const empty = document.createElement("p");
        empty.textContent = "No confirmed changes yet.";
        history.append(empty);
      }
      for (const entry of product?.audit ?? []) {
        const line = document.createElement("p");
        line.textContent = `${updated(entry.createdAt)} · ${entry.adminEmail} changed ${entry.field} from ${entry.previousValue ?? "unset"} to ${entry.newValue ?? "unset"}`;
        history.append(line);
      }
    }
    if (formError) formError.hidden = true;
    const contentPanel = root.querySelector<HTMLElement>("#admin-content");
    const matchLine = root.querySelector<HTMLElement>("#admin-match");
    if (contentPanel) contentPanel.hidden = !product;
    const description = field("contentDescription");
    const publish = field("contentPublish");
    if (description) description.value = "";
    if (publish) publish.value = "draft";
    if (product && matchLine) {
      matchLine.textContent = "Loading catalog content…";
      void fetch(`/api/admin/products/${encodeURIComponent(product.id)}/content/`, { headers: { Accept: "application/json" } })
        .then((response) => response.json())
        .then((payload: { content?: { description: string; matchStatus: string; publishStatus: string; sourceUrl: string | null; specs: { label: string; value: string }[] } }) => {
          const content = payload.content;
          if (!content || editing?.id !== product.id) return;
          if (description) description.value = content.description;
          if (publish) publish.value = content.publishStatus;
          const specText = content.specs.length ? content.specs.map((spec) => `${spec.label}: ${spec.value}`).join(" · ") : "No verified specifications stored.";
          matchLine.textContent = `Match: ${content.matchStatus}. ${content.sourceUrl ? `Source saved. ` : ""}${specText}`;
        })
        .catch(() => {
          if (editing?.id === product.id) matchLine.textContent = "Catalog content could not be loaded.";
        });
    }
    dialog.showModal();
  };

  const persist = async (product: Product, body: Record<string, unknown>) => {
    const response = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}/`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ...body, csrf }),
    });
    const payload = await response.json() as { error?: string; product?: Product };
    if (!response.ok || !payload.product) throw new Error(payload.error || "The product could not be saved.");
    products = products.map((item) => item.id === payload.product?.id ? payload.product : item);
    return payload.product;
  };

  const toggleArchive = async (product: Product) => {
    if (inlineSaving) return;
    const nextVisibility = product.visibility === "archived" ? "visible" : "archived";
    if (nextVisibility === "archived" && !window.confirm("Archive this product? You can restore it later.")) return;
    try {
      await persist(product, { visibility: nextVisibility });
      showNotice(nextVisibility === "archived" ? "Product archived." : "Product restored.");
      render();
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "The product could not be saved.", true);
    }
  };

  root.querySelector("#admin-content-save")?.addEventListener("click", async () => {
    if (!editing) return;
    const description = field("contentDescription")?.value ?? "";
    const publishStatus = field("contentPublish")?.value ?? "draft";
    const response = await fetch(`/api/admin/products/${encodeURIComponent(editing.id)}/content/`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ csrf, description, publishStatus }),
    });
    const payload = await response.json() as { error?: string };
    showNotice(response.ok ? "Catalog content saved." : payload.error || "The catalog content could not be saved.", !response.ok);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (formError) formError.hidden = true;
    save.disabled = true;
    save.textContent = "Saving…";
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      if (editing) {
        await persist(editing, data);
        showNotice("Product saved.");
      } else {
        const response = await fetch("/api/admin/products/", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ ...data, csrf }),
        });
        const payload = await response.json() as { error?: string; product?: Product };
        if (!response.ok || !payload.product) throw new Error(payload.error || "The product could not be saved.");
        products = [...products, payload.product];
        fillFilters();
        showNotice("Product added.");
      }
      dialog.close();
      render();
    } catch (error) {
      if (formError) {
        formError.textContent = error instanceof Error ? error.message : "The product could not be saved.";
        formError.hidden = false;
      }
    }
    save.disabled = false;
    save.textContent = "Save";
  });

  root.querySelector<HTMLInputElement>("#admin-file")?.addEventListener("change", async (event) => {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const data = new FormData();
    data.set("csrf", csrf);
    data.set("file", file);
    const response = await fetch("/api/admin/upload/", { method: "POST", credentials: "same-origin", body: data });
    const payload = await response.json() as { image?: string; error?: string };
    const image = field("image");
    if (!response.ok || !payload.image || !image) {
      if (formError) {
        formError.textContent = payload.error || "The image could not be uploaded.";
        formError.hidden = false;
      }
      return;
    }
    image.value = payload.image;
  });
  root.querySelector("#admin-add")?.addEventListener("click", () => openEditor(null));
  root.querySelector("#admin-cancel")?.addEventListener("click", () => dialog.close());
  for (const control of [search, brand, category, visibility, stock, sort]) {
    control.addEventListener(control === search ? "input" : "change", () => {
      page = 1;
      render();
    });
  }
  prev.addEventListener("click", () => { page -= 1; render(); });
  next.addEventListener("click", () => { page += 1; render(); });

  const load = async () => {
    const response = await fetch("/api/admin/products/", { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (response.status === 401) {
      window.location.assign("/admin-login/");
      return;
    }
    const payload = await response.json() as { products?: Product[]; error?: string };
    if (!response.ok || !payload.products) {
      showNotice(payload.error || "The inventory could not be loaded.", true);
      return;
    }
    products = payload.products;
    fillFilters();
    render();
  };
  void load();
  return () => {};
}
