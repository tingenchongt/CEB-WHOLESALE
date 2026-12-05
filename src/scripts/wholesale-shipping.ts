/** Scroll progress centered on the resting composition, from -1 to 1. */
export function shippingProgress(top: number, height: number, viewport: number) {
  const span = viewport + height;
  if (span <= 0) return 0;
  const progress = Math.max(0, Math.min(1, (viewport - top) / span));
  return progress * 2 - 1;
}

export function mountWholesaleShipping(section: HTMLElement) {
  if (section.dataset.mounted === "true") return () => {};
  section.dataset.mounted = "true";

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ac = new AbortController();
  const { signal } = ac;
  let frame = 0;
  let visible = false;

  function paint() {
    frame = 0;
    if (media.matches) {
      section.style.setProperty("--shipping-progress", "0");
      return;
    }
    const bounds = section.getBoundingClientRect();
    const progress = shippingProgress(bounds.top, bounds.height, window.innerHeight);
    section.style.setProperty("--shipping-progress", String(progress));
  }

  function schedule() {
    if (!frame && visible) frame = requestAnimationFrame(paint);
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
  }, { rootMargin: "100px" });
  const resize = new ResizeObserver(paint);

  observer.observe(section);
  resize.observe(section);
  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", paint, { signal });
  media.addEventListener("change", paint, { signal });
  paint();

  return () => {
    cancelAnimationFrame(frame);
    ac.abort();
    observer.disconnect();
    resize.disconnect();
    delete section.dataset.mounted;
  };
}
