export function mountFooterMarquee(footer: HTMLElement | null) {
  if (!footer) return () => {};

  const track = footer.querySelector<HTMLElement>("[data-ceb-marquee]");
  const group = footer.querySelector<HTMLElement>("[data-ceb-marquee-group]");
  if (!track || !group) return () => {};

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let offset = 0;
  let boost = 0;
  let wheel = 0;
  let lastY = window.scrollY;

  function onWheel(event: WheelEvent) {
    wheel += Math.abs(event.deltaY) + Math.abs(event.deltaX);
  }

  function render() {
    frame = requestAnimationFrame(render);
    if (reducedMotion.matches) {
      track.style.transform = "none";
      return;
    }

    const y = window.scrollY;
    const scrolled = Math.abs(y - lastY) + wheel;
    lastY = y;
    wheel = 0;

    if (scrolled > 0.5) {
      boost = Math.min(52, boost + Math.min(scrolled, 180) * 0.42);
    } else {
      boost *= 0.92;
    }

    const width = group.getBoundingClientRect().width;
    if (width > 0) {
      offset = (offset + 1.1 + boost) % width;
      track.style.transform = `translate3d(${-offset}px,0,0)`;
    }
  }

  window.addEventListener("wheel", onWheel, { passive: true });
  frame = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("wheel", onWheel);
    track.style.transform = "";
  };
}
