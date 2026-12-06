import { PAGE_SIZE } from "../lib/stock-catalog";

function priceOf(card: HTMLElement): number | null {
  const raw = card.dataset.price;
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** Filter, sort, and page the server-rendered stock cards. */
export function mountStockCatalog(root: HTMLElement | null): () => void {
  if (!root || root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";
  const grid = root.querySelector<HTMLElement>("[data-stock-grid]");
  const search = root.querySelector<HTMLInputElement>("#stock-search");
  const brand = root.querySelector<HTMLSelectElement>("#stock-brand");
  const category = root.querySelector<HTMLSelectElement>("#stock-category");
  const sort = root.querySelector<HTMLSelectElement>("#stock-sort");
  const count = root.querySelector<HTMLElement>("#stock-count");
  const empty = root.querySelector<HTMLElement>("#stock-empty");
  const pageLabel = root.querySelector<HTMLElement>("#stock-page");
  const prev = root.querySelector<HTMLButtonElement>("#stock-prev");
  const next = root.querySelector<HTMLButtonElement>("#stock-next");
  const clear = root.querySelector<HTMLButtonElement>("#stock-clear");
  if (!grid || !search || !brand || !category || !sort || !count || !empty || !pageLabel || !prev || !next || !clear) {
    return () => {};
  }

  const cards = [...grid.querySelectorAll<HTMLElement>("[data-stock-card]")];
  let page = 1;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const signal = new AbortController();
  const listen = { signal: signal.signal };

  const render = () => {
    const query = search.value.trim().toLowerCase();
    let matches = cards.filter((card) => {
      if (query && !(card.dataset.search || "").includes(query)) return false;
      if (brand.value && card.dataset.brand !== brand.value) return false;
      if (category.value && card.dataset.category !== category.value) return false;
      return true;
    });
    if (sort.value === "name") {
      matches.sort((a, b) => (a.dataset.title || "").localeCompare(b.dataset.title || ""));
    } else if (sort.value === "price-asc" || sort.value === "price-desc") {
      const direction = sort.value === "price-asc" ? 1 : -1;
      matches.sort((a, b) => {
        const left = priceOf(a);
        const right = priceOf(b);
        if (left == null && right == null) return Number(a.dataset.order) - Number(b.dataset.order);
        if (left == null) return 1;
        if (right == null) return -1;
        return (left - right) * direction;
      });
    } else {
      matches.sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
    }

    const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    page = Math.min(page, pages);
    const start = (page - 1) * PAGE_SIZE;
    const visible = new Set(matches.slice(start, start + PAGE_SIZE));
    for (const card of matches) grid.append(card);
    for (const card of cards) {
      if (!matches.includes(card)) grid.append(card);
      card.hidden = !visible.has(card);
    }

    const from = matches.length === 0 ? 0 : start + 1;
    const to = Math.min(start + PAGE_SIZE, matches.length);
    const noun = matches.length === 1 ? "product" : "products";
    count.textContent = matches.length
      ? `${matches.length} ${noun} · Showing ${from}–${to}`
      : `0 ${noun}`;
    empty.hidden = matches.length !== 0;
    pageLabel.textContent = `Page ${page} of ${pages}`;
    prev.disabled = page === 1;
    next.disabled = page === pages;
  };

  const reset = () => {
    page = 1;
    render();
  };

  search.addEventListener("input", reset, listen);
  brand.addEventListener("change", reset, listen);
  category.addEventListener("change", reset, listen);
  sort.addEventListener("change", reset, listen);
  clear.addEventListener("click", () => {
    search.value = "";
    brand.value = "";
    category.value = "";
    sort.value = "source";
    reset();
    search.focus();
  }, listen);
  const turn = (delta: number) => {
    page += delta;
    render();
    const behavior = reduced.matches ? "auto" : "smooth";
    root.querySelector(".stock-toolbar")?.scrollIntoView({ behavior, block: "start" });
  };
  prev.addEventListener("click", () => turn(-1), listen);
  next.addEventListener("click", () => turn(1), listen);

  root.classList.add("is-ready");
  render();

  return () => {
    signal.abort();
    delete root.dataset.mounted;
  };
}
