import { loadOrbitPhoto, prepareOrbitPhotos } from "./product-orbit-photos";

const PRODUCT_INTERVAL = 3600;
const ORBIT_STEP = (2 * Math.PI) / 3;

export function mountHeroFeaturedDeals(root: HTMLElement) {
  const items = [...root.querySelectorAll<HTMLAnchorElement>("[data-deal-product]")];
  const photos = [...root.querySelectorAll<HTMLImageElement>("[data-deal-product] img")];
  const links = [...root.querySelectorAll<HTMLAnchorElement>("[data-deal-link]")];
  const count = items.length;
  if (count === 0) return () => {};

  const events = new AbortController();
  const { signal } = events;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  prepareOrbitPhotos(photos, signal);

  let visible = false;
  let focused = false;
  let phase = 0;
  let front = -1;
  let frame = 0;
  let lastFrame = 0;

  function render() {
    const next = Math.round(phase);
    items.forEach((item, index) => {
      const offset = ((index - next + count * 1.5) % count) - count / 2;
      const onOrbit = Math.abs(offset) <= 1;
      if (Math.abs(offset) <= 2) loadOrbitPhoto(photos[index]);
      if (item.hasAttribute("data-visible") !== onOrbit) item.toggleAttribute("data-visible", onOrbit);
      if (item.inert === onOrbit) item.inert = !onOrbit;
      if (!onOrbit) return;

      const angle = (offset + next - phase) * ORBIT_STEP;
      const depth = Math.cos(angle);
      item.style.setProperty("--orbit-x", String(Math.sin(angle)));
      item.style.setProperty("--orbit-y", String(depth));
      item.style.setProperty("--orbit-depth", String(Math.round((depth + 1) * 10)));
    });

    const current = next % count;
    if (current === front) return;
    links.forEach((link, index) => {
      link.toggleAttribute("data-active", index === current);
      link.inert = index !== current;
    });
    front = current;
  }

  function schedule() {
    if (count < 2 || !visible || focused || reduced.matches || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
    } else if (!frame) {
      frame = requestAnimationFrame(tick);
    }
  }

  function tick(now: number) {
    frame = 0;
    if (lastFrame) {
      phase = (phase + Math.min(50, now - lastFrame) / PRODUCT_INTERVAL) % count;
      render();
    }
    lastFrame = now;
    schedule();
  }

  root.addEventListener("focusin", () => {
    focused = true;
    schedule();
  }, { signal });
  root.addEventListener("focusout", (event) => {
    focused = event.relatedTarget instanceof Node && root.contains(event.relatedTarget);
    schedule();
  }, { signal });
  reduced.addEventListener("change", schedule, { signal });
  document.addEventListener("visibilitychange", schedule, { signal });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  observer.observe(root);
  render();

  return () => {
    observer.disconnect();
    events.abort();
    cancelAnimationFrame(frame);
  };
}
