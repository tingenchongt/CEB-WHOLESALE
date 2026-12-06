/** Pixels per second. Duration grows with the loop so the speed stays constant. */
export const BRAND_MARQUEE_SPEED = 30;

/** How many copies of the logo row are required for a seamless loop. */
export function marqueeCopyCount(setWidth: number, viewportWidth: number) {
  if (!(setWidth > 0)) return 1;
  if (!(viewportWidth > 0)) return 2;
  return Math.max(2, Math.ceil(viewportWidth / setWidth) + 1);
}

export function marqueeDurationMs(distance: number, speed = BRAND_MARQUEE_SPEED) {
  if (!(distance > 0) || !(speed > 0)) return 0;
  return Math.round((distance / speed) * 1000);
}

/** Convert a transformed-pixel delta back into the element's layout pixels. */
export function unscaledOffset(visualDelta: number, renderedWidth: number, layoutWidth: number) {
  if (!(renderedWidth > 0) || !(layoutWidth > 0)) return 0;
  return (visualDelta * layoutWidth) / renderedWidth;
}

export function revealLogoName(img: HTMLImageElement) {
  const link = img.closest("a");
  img.hidden = true;
  const name = link?.querySelector<HTMLElement>(".ceb-why-logo-name");
  if (name) name.hidden = false;
  if (link instanceof HTMLElement) link.dataset.fallback = "true";
}

function currentOffset(track: HTMLElement) {
  const value = getComputedStyle(track).transform;
  if (!value || value === "none") return 0;
  return -new DOMMatrix(value).m41;
}

export function mountWhyBrandMarquee(root: HTMLElement) {
  const marquees = [...root.querySelectorAll<HTMLElement>("[data-why-marquee]")];
  const stops = marquees.map(mountOne);
  return () => stops.forEach((stop) => stop());
}

function mountOne(marquee: HTMLElement) {
  const windowEl = marquee.querySelector<HTMLElement>(".ceb-why-marquee-window");
  const track = marquee.querySelector<HTMLElement>(".ceb-why-marquee-track");
  const set = marquee.querySelector<HTMLElement>(".ceb-why-marquee-set:not([data-clone])");
  const toggle = marquee.parentElement?.querySelector<HTMLButtonElement>("[data-why-marquee-toggle]")
    ?? marquee.querySelector<HTMLButtonElement>("[data-why-marquee-toggle]");
  if (!windowEl || !track || !set) return () => {};

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ac = new AbortController();
  const { signal } = ac;
  let signature = "";
  let frame = 0;

  const reveal = (event: Event) => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.matches("[data-why-logo]")) revealLogoName(img);
  };
  track.addEventListener("error", reveal, { signal, capture: true });

  function gap() {
    const raw = Number.parseFloat(getComputedStyle(track).columnGap);
    return Number.isFinite(raw) ? raw : 0;
  }

  function scanLogos(scope: ParentNode) {
    scope.querySelectorAll<HTMLImageElement>("[data-why-logo]").forEach((img) => {
      if (img.complete && img.naturalWidth === 0) revealLogoName(img);
    });
  }

  function makeClone() {
    const clone = set!.cloneNode(true) as HTMLElement;
    clone.dataset.clone = "true";
    clone.setAttribute("aria-hidden", "true");
    clone.setAttribute("inert", "");
    clone.querySelectorAll<HTMLElement>("a, button, input, select, textarea").forEach((node) => {
      node.tabIndex = -1;
    });
    return clone;
  }

  function clearMotion() {
    signature = "";
    delete marquee.dataset.ready;
    delete marquee.dataset.hold;
    track!.querySelectorAll("[data-clone]").forEach((node) => node.remove());
    track!.style.removeProperty("--ceb-marquee-shift");
    track!.style.removeProperty("--ceb-marquee-duration");
    track!.style.removeProperty("--ceb-marquee-hold");
    track!.style.removeProperty("animation-delay");
  }

  function layout() {
    if (media.matches) {
      clearMotion();
      scanLogos(set!);
      return;
    }
    const setWidth = set!.offsetWidth;
    const view = windowEl!.clientWidth;
    if (setWidth <= 0 || view <= 0) return;
    const shift = setWidth + gap();
    const copies = marqueeCopyCount(setWidth, view);
    const clones = Math.max(0, copies - 1);
    const next = `${clones}|${Math.round(shift)}|${view}`;
    if (next === signature && marquee.dataset.ready === "true") return;
    signature = next;
    track!.querySelectorAll("[data-clone]").forEach((node) => node.remove());
    for (let index = 0; index < clones; index += 1) track!.append(makeClone());
    track!.style.setProperty("--ceb-marquee-shift", `${shift}px`);
    track!.style.setProperty("--ceb-marquee-duration", `${marqueeDurationMs(shift)}ms`);
    marquee.dataset.ready = "true";
    scanLogos(track!);
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      layout();
    });
  }

  function captureScroll() {
    const entries: Array<[Element, number, number]> = [];
    let node: Element | null = windowEl;
    while (node) {
      entries.push([node, node.scrollLeft, node.scrollTop]);
      node = node.parentElement;
    }
    return { x: window.scrollX, y: window.scrollY, entries };
  }

  function restoreScroll(saved: ReturnType<typeof captureScroll>) {
    window.scrollTo(saved.x, saved.y);
    saved.entries.forEach(([node, left, top]) => {
      node.scrollLeft = left;
      node.scrollTop = top;
    });
  }

  windowEl.addEventListener("focusin", (event) => {
    if (media.matches || marquee.dataset.ready !== "true") return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (!link || !set.contains(link) || link.closest("[data-clone]")) return;
    const tile = link.closest("li");
    if (!(tile instanceof HTMLElement)) return;
    const saved = captureScroll();
    const scale = set.offsetWidth ? set.getBoundingClientRect().width / set.offsetWidth : 1;
    const view = windowEl.getBoundingClientRect();
    const rect = tile.getBoundingClientRect();
    const pad = 18 * (scale || 1);
    let delta = 0;
    if (rect.left < view.left + pad) delta = rect.left - (view.left + pad);
    else if (rect.right > view.right - pad) delta = rect.right - (view.right - pad);
    if (delta !== 0) {
      const shift = Number.parseFloat(track.style.getPropertyValue("--ceb-marquee-shift")) || 0;
      const maxOffset = Math.max(0, set.offsetWidth - windowEl.clientWidth);
      const next = Math.min(maxOffset, Math.max(0, currentOffset(track) + unscaledOffset(delta, set.getBoundingClientRect().width, set.offsetWidth)));
      if (shift > 0) {
        track.style.setProperty("--ceb-marquee-hold", `${next}px`);
        marquee.dataset.hold = "true";
      }
    }
    restoreScroll(saved);
    requestAnimationFrame(() => restoreScroll(saved));
  }, { signal });

  windowEl.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && windowEl.contains(next)) return;
    if (!marquee.hasAttribute("data-hold")) return;
    const hold = Number.parseFloat(track.style.getPropertyValue("--ceb-marquee-hold")) || 0;
    const shift = Number.parseFloat(track.style.getPropertyValue("--ceb-marquee-shift")) || 0;
    const duration = Number.parseFloat(track.style.getPropertyValue("--ceb-marquee-duration")) || 0;
    delete marquee.dataset.hold;
    if (shift > 0 && duration > 0) track.style.animationDelay = `${-(hold / shift) * duration}ms`;
  }, { signal });

  toggle?.addEventListener("click", () => {
    const paused = marquee.toggleAttribute("data-paused");
    toggle.setAttribute("aria-pressed", String(paused));
    toggle.textContent = paused ? "Play" : "Pause";
    toggle.setAttribute("aria-label", paused ? "Play brand logos" : "Pause brand logos");
  }, { signal });

  media.addEventListener("change", schedule, { signal });
  const resize = new ResizeObserver(schedule);
  resize.observe(windowEl);
  schedule();

  return () => {
    ac.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
    clearMotion();
    delete marquee.dataset.paused;
  };
}
