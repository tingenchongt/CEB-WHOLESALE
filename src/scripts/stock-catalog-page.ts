import { PAGE_SIZE } from "../lib/stock-catalog";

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
  const chips = root.querySelector<HTMLElement>("#stock-chips");
  const filterToggle = root.querySelector<HTMLButtonElement>(".stock-filter-toggle");
  const filterPanel = root.querySelector<HTMLElement>("#stock-filter-panel");
  if (!grid || !search || !brand || !category || !sort || !count || !empty || !pageLabel || !prev || !next || !clear || !chips) {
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
    } else if (sort.value === "name-desc") {
      matches.sort((a, b) => (b.dataset.title || "").localeCompare(a.dataset.title || ""));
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
    paintChips();
    const activeCount = [search.value.trim(), brand.value, category.value, sort.value !== "source" ? sort.value : ""].filter(Boolean).length;
    if (filterToggle) filterToggle.textContent = activeCount ? `Filter & sort (${activeCount})` : "Filter & sort";
    empty.hidden = matches.length !== 0;
    pageLabel.textContent = `Page ${page} of ${pages}`;
    prev.disabled = page === 1;
    next.disabled = page === pages;
  };

  const paintChips = () => {
    const items: { key: string; label: string }[] = [];
    const query = search.value.trim();
    if (query) items.push({ key: "search", label: `Search: ${query}` });
    if (brand.value) items.push({ key: "brand", label: brand.value });
    if (category.value) items.push({ key: "category", label: category.value });
    chips.replaceChildren(...items.map((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.chip = item.key;
      button.textContent = item.label;
      const mark = document.createElement("span");
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "×";
      button.append(mark);
      button.setAttribute("aria-label", `Remove ${item.label}`);
      return button;
    }));
    const active = items.length > 0;
    clear.hidden = !active;
    chips.hidden = !active;
  };

  const reset = () => {
    page = 1;
    render();
  };

  filterToggle?.addEventListener("click", () => {
    const open = filterToggle.getAttribute("aria-expanded") === "true";
    filterToggle.setAttribute("aria-expanded", open ? "false" : "true");
    filterPanel?.classList.toggle("is-open", !open);
  }, listen);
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
  chips.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-chip]");
    if (!button) return;
    if (button.dataset.chip === "search") search.value = "";
    if (button.dataset.chip === "brand") brand.value = "";
    if (button.dataset.chip === "category") category.value = "";
    reset();
  }, listen);
  const turn = (delta: number) => {
    page += delta;
    render();
    const behavior = reduced.matches ? "auto" : "smooth";
    root.querySelector(".stock-toolbar")?.scrollIntoView({ behavior, block: "start" });
  };
  prev.addEventListener("click", () => turn(-1), listen);
  next.addEventListener("click", () => turn(1), listen);

  const initialCategory = new URLSearchParams(location.search).get("category") ?? "";
  if (initialCategory && [...category.options].some((option) => option.value === initialCategory)) category.value = initialCategory;
  root.classList.add("is-ready");
  render();

  return () => {
    signal.abort();
    delete root.dataset.mounted;
  };
}
