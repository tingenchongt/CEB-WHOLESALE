export function mountFooterReveal(footer: HTMLElement | null) {
  if (!footer) return () => {};

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;

  function render() {
    frame = 0;

    const top = footer.getBoundingClientRect().top;
    const height = document.documentElement.clientHeight;
    const width = footer.clientWidth;
    if (reducedMotion.matches) {
      footer.style.setProperty("--blue-plate", "0px");
      footer.style.setProperty("--arc-cap", "64px");
      footer.style.setProperty("--panel-inset", "0px");
      return;
    }

    // Solid blue fills the viewport above the cream panel while the footer
    // top is at or above this line. Scrolling further up lowers the curve
    // into the previous section.
    const coverLine = height * 0.46;
    const cap = Math.min(height * 0.34, Math.max(140, width * 0.16));
    const plateTop = top <= coverLine ? -24 : -24 + (top - coverLine);
    const plate = Math.max(0, top - plateTop);

    footer.style.setProperty("--blue-plate", `${plate}px`);
    footer.style.setProperty("--arc-cap", `${cap}px`);
    footer.style.setProperty("--panel-inset", "0px");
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
    footer.style.removeProperty("--blue-plate");
    footer.style.removeProperty("--arc-cap");
    footer.style.removeProperty("--panel-inset");
  };
}
