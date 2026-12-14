/** Scroll progress from -1 as the section enters to 1 as it leaves, 0 at center. */
export function shippingProgress(top: number, height: number, viewport: number) {
  const span = viewport + height;
  if (span <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, (viewport - top) / span));
  return ratio * 2 - 1;
}

export function mountWholesaleShipping(section: HTMLElement) {
  if (section.dataset.mounted === "true") return () => {};
  section.dataset.mounted = "true";

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scene = section.querySelector<HTMLElement>(".ceb-shipping__scene") ?? section;
  let ratio = 0;
  let progress = 0;
  let frame = 0;
  let lastFrame = 0;

  function update(now: number) {
    frame = 0;
    const bounds = section.getBoundingClientRect();
    const target = shippingProgress(bounds.top, bounds.height, window.innerHeight);
    const elapsed = lastFrame ? Math.min(now - lastFrame, 48) : 16;
    lastFrame = now;
    progress += (target - progress) * (1 - Math.exp(-elapsed / 105));
    if (Math.abs(target - progress) < 0.001) {
      progress = target;
      lastFrame = 0;
    } else {
      frame = requestAnimationFrame(update);
    }
    section.style.setProperty("--shipping-progress", progress.toFixed(4));
  }

  function schedule() {
    if (!frame && ratio > 0 && !media.matches && !document.hidden) frame = requestAnimationFrame(update);
  }

  function syncVisibility() {
    const animate = ratio > 0 && !media.matches && !document.hidden;
    section.classList.toggle("is-in-view", animate);
    section.classList.toggle("is-armed", !media.matches);
    if (media.matches || ratio >= 0.2) section.classList.add("is-entered");
    else if (ratio === 0) section.classList.remove("is-entered");

    if (animate) {
      schedule();
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
      if (media.matches || ratio === 0) {
        progress = 0;
        section.style.removeProperty("--shipping-progress");
      }
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    ratio = entry.intersectionRatio;
    syncVisibility();
  }, { threshold: [0, 0.2] });
  observer.observe(scene);
  const events = new AbortController();
  const { signal } = events;
  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", schedule, { signal });
  document.addEventListener("visibilitychange", syncVisibility, { signal });
  media.addEventListener("change", syncVisibility, { signal });
  syncVisibility();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    events.abort();
    delete section.dataset.mounted;
  };
}
