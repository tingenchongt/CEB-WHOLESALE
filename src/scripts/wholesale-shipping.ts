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
      return;
    }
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

  return () => {
    ticket += 1;
    observer.disconnect();
    media.removeEventListener("change", onMotion);
    delete section.dataset.mounted;
  };
}
