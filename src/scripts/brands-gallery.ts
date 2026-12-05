export const BRAND_DRIFT = 22;
export const BRAND_MOMENTUM_LIMIT = 750;

export function wrap(value: number, length: number) {
  if (length === 0) return 0;
  return ((value % length) + length) % length;
}

/** Horizontal center of a card on the endless loop. Zero is the middle of the stage. */
export function cardOffset(index: number, phase: number, step: number, count: number) {
  const span = count * step;
  return wrap(index * step - phase + span / 2, span) - span / 2;
}

export function advancePhase(phase: number, seconds: number, momentum: number, span: number) {
  return {
    phase: wrap(phase + (BRAND_DRIFT + momentum) * seconds, span),
    momentum: momentum * Math.exp(-4 * seconds),
  };
}

export function mountBrandsGallery(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  const stage = root.querySelector<HTMLElement>(".brands-stage");
  if (!stage) return () => {};
  root.dataset.mounted = "true";

  const cards = [...stage.querySelectorAll<HTMLAnchorElement>(".brands-card")];
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ac = new AbortController();
  const { signal } = ac;

  let frame = 0;
  let previousTime = 0;
  let phase = 0;
  let momentum = 0;
  let visible = false;
  let width = 1;
  let cardWidth = 220;
  let step = 244;
  let focusIndex: number | null = null;

  function measure() {
    width = stage.clientWidth || 1;
    cardWidth = width < 600 ? 176 : 220;
    step = cardWidth + (width < 600 ? 18 : 24);
  }

  function paint() {
    cards.forEach((card, index) => {
      const x = cardOffset(index, phase, step, cards.length);
      const half = width / 2;
      const edge = Math.min(1, Math.abs(x) / half);
      const rotation = -(x / half) * 16;
      const scale = 1 + 0.1 * edge * edge;
      const y = -40 * edge * edge;
      card.style.transform = `translate3d(${x - cardWidth / 2}px, ${y}px, 0) rotateY(${rotation}deg) scale(${scale})`;
      const outside = Math.abs(x) > half + cardWidth;
      card.style.pointerEvents = outside ? "none" : "";
    });
  }

  function clearMotion() {
    stage.removeAttribute("data-motion");
    stage.setAttribute("data-ready", "on");
    cards.forEach((card) => {
      card.style.transform = "";
      card.style.pointerEvents = "";
    });
  }

  function enableMotion() {
    stage.setAttribute("data-motion", "on");
    stage.setAttribute("data-ready", "on");
    measure();
    paint();
  }

  function syncMode() {
    if (media.matches) clearMotion();
    else enableMotion();
  }

  function tick(time: number) {
    const seconds = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
    previousTime = time;
    const moving = stage.hasAttribute("data-motion");
    if (moving && visible && !document.hidden && focusIndex === null) {
      const next = advancePhase(phase, seconds, momentum, cards.length * step);
      phase = next.phase;
      momentum = next.momentum;
    }
    if (moving) paint();
    frame = requestAnimationFrame(tick);
  }

  function onWheel(event: WheelEvent) {
    if (!stage.hasAttribute("data-motion") || !visible || focusIndex !== null) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const pixels = event.deltaMode === 1 ? delta * 16 : event.deltaMode === 2 ? delta * window.innerHeight : delta;
    momentum = Math.max(-BRAND_MOMENTUM_LIMIT, Math.min(BRAND_MOMENTUM_LIMIT, momentum + pixels * 2));
  }

  let touchX: number | null = null;

  function onTouchStart(event: TouchEvent) {
    touchX = event.touches[0]?.clientX ?? null;
  }

  function onTouchMove(event: TouchEvent) {
    if (touchX === null || media.matches) return;
    const nextX = event.touches[0]?.clientX;
    if (nextX === undefined) return;
    momentum = Math.max(-BRAND_MOMENTUM_LIMIT, Math.min(BRAND_MOMENTUM_LIMIT, momentum + (touchX - nextX) * 5));
    touchX = nextX;
  }

  function onTouchEnd() {
    touchX = null;
  }

  stage.querySelectorAll<HTMLImageElement>("[data-brand-logo]").forEach((img) => {
    const showName = () => {
      img.hidden = true;
      const fallback = img.nextElementSibling;
      if (fallback instanceof HTMLElement) fallback.hidden = false;
    };
    if (img.complete && img.naturalWidth === 0) showName();
    else img.addEventListener("error", showName, { signal });
  });

  stage.addEventListener("focusin", (event) => {
    const card = event.target instanceof Element ? event.target.closest(".brands-card") : null;
    if (!(card instanceof HTMLElement)) return;
    const index = cards.indexOf(card);
    if (index < 0) return;
    focusIndex = index;
    if (!stage.hasAttribute("data-motion")) return;
    phase = index * step;
    momentum = 0;
    paint();
  }, { signal });

  stage.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && stage.contains(next)) return;
    focusIndex = null;
  }, { signal });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  }, { threshold: 0.1 });
  const resize = new ResizeObserver(() => {
    if (!stage.hasAttribute("data-motion")) return;
    measure();
    paint();
  });

  syncMode();
  observer.observe(stage);
  resize.observe(stage);
  media.addEventListener("change", syncMode, { signal });
  window.addEventListener("wheel", onWheel, { passive: true, signal });
  stage.addEventListener("touchstart", onTouchStart, { passive: true, signal });
  stage.addEventListener("touchmove", onTouchMove, { passive: true, signal });
  stage.addEventListener("touchend", onTouchEnd, { signal });
  stage.addEventListener("touchcancel", onTouchEnd, { signal });
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    ac.abort();
    observer.disconnect();
    resize.disconnect();
    clearMotion();
    delete root.dataset.mounted;
  };
}
