export type CountryPickerOptions = {
  form: HTMLFormElement;
  button: HTMLButtonElement | null;
  input: HTMLInputElement | null;
  countries: readonly string[];
  placeholder?: string;
};

/** Searchable delivery-country list. Values stay the existing country names. */
export function mountCountryPicker(options: CountryPickerOptions): void {
  const { form, button, input, countries } = options;
  const placeholder = options.placeholder ?? "Select delivery country";
  const label = button?.querySelector<HTMLElement>("[data-country-label]");
  if (!button || !input || !label || button.dataset.ready === "true") return;
  button.dataset.ready = "true";

  const panel = document.createElement("div");
  panel.className = "quote-country-panel";
  panel.hidden = true;
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search countries";
  search.setAttribute("aria-label", "Search countries");
  search.setAttribute("aria-controls", "quote-country-list");
  search.setAttribute("aria-autocomplete", "list");
  search.autocomplete = "off";
  const list = document.createElement("ul");
  list.id = "quote-country-list";
  list.className = "quote-country-list";
  list.role = "listbox";
  list.setAttribute("aria-label", "Delivery countries");
  panel.append(search, list);
  document.body.append(panel);

  let active = 0;
  let open = false;

  const matches = () => {
    const query = search.value.trim().toLowerCase();
    return countries.filter((country) => !query || country.toLowerCase().includes(query));
  };

  const setLabel = (value: string) => {
    label.textContent = value || placeholder;
    button.classList.toggle("is-placeholder", !value);
  };

  const scrollWithin = (option: HTMLElement) => {
    const listBox = list.getBoundingClientRect();
    const optionBox = option.getBoundingClientRect();
    if (optionBox.bottom > listBox.bottom) list.scrollTop += optionBox.bottom - listBox.bottom;
    else if (optionBox.top < listBox.top) list.scrollTop -= listBox.top - optionBox.top;
  };

  const paint = () => {
    const items = matches();
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "quote-country-empty";
      empty.textContent = "No countries found";
      list.append(empty);
      button.removeAttribute("aria-activedescendant");
      search.removeAttribute("aria-activedescendant");
      return;
    }
    active = Math.min(Math.max(active, 0), items.length - 1);
    items.forEach((country, index) => {
      const item = document.createElement("li");
      const option = document.createElement("button");
      option.type = "button";
      option.role = "option";
      option.id = `quote-country-option-${index}`;
      option.dataset.value = country;
      const selected = country === input.value;
      option.setAttribute("aria-selected", selected ? "true" : "false");
      if (index === active) option.classList.add("is-active");
      const mark = document.createElement("span");
      mark.className = "quote-country-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = selected ? "✓" : "";
      const name = document.createElement("span");
      name.textContent = country;
      option.append(mark, name);
      item.append(option);
      list.append(item);
    });
    const current = list.querySelector<HTMLElement>(".is-active");
    if (!current) return;
    button.setAttribute("aria-activedescendant", current.id);
    search.setAttribute("aria-activedescendant", current.id);
    scrollWithin(current);
  };

  const place = () => {
    const viewport = window.visualViewport;
    const viewTop = viewport?.offsetTop ?? 0;
    const viewLeft = viewport?.offsetLeft ?? 0;
    const viewWidth = viewport?.width ?? window.innerWidth;
    const viewHeight = viewport?.height ?? window.innerHeight;
    const rect = button.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(rect.width, Math.max(0, viewWidth - margin * 2));
    let left = rect.left;
    if (left + width > viewLeft + viewWidth - margin) left = viewLeft + viewWidth - margin - width;
    if (left < viewLeft + margin) left = viewLeft + margin;
    const spaceBelow = viewTop + viewHeight - rect.bottom - margin;
    const spaceAbove = rect.top - viewTop - margin;
    const upward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const available = Math.max(0, upward ? spaceAbove : spaceBelow);
    let top = upward ? Math.max(viewTop + margin, rect.top - Math.min(280, available) - 6) : rect.bottom + 6;
    let room = Math.min(280, Math.max(0, upward ? rect.top - top - 6 : viewTop + viewHeight - margin - top));
    const limitTop = viewTop + margin;
    const limitBottom = viewTop + viewHeight - margin;
    if (top < limitTop) top = limitTop;
    if (top + room > limitBottom) room = Math.max(0, limitBottom - top);
    panel.style.width = `${width}px`;
    panel.style.left = `${left}px`;
    panel.style.bottom = "auto";
    panel.style.top = `${top}px`;
    panel.style.maxHeight = `${room}px`;
  };

  const close = () => {
    open = false;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.removeAttribute("aria-activedescendant");
    search.removeAttribute("aria-activedescendant");
  };

  const choose = (value: string) => {
    input.value = value;
    setLabel(value);
    const error = form.querySelector<HTMLElement>('[data-error="country"]');
    if (error) {
      error.hidden = true;
      error.textContent = "";
    }
    button.setAttribute("aria-invalid", "false");
    button.removeAttribute("aria-describedby");
    close();
    button.focus({ preventScroll: true });
  };

  const show = () => {
    open = true;
    search.value = "";
    const items = matches();
    const selected = items.findIndex((country) => country === input.value);
    active = selected >= 0 ? selected : 0;
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    paint();
    place();
    search.focus({ preventScroll: true });
  };

  setLabel(input.value);
  button.addEventListener("click", () => open ? close() : show());
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!open) show();
  });
  search.addEventListener("input", () => {
    active = 0;
    paint();
  });
  search.addEventListener("keydown", (event) => {
    const items = matches();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      active = Math.min(active + 1, Math.max(items.length - 1, 0));
      paint();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      active = Math.max(active - 1, 0);
      paint();
    } else if (event.key === "Home") {
      event.preventDefault();
      active = 0;
      paint();
    } else if (event.key === "End") {
      event.preventDefault();
      active = Math.max(items.length - 1, 0);
      paint();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const country = items[active];
      if (country) choose(country);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
      button.focus({ preventScroll: true });
    }
  });
  list.addEventListener("click", (event) => {
    const option = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-value]");
    if (!option?.dataset.value) return;
    choose(option.dataset.value);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!open) return;
    const target = event.target as Node;
    if (button.contains(target) || panel.contains(target)) return;
    close();
  });
  window.addEventListener("scroll", (event) => {
    if (!open || panel.contains(event.target as Node)) return;
    close();
  }, true);
  window.visualViewport?.addEventListener("resize", () => {
    if (open) place();
  });
  window.visualViewport?.addEventListener("scroll", () => {
    if (open) place();
  });
  form.addEventListener("reset", () => {
    input.value = "";
    setLabel("");
    close();
  });
}
