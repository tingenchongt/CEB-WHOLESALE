import {
  availabilityLabel,
  compareRecords,
  emptyQuery,
  facetCount,
  formatPrice,
  matchesRecord,
  parseQuery,
  quantityFromAttribute,
  stockOf,
  writeQuery,
  type CatalogQuery,
  type CatalogRecord,
  type FacetGroup,
  type SortId,
  type StockId,
} from "./catalog-filter";

const GROUPS: FacetGroup[] = ["category", "brand", "stock"];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function listFor(query: CatalogQuery, group: FacetGroup): string[] {
  if (group === "category") return query.categories;
  if (group === "brand") return query.brands;
  return query.stock;
}

function withList(query: CatalogQuery, group: FacetGroup, values: string[]): CatalogQuery {
  const next = { ...query, categories: [...query.categories], brands: [...query.brands], stock: [...query.stock] };
  if (group === "category") next.categories = values;
  else if (group === "brand") next.brands = values;
  else next.stock = values as StockId[];
  return next;
}

function toggleValue(values: string[], id: string, on: boolean): string[] {
  const next = new Set(values);
  if (on) next.add(id);
  else next.delete(id);
  return [...next];
}

function isVisible(element: HTMLElement): boolean {
  return !element.closest("[hidden]") && element.getClientRects().length > 0;
}

function focusable(container: ParentNode): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isVisible);
}

export function mountCatalog(root: HTMLElement | null) {
  if (!root || root.dataset.catalogReady === "true") return;
  const search = root.querySelector<HTMLInputElement>("#catalog-search");
  const sort = root.querySelector<HTMLSelectElement>("#catalog-sort");
  const table = root.querySelector<HTMLTableElement>("#catalog-table");
  const empty = root.querySelector<HTMLElement>("#catalog-empty");
  const count = root.querySelector<HTMLElement>("#catalog-count");
  const chips = root.querySelector<HTMLElement>("#catalog-chips");
  const clearButton = root.querySelector<HTMLButtonElement>("#catalog-clear");
  const filtersButton = root.querySelector<HTMLButtonElement>("#catalog-filters");
  const filterCount = root.querySelector<HTMLElement>("[data-filter-count]");
  const drawer = root.querySelector<HTMLElement>("#catalog-drawer");
  const panel = drawer?.querySelector<HTMLElement>(".catalog-drawer-panel");
  const toolbar = root.querySelector<HTMLElement>('[data-filter-surface="toolbar"]');
  if (!search || !sort || !table || !empty || !count || !chips || !clearButton || !filtersButton || !filterCount || !drawer || !panel || !toolbar) return;
  root.dataset.catalogReady = "true";

  const tbody = table.querySelector("tbody");
  if (!tbody) return;

  let query = parseQuery(new URLSearchParams(location.search));
  let draft = { ...query, categories: [...query.categories], brands: [...query.brands], stock: [...query.stock] };
  let openPopover: { popover: HTMLElement; trigger: HTMLButtonElement } | null = null;
  let restoreFocus: HTMLElement | null = null;
  let closeTimer = 0;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function readRecords(): CatalogRecord[] {
    return [...root.querySelectorAll<HTMLElement>("[data-catalog-row]")].map((row) => {
      const quantity = quantityFromAttribute(row.dataset.quantity);
      return {
        slug: row.dataset.slug || "",
        name: row.dataset.name || "",
        brand: row.dataset.brand || "",
        categoryId: row.dataset.categoryId || "",
        categoryLabel: row.dataset.categoryLabel || "",
        brands: (row.dataset.brands || "").split("|").filter(Boolean),
        quantity,
        stock: stockOf(quantity),
        search: row.dataset.search || "",
        order: Number(row.dataset.order || 0),
        row,
      } as CatalogRecord & { row: HTMLElement };
    });
  }

  function records(): Array<CatalogRecord & { row: HTMLElement }> {
    return readRecords() as Array<CatalogRecord & { row: HTMLElement }>;
  }

  function paintFacts(items: Array<CatalogRecord & { row: HTMLElement }>) {
    for (const item of items) {
      const availability = item.row.querySelector<HTMLElement>("[data-availability]");
      if (availability) {
        availability.textContent = availabilityLabel(item.stock, item.quantity);
        availability.classList.toggle("catalog-quantity", item.stock === "in");
      }
      const moq = item.row.querySelector<HTMLElement>("[data-moq]");
      const moqValue = quantityFromAttribute(item.row.dataset.moqValue);
      if (moq) {
        moq.replaceChildren();
        if (moqValue == null) {
          const dash = document.createElement("span");
          dash.className = "catalog-quantity";
          dash.setAttribute("aria-label", "Not listed");
          dash.textContent = "—";
          moq.append(dash);
        } else {
          moq.classList.add("catalog-quantity");
          moq.textContent = String(moqValue);
        }
      }
      const price = item.row.querySelector<HTMLElement>("[data-price]");
      const priceValue = quantityFromAttribute(item.row.dataset.priceValue);
      if (price) {
        if (priceValue == null) {
          price.hidden = true;
          price.textContent = "";
        } else {
          price.hidden = false;
          price.textContent = formatPrice(priceValue);
        }
      }
    }
  }

  function paintSurface(surface: ParentNode, source: CatalogQuery) {
    const items = records();
    for (const group of GROUPS) {
      surface.querySelectorAll<HTMLElement>(`[data-filter-root="${group}"]`).forEach((filterRoot) => {
        const selected = new Set(listFor(source, group));
        const searchInput = filterRoot.querySelector<HTMLInputElement>("input[type='search']");
        const filterText = searchInput?.value.trim().toLowerCase() ?? "";
        let visible = 0;
        filterRoot.querySelectorAll<HTMLElement>("[data-option]").forEach((option) => {
          const id = option.dataset.option || "";
          const input = option.querySelector<HTMLInputElement>("input[type='checkbox']");
          if (input) input.checked = selected.has(id);
          const countNode = option.querySelector("[data-count]");
          if (countNode) countNode.textContent = String(facetCount(items, source, group, id));
          const label = (option.dataset.label || "").toLowerCase();
          const show = !filterText || label.includes(filterText);
          option.hidden = !show;
          if (show) visible += 1;
        });
        const emptyOptions = filterRoot.querySelector<HTMLElement>("[data-options-empty]");
        if (emptyOptions) emptyOptions.hidden = visible !== 0;
        const triggerLabel = filterRoot.querySelector<HTMLElement>("[data-trigger-label]");
        if (triggerLabel) {
          const title = triggerLabel.dataset.title || "";
          triggerLabel.textContent = selected.size ? `${title} · ${selected.size}` : title;
        }
        const trigger = filterRoot.querySelector<HTMLButtonElement>(".catalog-select-trigger");
        if (trigger) trigger.toggleAttribute("data-active", selected.size > 0);
      });
    }
  }

  function paintChrome(items: Array<CatalogRecord & { row: HTMLElement }>, visible: Array<CatalogRecord & { row: HTMLElement }>) {
    const noun = visible.length === 1 ? "product" : "products";
    count.textContent = `${visible.length} ${noun}`;
    empty.hidden = visible.length !== 0;
    table.hidden = visible.length === 0;
    for (const item of items) item.row.hidden = !visible.includes(item);
    for (const item of [...visible, ...items.filter((item) => item.row.hidden)]) tbody.appendChild(item.row);

    chips.replaceChildren();
    for (const group of GROUPS) {
      const selected = new Set(listFor(query, group));
      toolbar.querySelectorAll<HTMLElement>(`[data-filter-root="${group}"] [data-option]`).forEach((option) => {
        const id = option.dataset.option || "";
        if (!selected.has(id)) return;
        const label = option.dataset.label || id;
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "catalog-chip";
        button.dataset.chipGroup = group;
        button.dataset.chipId = id;
        button.setAttribute("aria-label", `Remove ${label}`);
        const text = document.createElement("span");
        text.textContent = label;
        const mark = document.createElement("span");
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = "×";
        button.append(text, mark);
        item.append(button);
        chips.append(item);
      });
    }
    chips.hidden = chips.childElementCount === 0;

    const applied = query.categories.length + query.brands.length + query.stock.length;
    filterCount.hidden = applied === 0;
    filterCount.textContent = String(applied);
    filtersButton.setAttribute("aria-label", applied ? `Filters, ${applied} applied` : "Filters");
    const dirty = Boolean(query.q || applied);
    clearButton.hidden = !dirty;
    sort.value = query.sort;
    const draftCount = drawer.querySelector<HTMLElement>("[data-draft-count]");
    if (draftCount) {
      const total = items.filter((item) => matchesRecord(item, draft)).length;
      draftCount.textContent = `${total} ${total === 1 ? "product" : "products"}`;
    }
  }

  function render(syncSearch = false) {
    if (syncSearch) search.value = query.q;
    const items = records();
    paintFacts(items);
    const visible = items.filter((item) => matchesRecord(item, query)).sort((a, b) => compareRecords(a, b, query.sort));
    paintSurface(toolbar, query);
    if (drawer.classList.contains("is-open")) paintSurface(drawer, draft);
    paintChrome(items, visible);
  }

  function writeHistory(mode: "push" | "replace") {
    const params = writeQuery(new URLSearchParams(location.search), query);
    const next = `${location.pathname}${params ? `?${params}` : ""}${location.hash}`;
    const current = `${location.pathname}${location.search}${location.hash}`;
    if (next === current) return;
    history[mode === "push" ? "pushState" : "replaceState"](null, "", next);
  }

  function commit(mode: "push" | "replace" | "none", syncSearch = false) {
    window.clearTimeout(searchTimer);
    render(syncSearch);
    if (mode !== "none") writeHistory(mode);
  }

  let searchTimer = 0;
  function onCatalogSearch() {
    query = { ...query, q: search.value };
    render(false);
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => writeHistory("push"), 300);
  }

  function closePopover(restore = true) {
    if (!openPopover) return;
    const { popover, trigger } = openPopover;
    popover.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    const field = popover.querySelector<HTMLInputElement>("input[type='search']");
    if (field) field.value = "";
    openPopover = null;
    paintSurface(toolbar, query);
    if (restore) trigger.focus();
  }

  function showPopover(popover: HTMLElement, trigger: HTMLButtonElement) {
    closePopover(false);
    const triggerBox = trigger.getBoundingClientRect();
    popover.style.position = "fixed";
    popover.style.top = `${triggerBox.bottom + 8}px`;
    popover.style.left = `${Math.max(12, triggerBox.left)}px`;
    popover.style.right = "auto";
    popover.hidden = false;
    const box = popover.getBoundingClientRect();
    if (box.right > window.innerWidth - 12) {
      popover.style.left = `${Math.max(12, window.innerWidth - box.width - 12)}px`;
    }
    trigger.setAttribute("aria-expanded", "true");
    openPopover = { popover, trigger };
    popover.querySelector<HTMLInputElement>("input[type='search']")?.focus();
  }

  function background(): HTMLElement[] {
    return [document.querySelector("a.skip"), document.querySelector("body > header"), document.querySelector("body > footer"), root.querySelector(".catalog-container")]
      .filter((element): element is HTMLElement => element instanceof HTMLElement);
  }

  function closeDrawer(mode: "apply" | "cancel") {
    if (!drawer.classList.contains("is-open")) return;
    if (mode === "apply") {
      query = { ...query, categories: [...draft.categories], brands: [...draft.brands], stock: [...draft.stock] };
      commit("push");
    } else {
      draft = { ...query, categories: [...query.categories], brands: [...query.brands], stock: [...query.stock] };
      render(false);
    }
    drawer.classList.remove("is-open");
    filtersButton.setAttribute("aria-expanded", "false");
    const finish = () => {
      drawer.setAttribute("aria-hidden", "true");
      drawer.inert = true;
      document.documentElement.style.overflow = "";
      for (const element of background()) element.inert = false;
      document.removeEventListener("keydown", onDrawerKey);
      restoreFocus?.focus();
      restoreFocus = null;
    };
    window.clearTimeout(closeTimer);
    if (reducedMotion) finish();
    else closeTimer = window.setTimeout(finish, 250);
  }

  function openDrawer() {
    closePopover(false);
    window.clearTimeout(closeTimer);
    draft = { ...query, categories: [...query.categories], brands: [...query.brands], stock: [...query.stock] };
    drawer.querySelectorAll<HTMLInputElement>("input[type='search']").forEach((field) => { field.value = ""; });
    const current = document.activeElement;
    restoreFocus = current instanceof HTMLElement && current !== document.body && !drawer.contains(current)
      ? current
      : filtersButton;
    drawer.inert = false;
    drawer.setAttribute("aria-hidden", "false");
    drawer.classList.add("is-open");
    filtersButton.setAttribute("aria-expanded", "true");
    document.documentElement.style.overflow = "hidden";
    for (const element of background()) element.inert = true;
    paintSurface(drawer, draft);
    render(false);
    (drawer.querySelector<HTMLElement>("[data-drawer-close]") ?? panel).focus();
    document.addEventListener("keydown", onDrawerKey);
  }

  function onDrawerKey(event: KeyboardEvent) {
    if (!drawer.classList.contains("is-open")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeDrawer("cancel");
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusable(panel);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onPopoverKey(event: KeyboardEvent) {
    if (!openPopover) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closePopover();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusable(openPopover.popover);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  root.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") return;
    const option = target.closest<HTMLElement>("[data-option]");
    const filterRoot = target.closest<HTMLElement>("[data-filter-root]");
    const surface = target.closest<HTMLElement>("[data-filter-surface]");
    const group = filterRoot?.dataset.filterRoot as FacetGroup | undefined;
    const id = option?.dataset.option;
    if (!group || !id || !GROUPS.includes(group)) return;
    if (surface?.dataset.filterSurface === "drawer") {
      draft = withList(draft, group, toggleValue(listFor(draft, group), id, target.checked));
      paintSurface(drawer, draft);
      const items = records();
      const draftCount = drawer.querySelector<HTMLElement>("[data-draft-count]");
      if (draftCount) {
        const total = items.filter((item) => matchesRecord(item, draft)).length;
        draftCount.textContent = `${total} ${total === 1 ? "product" : "products"}`;
      }
      return;
    }
    query = withList(query, group, toggleValue(listFor(query, group), id, target.checked));
    commit("push");
  });

  root.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "search") return;
    if (target.closest("[data-filter-root]")) {
      const surface = target.closest<HTMLElement>("[data-filter-surface]");
      if (surface?.dataset.filterSurface === "drawer") paintSurface(drawer, draft);
      else paintSurface(toolbar, query);
      return;
    }
    if (target === search) onCatalogSearch();
  });

  root.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const trigger = target.closest<HTMLButtonElement>(".catalog-select-trigger");
    if (trigger) {
      const popover = trigger.parentElement?.querySelector<HTMLElement>(".catalog-popover");
      if (!popover) return;
      if (openPopover?.trigger === trigger) closePopover();
      else showPopover(popover, trigger);
      return;
    }
    const chip = target.closest<HTMLButtonElement>("[data-chip-group]");
    if (chip?.dataset.chipGroup && chip.dataset.chipId) {
      const group = chip.dataset.chipGroup as FacetGroup;
      query = withList(query, group, toggleValue(listFor(query, group), chip.dataset.chipId, false));
      commit("push");
    }
  });

  root.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const current = target.closest<HTMLElement>("[data-option]");
    const list = current?.parentElement;
    if (!current || !list) return;
    const options = [...list.querySelectorAll<HTMLElement>("[data-option]")].filter((option) => !option.hidden);
    const index = options.indexOf(current);
    const next = options[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.querySelector<HTMLInputElement>("input")?.focus();
  });

  sort.addEventListener("change", () => {
    const value = sort.value;
    query = { ...query, sort: (["featured", "name-asc", "name-desc", "brand", "category"] as SortId[]).includes(value as SortId) ? value as SortId : "featured" };
    commit("push");
  });

  clearButton.addEventListener("click", () => {
    query = { ...emptyQuery(), sort: query.sort };
    commit("push", true);
  });

  filtersButton.addEventListener("click", () => {
    if (drawer.classList.contains("is-open")) closeDrawer("cancel");
    else openDrawer();
  });

  drawer.addEventListener("click", (event) => {
    if (event.target === drawer) closeDrawer("cancel");
  });
  drawer.querySelector("[data-drawer-close]")?.addEventListener("click", () => closeDrawer("cancel"));
  drawer.querySelector("[data-drawer-clear]")?.addEventListener("click", () => {
    draft = { ...draft, q: query.q, categories: [], brands: [], stock: [] };
    paintSurface(drawer, draft);
    const total = records().filter((item) => matchesRecord(item, draft)).length;
    const draftCount = drawer.querySelector<HTMLElement>("[data-draft-count]");
    if (draftCount) draftCount.textContent = `${total} ${total === 1 ? "product" : "products"}`;
  });
  drawer.querySelector("[data-drawer-apply]")?.addEventListener("click", () => closeDrawer("apply"));

  document.addEventListener("pointerdown", (event) => {
    if (!openPopover) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (openPopover.popover.contains(target) || openPopover.trigger.contains(target)) return;
    closePopover(false);
  });
  document.addEventListener("keydown", onPopoverKey);
  window.addEventListener("resize", () => closePopover(false));
  window.addEventListener("scroll", () => { if (openPopover) closePopover(false); });
  window.addEventListener("popstate", () => {
    window.clearTimeout(searchTimer);
    closePopover(false);
    if (drawer.classList.contains("is-open")) closeDrawer("cancel");
    query = parseQuery(new URLSearchParams(location.search));
    draft = { ...query, categories: [...query.categories], brands: [...query.brands], stock: [...query.stock] };
    commit("none", true);
  });

  commit("replace", true);
}
