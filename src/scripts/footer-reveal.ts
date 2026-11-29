export function mountFooterReveal(footer: HTMLElement | null) {
  if (!footer) return () => {};

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;

  function render() {
    frame = 0;

    const top = footer.getBoundingClientRect().top;
    const height = document.documentElement.clientHeight;
    const progress = Math.min(1, Math.max(0, (height - top) / (height * 0.72)));
    const eased = progress * progress * (3 - 2 * progress);
    const remaining = reducedMotion.matches ? 0 : 1 - eased;
    const inset = Math.min(36, footer.clientWidth * 0.028);

    footer.style.setProperty("--arc-scale", String(0.18 + 0.82 * remaining));
    footer.style.setProperty("--panel-inset", `${inset * remaining}px`);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  render();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("pageshow", schedule);
  reducedMotion.addEventListener("change", schedule);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    window.removeEventListener("pageshow", schedule);
    reducedMotion.removeEventListener("change", schedule);
    footer.style.removeProperty("--arc-scale");
    footer.style.removeProperty("--panel-inset");
  };
}
