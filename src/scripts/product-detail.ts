export function mountProductDetail(root: HTMLElement): void {
  const stage = root.querySelector<HTMLImageElement>("[data-product-photo]");
  const thumbs = [...root.querySelectorAll<HTMLButtonElement>("[data-product-thumb]")];
  const zoom = root.querySelector<HTMLButtonElement>("[data-product-zoom]");
  const lightbox = root.querySelector<HTMLDialogElement>("[data-product-lightbox]");
  const lightboxPhoto = root.querySelector<HTMLImageElement>("[data-lightbox-photo]");
  const quantity = root.querySelector<HTMLInputElement>("[data-quote-qty]");

  const show = (full: string, display: string, alt: string) => {
    if (!stage) return;
    stage.src = display || full;
    stage.dataset.full = full;
    stage.srcset = display && display !== full ? `${display} 1200w, ${full} 2400w` : "";
    stage.alt = alt;
    if (lightboxPhoto) {
      lightboxPhoto.src = full;
      lightboxPhoto.alt = alt;
    }
  };

  thumbs.forEach((thumb) => {
    thumb.addEventListener("click", () => {
      const src = thumb.dataset.src ?? "";
      const display = thumb.dataset.display ?? src;
      const alt = thumb.dataset.alt ?? "";
      if (!src) return;
      show(src, display, alt);
      thumbs.forEach((item) => {
        const selected = item === thumb;
        item.setAttribute("aria-pressed", selected ? "true" : "false");
        item.classList.toggle("is-selected", selected);
      });
    });
  });

  let touchStart = 0;
  stage?.addEventListener("touchstart", (event) => {
    touchStart = event.changedTouches[0]?.clientX ?? 0;
  }, { passive: true });
  stage?.addEventListener("touchend", (event) => {
    if (thumbs.length < 2) return;
    const delta = (event.changedTouches[0]?.clientX ?? 0) - touchStart;
    if (Math.abs(delta) < 40) return;
    const current = Math.max(0, thumbs.findIndex((thumb) => thumb.classList.contains("is-selected")));
    const next = delta < 0 ? current + 1 : current - 1;
    thumbs[(next + thumbs.length) % thumbs.length]?.click();
  }, { passive: true });

  zoom?.addEventListener("click", () => {
    if (!lightbox || !stage) return;
    if (lightboxPhoto) {
      lightboxPhoto.src = stage.dataset.full || stage.src;
      lightboxPhoto.alt = stage.alt;
    }
    lightbox.showModal();
  });
  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.close();
  });
  lightbox?.querySelector("[data-lightbox-close]")?.addEventListener("click", () => lightbox.close());

  root.querySelectorAll<HTMLDialogElement>("[data-detail-dialog]").forEach((dialog) => {
    root.querySelector<HTMLButtonElement>(`[data-detail-open="${dialog.dataset.detailDialog}"]`)?.addEventListener("click", () => dialog.showModal());
    dialog.querySelector("[data-detail-close]")?.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
  });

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

  const relatedRow = root.querySelector<HTMLElement>(".pdp-related-row");
  const scrollRelated = (direction: number) => {
    const card = relatedRow?.querySelector<HTMLElement>(".pdp-related-card");
    if (!relatedRow || !card) return;
    const distance = card.getBoundingClientRect().width + 14;
    relatedRow.scrollBy({ left: direction * distance, behavior: "smooth" });
  };
  root.querySelector("[data-related-prev]")?.addEventListener("click", () => scrollRelated(-1));
  root.querySelector("[data-related-next]")?.addEventListener("click", () => scrollRelated(1));
  relatedRow?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") { event.preventDefault(); scrollRelated(1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); scrollRelated(-1); }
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
