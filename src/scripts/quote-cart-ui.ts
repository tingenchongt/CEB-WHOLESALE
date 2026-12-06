import { addLine, CART_EVENT, normalizeQuantity, readCart, removeLine, setLineQuantity, writeCart, cartTotals, type CartLine } from "./quote-cart";

type PublicCard = {
  id: string;
  name: string;
  brand: string;
  category: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  image: string;
};

let catalogPromise: Promise<PublicCard[]> | undefined;
let opener: HTMLElement | null = null;

export function loadPublicCatalog(): Promise<PublicCard[]> {
  catalogPromise ??= fetch("/api/products/", { headers: { Accept: "application/json" } })
    .then((response) => response.json())
    .then((payload: { products?: PublicCard[] }) => Array.isArray(payload.products) ? payload.products : []);
  return catalogPromise;
}

export function mountQuoteCart(): void {
  const root = document.querySelector<HTMLElement>("[data-quote-drawer]");
  const openers = document.querySelectorAll<HTMLElement>("[data-quote-cart-open]");
  if (!root || root.dataset.ready === "true") {
    refreshBadge();
    return;
  }
  root.dataset.ready = "true";
  ensureToast();
  openers.forEach((button) => button.addEventListener("click", () => openDrawer(button)));
  root.querySelectorAll("[data-quote-cart-close]").forEach((button) => button.addEventListener("click", closeDrawer));
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDrawer();
    }
    if (event.key === "Tab") trap(root, event);
  });
  root.addEventListener("click", onDrawerClick);
  root.addEventListener("change", onDrawerChange);
  document.addEventListener("click", onAddClick);
  window.addEventListener(CART_EVENT, () => {
    refreshBadge();
    if (!root.hidden) void renderDrawer();
  });
  refreshBadge();
  void renderDrawer();
}

function refreshBadge() {
  const count = readCart().length;
  document.querySelectorAll<HTMLElement>("[data-quote-cart-count]").forEach((badge) => {
    badge.hidden = false;
    badge.textContent = String(count);
  });
  document.querySelectorAll<HTMLElement>("[data-quote-cart-open]").forEach((button) => {
    button.setAttribute("aria-label", count === 0 ? "Quote cart" : `Quote cart, ${count} products`);
  });
}

async function renderDrawer() {
  const body = document.querySelector<HTMLElement>("[data-quote-drawer-body]");
  const totals = document.querySelector<HTMLElement>("[data-quote-drawer-totals]");
  if (!body || !totals) return;
  const lines = readCart();
  const catalog = await loadPublicCatalog().catch(() => [] as PublicCard[]);
  const byId = new Map(catalog.map((product) => [product.id, product]));
  if (!lines.length) {
    body.innerHTML = `<p class="ceb-cart__empty">Your quote list is empty. Add products from the catalog.</p>`;
  } else {
    body.innerHTML = lines.map((line) => lineMarkup(line, byId.get(line.id))).join("");
  }
  const summary = cartTotals(lines);
  totals.textContent = `${summary.products} ${summary.products === 1 ? "product" : "products"} · ${summary.units.toLocaleString("en-US")} ${summary.units === 1 ? "unit" : "units"}`;
}

function lineMarkup(line: CartLine, product: PublicCard | undefined): string {
  const name = product?.name ?? "Selected product";
  const model = product?.model ? escapeHtml(product.model) : "Model unavailable";
  const image = product?.image ? `<img src="${escapeHtml(product.image)}" alt="" />` : "";
  const missing = product ? "" : `<p class="ceb-cart__missing">This product is no longer listed.</p>`;
  return `<article class="ceb-cart__line">
    <div class="ceb-cart__photo">${image}</div>
    <div>
      <h3>${escapeHtml(name)}</h3>
      <p>Model: ${model}</p>
      ${missing}
      <label>Quantity <input data-quote-line-qty="${escapeHtml(line.id)}" inputmode="numeric" value="${line.quantity}" /></label>
      <button type="button" data-quote-remove="${escapeHtml(line.id)}">Remove</button>
    </div>
  </article>`;
}

function onDrawerClick(event: Event) {
  const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-quote-remove]");
  if (!button) return;
  writeCart(removeLine(readCart(), button.dataset.quoteRemove ?? ""));
  toast("Removed from your quote.");
}

function onDrawerChange(event: Event) {
  const input = event.target as HTMLInputElement | null;
  if (!input?.dataset.quoteLineQty) return;
  const quantity = normalizeQuantity(input.value);
  if (quantity == null) {
    toast("Enter a whole number of at least 1, or remove the product.");
    input.value = String(readCart().find((line) => line.id === input.dataset.quoteLineQty)?.quantity ?? 1);
    return;
  }
  writeCart(setLineQuantity(readCart(), input.dataset.quoteLineQty, quantity));
}

async function addFromControl(control: HTMLElement, id: string): Promise<{ name: string; quantity: number; merged: boolean } | null> {
  const quantity = readQuantity(control);
  if (quantity == null) {
    toast("Enter a whole number of at least 1.");
    return null;
  }
  const result = addLine(readCart(), id, quantity);
  if (!result.quantity) {
    toast("Your quote list is full. Remove a product before adding another.");
    return null;
  }
  writeCart(result.lines);
  const catalog = await loadPublicCatalog().catch(() => [] as PublicCard[]);
  const name = catalog.find((product) => product.id === id)?.name ?? "This product";
  return { name, quantity: result.quantity, merged: result.merged };
}

async function onAddClick(event: Event) {
  const target = event.target as Element | null;
  const openQuote = target?.closest<HTMLButtonElement>("[data-quote-open]");
  if (openQuote) {
    event.preventDefault();
    const saved = await addFromControl(openQuote, openQuote.dataset.quoteOpen ?? "");
    if (!saved) return;
    toast(saved.merged ? `${saved.name} is now ${saved.quantity.toLocaleString("en-US")} units in your quote.` : `Added ${saved.name}. Quantity: ${saved.quantity.toLocaleString("en-US")}.`);
    window.location.assign("/quote/");
    return;
  }
  const add = target?.closest<HTMLButtonElement>("[data-quote-add]");
  if (add) {
    event.preventDefault();
    const saved = await addFromControl(add, add.dataset.quoteAdd ?? "");
    if (!saved) return;
    toast(saved.merged ? `${saved.name} is now ${saved.quantity.toLocaleString("en-US")} units in your quote.` : `Added ${saved.name}. Quantity: ${saved.quantity.toLocaleString("en-US")}.`);
    return;
  }
  const search = target?.closest<HTMLButtonElement>("[data-quote-search]");
  if (!search) return;
  event.preventDefault();
  const quantity = readQuantity(search);
  if (quantity == null) {
    toast("Enter a whole number of at least 1.");
    return;
  }
  const query = search.dataset.quoteSearch ?? "";
  const catalog = await loadPublicCatalog().catch(() => [] as PublicCard[]);
  const matches = catalog.filter((product) => matchesQuery(product, query));
  if (matches.length === 1) {
    const result = addLine(readCart(), matches[0].id, quantity);
    if (!result.quantity) {
      toast("Your quote list is full. Remove a product before adding another.");
      return;
    }
    writeCart(result.lines);
    toast(`${matches[0].name} is now ${result.quantity.toLocaleString("en-US")} units in your quote.`);
    return;
  }
  window.location.assign(`/quote/?browse=1&q=${encodeURIComponent(query)}`);
}

function matchesQuery(product: PublicCard, query: string): boolean {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !["multiple", "configurations", "the"].includes(word));
  if (!words.length) return false;
  const haystack = [product.name, product.brand, product.category, product.model, product.sku, product.upc].filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function readQuantity(button: HTMLElement): number | null {
  const scope = button.closest("article, .actions, form, .stock-cart") ?? button.parentElement;
  const input = scope?.querySelector<HTMLInputElement>("[data-quote-qty]");
  return normalizeQuantity(input?.value ?? "1");
}

function openDrawer(trigger: HTMLElement) {
  const root = document.querySelector<HTMLElement>("[data-quote-drawer]");
  if (!root) return;
  opener = trigger;
  root.hidden = false;
  document.body.style.overflow = "hidden";
  void renderDrawer();
  root.querySelector<HTMLElement>("[data-quote-drawer-focus]")?.focus();
}

function closeDrawer() {
  const root = document.querySelector<HTMLElement>("[data-quote-drawer]");
  if (!root) return;
  root.hidden = true;
  document.body.style.overflow = "";
  opener?.focus();
  opener = null;
}

function trap(root: HTMLElement, event: KeyboardEvent) {
  const items = [...root.querySelectorAll<HTMLElement>("a, button, input, select, textarea")].filter((item) => !item.hidden && item.tabIndex !== -1);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function ensureToast() {
  if (document.querySelector("[data-quote-toast]")) return;
  const toast = document.createElement("div");
  toast.dataset.quoteToast = "";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  document.body.appendChild(toast);
}

function toast(message: string) {
  ensureToast();
  const node = document.querySelector<HTMLElement>("[data-quote-toast]");
  if (!node) return;
  node.textContent = message;
  node.dataset.show = "true";
  window.setTimeout(() => {
    if (node.textContent === message) delete node.dataset.show;
  }, 3200);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character] ?? character);
}
