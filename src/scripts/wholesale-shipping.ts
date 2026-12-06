/** Scroll progress from -1 as the section enters to 1 as it leaves, 0 at center. */
export function shippingProgress(top: number, height: number, viewport: number) {
  const span = viewport + height;
  if (span <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, (viewport - top) / span));
  return ratio * 2 - 1;
}

/** Replay the shipping entrance each time the scene comes back into view. */
export function mountWholesaleShipping(section: HTMLElement) {
  if (section.dataset.mounted === "true") return () => {};
  section.dataset.mounted = "true";

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scene = section.querySelector<HTMLElement>(".ceb-shipping__scene") ?? section;
  let inside = false;
  let ticket = 0;

  const settle = () => {
    ticket += 1;
    section.classList.remove("is-armed");
    section.classList.add("is-entered");
  };

  const resetToStart = () => {
    ticket += 1;
    section.classList.add("is-armed");
    section.classList.remove("is-entered");
  };

  const play = () => {
    if (media.matches) {
      settle();
      return;
    }
    const token = ++ticket;
    const restarting = section.classList.contains("is-entered");
    section.classList.add("is-armed");
    if (restarting) {
      section.classList.remove("is-entered");
      void section.offsetWidth;
    }
    requestAnimationFrame(() => {
      if (token !== ticket || !inside || media.matches) return;
      section.classList.add("is-entered");
    });
  };

  const onIntersect = (entries: IntersectionObserverEntry[]) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    if (media.matches) {
      settle();
      return;
    }

    const onStage = entry.isIntersecting && entry.intersectionRatio >= 0.2;
    const fullyGone = !entry.isIntersecting || entry.intersectionRatio === 0;

    if (onStage) {
      if (!inside) {
        inside = true;
        play();
      }
      return;
    }

    if (fullyGone && inside) {
      inside = false;
      resetToStart();
    }
  };

  const onMotion = () => {
    if (media.matches) {
      inside = false;
      settle();
      section.style.setProperty("--shipping-progress", "0");
      return;
    }
    syncDrift();
    const bounds = scene.getBoundingClientRect();
    const visible = Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0);
    const ratio = bounds.height > 0 ? Math.max(0, visible) / bounds.height : 0;
    if (ratio >= 0.2) {
      if (!inside) {
        inside = true;
        play();
      }
      return;
    }
    if (ratio === 0) {
      inside = false;
      resetToStart();
    }
  };

  if (media.matches) settle();

  const observer = new IntersectionObserver(onIntersect, { threshold: [0, 0.2] });
  observer.observe(scene);
  media.addEventListener("change", onMotion);

  let current = 0;
  let target = 0;
  let driftFrame = 0;

  const stepDrift = () => {
    driftFrame = 0;
    if (media.matches) {
      current = 0;
      target = 0;
      section.style.setProperty("--shipping-progress", "0");
      return;
    }
    current += (target - current) * 0.34;
    if (Math.abs(target - current) < 0.0008) current = target;
    section.style.setProperty("--shipping-progress", current.toFixed(4));
    if (current !== target) driftFrame = requestAnimationFrame(stepDrift);
  };

  const syncDrift = () => {
    if (media.matches) {
      current = 0;
      target = 0;
      section.style.setProperty("--shipping-progress", "0");
      return;
    }
    const bounds = section.getBoundingClientRect();
    target = shippingProgress(bounds.top, bounds.height, window.innerHeight);
    if (!driftFrame) driftFrame = requestAnimationFrame(stepDrift);
  };

  window.addEventListener("scroll", syncDrift, { passive: true });
  window.addEventListener("resize", syncDrift);
  syncDrift();

  return () => {
    ticket += 1;
    cancelAnimationFrame(driftFrame);
    observer.disconnect();
    media.removeEventListener("change", onMotion);
    window.removeEventListener("scroll", syncDrift);
    window.removeEventListener("resize", syncDrift);
    delete section.dataset.mounted;
  };
}
