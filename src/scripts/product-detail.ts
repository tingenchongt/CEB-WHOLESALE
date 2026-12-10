export function mountProductDetail(root: HTMLElement): void {
  const stage = root.querySelector<HTMLImageElement>("[data-product-photo]");
  const thumbs = [...root.querySelectorAll<HTMLButtonElement>("[data-product-thumb]")];
  const zoom = root.querySelector<HTMLButtonElement>("[data-product-zoom]");
  const lightbox = root.querySelector<HTMLDialogElement>("[data-product-lightbox]");
  const lightboxPhoto = root.querySelector<HTMLImageElement>("[data-lightbox-photo]");
  const quantity = root.querySelector<HTMLInputElement>("[data-quote-qty]");

  const show = (src: string, alt: string) => {
    if (!stage) return;
    stage.src = src;
    stage.alt = alt;
    if (lightboxPhoto) {
      lightboxPhoto.src = src;
      lightboxPhoto.alt = alt;
    }
  };

  thumbs.forEach((thumb) => {
    thumb.addEventListener("click", () => {
      const src = thumb.dataset.src ?? "";
      const alt = thumb.dataset.alt ?? "";
      if (!src) return;
      show(src, alt);
      thumbs.forEach((item) => {
        const selected = item === thumb;
        item.setAttribute("aria-pressed", selected ? "true" : "false");
        item.classList.toggle("is-selected", selected);
      });
    });
  });

  zoom?.addEventListener("click", () => {
    if (!lightbox || !stage) return;
    if (lightboxPhoto) {
      lightboxPhoto.src = stage.src;
      lightboxPhoto.alt = stage.alt;
    }
    lightbox.showModal();
  });
  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.close();
  });
  lightbox?.querySelector("[data-lightbox-close]")?.addEventListener("click", () => lightbox.close());

  const setQuantity = (next: number) => {
    if (!quantity) return;
    quantity.value = String(Math.max(1, next));
  };
  root.querySelector("[data-qty-dec]")?.addEventListener("click", () => {
    const current = Number(quantity?.value ?? "1");
    setQuantity((Number.isInteger(current) ? current : 1) - 1);
  });
  root.querySelector("[data-qty-inc]")?.addEventListener("click", () => {
    const current = Number(quantity?.value ?? "1");
    setQuantity((Number.isInteger(current) ? current : 1) + 1);
  });
  quantity?.addEventListener("change", () => {
    const current = Number(quantity.value);
    if (!Number.isInteger(current) || current < 1) quantity.value = "1";
  });

  const accordions = [...root.querySelectorAll<HTMLButtonElement>("[data-accordion]")];
  accordions.forEach((button, index) => {
    const panel = button.getAttribute("aria-controls")
      ? root.querySelector<HTMLElement>(`#${button.getAttribute("aria-controls")}`)
      : button.parentElement?.querySelector<HTMLElement>("[data-accordion-panel]");
    button.addEventListener("click", () => {
      const open = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", open ? "false" : "true");
      if (panel) panel.hidden = open;
    });
    button.addEventListener("keydown", (event) => {
      const key = event.key;
      if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Home" && key !== "End") return;
      event.preventDefault();
      const next = key === "ArrowDown" ? index + 1 : key === "ArrowUp" ? index - 1 : key === "Home" ? 0 : accordions.length - 1;
      accordions[(next + accordions.length) % accordions.length]?.focus();
    });
  });
}
