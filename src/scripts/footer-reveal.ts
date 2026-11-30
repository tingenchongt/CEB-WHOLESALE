export function mountFooterReveal(footer: HTMLElement | null) {
  if (!footer) return () => {};

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;

  function render() {
    frame = 0;

    const top = footer.getBoundingClientRect().top;
    const height = document.documentElement.clientHeight;
    const width = footer.clientWidth;
    // A shallow slice of a wide circle, not a semicircle filling the screen.
    const bow = Math.max(96, Math.min(168, width * 0.1));

    if (reducedMotion.matches) {
      footer.style.setProperty("--blue-plate", "0px");
      footer.style.setProperty("--arc-cap", "72px");
      footer.style.setProperty("--panel-inset", "0px");
      return;
    }

    // The cream panel is on screen here. Above that line the blue is solid.
    // Below it, only the shallow curve travels with the footer.
    const coverLine = height * 0.42;
    // The curved cap sits on the plate, so the plate has to reach past the
    // top of the viewport before the field reads as solid blue.
    const solidPlate = coverLine + 28;
    let plate = 0;

    if (top <= coverLine) {
      plate = Math.max(0, top + 28);
    } else {
      const rise = Math.min(1, Math.max(0, (height - top) / (height - coverLine)));
      const lift = Math.max(0, (rise - 0.62) / 0.38);
      const eased = lift * lift * (3 - 2 * lift);
      plate = solidPlate * eased;
    }

    footer.style.setProperty("--blue-plate", `${plate}px`);
    footer.style.setProperty("--arc-cap", `${bow}px`);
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
