import { maskFeaturedPhoto } from "./featured-photo-mask";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

function fadeBetween(progress: number, start: number, end: number) {
  const t = clamp01((progress - start) / (end - start));
  return t * t * (3 - 2 * t);
}

export function createFeaturedExit(stage: HTMLElement) {
  const sky = stage.querySelector<HTMLElement>("[data-cp-exit-sky]");
  const clouds = [...stage.querySelectorAll<HTMLElement>("[data-cp-exit-clouds]")];
  const covers = [...stage.querySelectorAll<HTMLElement>("[data-cp-exit-cover]")];
  const movers = [...stage.querySelectorAll<HTMLElement>("[data-cp-exit-move]")];
  const ui = stage.querySelector<HTMLElement>("[data-cp-exit-ui]");

  if (!sky || movers.length === 0) {
    throw new Error("Featured exit layers are missing.");
  }

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pedestal = stage.querySelector<HTMLElement>(".cp-pedestal-ring");
  const column = stage.querySelector<HTMLElement>(".cp-pedestal-svg");
  let height = stage.clientHeight;
  let travel = height * 1.05;

  function measure() {
    height = stage.clientHeight;
    if (!pedestal || !column || height < 1) {
      travel = Math.max(1, height * 1.05);
      return;
    }
    const columnHeight = column.getBoundingClientRect().height;
    const columnTop = pedestal.offsetTop;
    const visibleHeight = columnHeight * 0.5;
    travel = Math.max(height * 0.82, columnTop + visibleHeight - height * 0.1);
  }

  function shift(element: HTMLElement, distance: number) {
    const y = `${-distance}px`;
    element.style.transform = element.hasAttribute("data-cp-exit-center")
      ? `translate3d(-50%, ${y}, 0)`
      : `translate3d(0, ${y}, 0)`;
  }

  const resize = new ResizeObserver(measure);
  resize.observe(stage);
  measure();

  function render(progress: number) {
    const p = clamp01(progress);
    const contentTravel = travel * p;
    const cloudTravel = contentTravel * 1.06;

    for (const layer of movers) shift(layer, contentTravel);
    const cloudFade = media.matches ? p : fadeBetween(p, 0.78, 1);
    const skyFade = fadeBetween(p, 0.62, 1);
    const cloudOpacity = String(1 - cloudFade);
    for (const layer of covers) {
      shift(layer, contentTravel);
      layer.style.opacity = cloudOpacity;
    }
    for (const layer of clouds) {
      shift(layer, cloudTravel);
      layer.style.opacity = cloudOpacity;
    }
    sky.style.opacity = String(1 - skyFade);
    if (ui) ui.inert = p > 0.02;
  }

  function destroy() {
    resize.disconnect();
    for (const element of [...movers, ...covers, ...clouds, sky]) {
      element.style.removeProperty("transform");
      element.style.removeProperty("opacity");
    }
    if (ui) ui.inert = false;
  }

  return {
    render,
    destroy,
    get distance() {
      return travel;
    },
  };
}

const STEP_MS = 4200;
const HOVER_PAUSE_MS = 2000;
const SCROLL_STEP_MS = 1200;
const ORBIT_ANGLE = (2 * Math.PI) / 3;
const FRAME_ASPECT = 4 / 3;

function fitProductPhoto(photo: HTMLImageElement) {
  const side = 80;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !photo.naturalWidth || !photo.naturalHeight) return;

  context.drawImage(photo, 0, 0, side, side);
  let pixels: Uint8ClampedArray;
  try {
    pixels = context.getImageData(0, 0, side, side).data;
  } catch {
    return;
  }
  const rows = new Array<number>(side).fill(0);
  const columns = new Array<number>(side).fill(0);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const offset = (y * side + x) * 4;
      if (pixels[offset + 3] < 40 || Math.min(...pixels.subarray(offset, offset + 3)) > 239) continue;
      rows[y]++;
      columns[x]++;
    }
  }
  const occupied = (value: number) => value >= 2;
  const left = columns.findIndex(occupied);
  const right = columns.findLastIndex(occupied);
  const top = rows.findIndex(occupied);
  const bottom = rows.findLastIndex(occupied);
  if (right <= left || bottom <= top) return;

  const width = (right - left + 1) / side;
  const height = (bottom - top + 1) / side;
  const aspect = photo.naturalWidth / photo.naturalHeight;
  // Fit the visible product instead of the original photo's white margin.
  const scale = Math.min(2.5, 0.9 / width, (0.86 * aspect) / (FRAME_ASPECT * height));
  photo.style.setProperty("--photo-width", `${scale * 100}%`);
  photo.style.setProperty("--photo-x", `${-(left + right + 1) / (2 * side) * 100}%`);
  photo.style.setProperty("--photo-y", `${-(top + bottom + 1) / (2 * side) * 100}%`);
  photo.dataset.normalized = "";
}

export function mountFeaturedScroll(track: HTMLElement) {
  const sticky = track.querySelector<HTMLElement>("[data-feature-sticky]");
  const stage = track.querySelector<HTMLElement>("[data-feature-scene]");
  const titles = [...track.querySelectorAll<HTMLElement>("[data-feature-title]")];
  const items = [...track.querySelectorAll<HTMLAnchorElement>("[data-orbit-item]")];
  const photos = [...track.querySelectorAll<HTMLImageElement>("[data-feature-product]")];
  const details = [...track.querySelectorAll<HTMLElement>("[data-feature-info]")];
  const count = items.length;
  if (!sticky || !stage || count === 0) return () => {};

  const exit = createFeaturedExit(stage);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const { signal } = events;
  let phase = 0;
  let front = 0;
  let previousFrame = 0;
  let frame = 0;
  let scrollFrame = 0;
  let boostUntil = 0;
  let lastScroll = window.scrollY;
  let visible = false;
  let hoverTimer = 0;
  let hoveredProduct: Element | null = null;
  let pointerX = -1;
  let pointerY = -1;
  let focused = false;
  let leaving = false;

  function prepare(photo: HTMLImageElement) {
    if (!photo.hasAttribute("src") && photo.dataset.src) photo.src = photo.dataset.src;
  }

  function renderOrbit() {
    items.forEach((item, index) => {
      const offset = ((index - phase + count * 1.5) % count) - count / 2;
      const distance = Math.abs(offset);
      if (distance < 2.5) prepare(photos[index]);
      const onOrbit = distance < 1.6;
      if (item.hasAttribute("data-visible") !== onOrbit) item.toggleAttribute("data-visible", onOrbit);
      const inactive = !onOrbit || distance > 1.36 || leaving;
      if (item.inert !== inactive) item.inert = inactive;
      if (!onOrbit) return;

      const angle = offset * ORBIT_ANGLE;
      const depth = Math.cos(angle);
      item.style.setProperty("--orbit-x", String(Math.sin(angle)));
      item.style.setProperty("--orbit-y", String(depth));
      item.style.setProperty("--orbit-scale", String(0.9 + depth * 0.1));
      item.style.setProperty("--orbit-opacity", String(clamp01((1.6 - distance) / 0.36)));
      item.style.setProperty("--orbit-depth", String(Math.round((depth + 1) * 10)));
    });

    const index = Math.round(phase) % count;
    if (index === front) return;
    for (const [position, active] of [[front, false], [index, true]] as const) {
      for (const element of [titles[position], details[position]]) {
        element.classList.toggle("is-active", active);
        if (active) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", "true");
      }
      details[position].inert = !active;
      const link = details[position].querySelector("a");
      if (active) link?.removeAttribute("tabindex");
      else link?.setAttribute("tabindex", "-1");
    }
    stage?.setAttribute("aria-labelledby", titles[index].id);
    front = index;
  }

  function schedule() {
    if (!visible || count < 2 || reduce.matches || hoverTimer || focused || leaving || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      previousFrame = 0;
      return;
    }
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    if (previousFrame) {
      const interval = now < boostUntil ? SCROLL_STEP_MS : STEP_MS;
      phase = (phase + Math.min(50, now - previousFrame) / interval) % count;
      renderOrbit();
    }
    previousFrame = now;
    schedule();
  }

  function measure() {
    scrollFrame = 0;
    const pin = Math.max(0, Math.ceil(document.querySelector(".ceb-nav")?.getBoundingClientRect().bottom ?? 0));
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    track.style.setProperty("--cp-header-offset", `${pin}px`);
    const height = Math.max(280, viewport - pin);
    const hold = height * 0.75;
    const exitDistance = Math.max(height * 0.75, exit.distance);
    track.style.height = reduce.matches ? "" : `${height + hold + exitDistance}px`;
    const travelled = pin - track.getBoundingClientRect().top;
    const exitProgress = reduce.matches ? 0 : clamp01((travelled - hold) / exitDistance);
    exit.render(exitProgress);
    leaving = exitProgress > 0.02;
    renderOrbit();
    schedule();
  }

  photos.forEach((photo) => {
    const preparePhoto = () => {
      fitProductPhoto(photo);
      maskFeaturedPhoto(photo);
    };
    photo.addEventListener("load", preparePhoto, { signal });
    if (photo.complete) preparePhoto();
  });
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || (event.clientX === pointerX && event.clientY === pointerY)) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    const target = event.target instanceof Element
      ? event.target.closest("[data-orbit-item], [data-feature-info] a")
      : null;
    if (target === hoveredProduct) return;
    hoveredProduct = target;
    if (!target) return;
    clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => {
      hoverTimer = 0;
      schedule();
    }, HOVER_PAUSE_MS);
    schedule();
  }, { signal });
  stage.addEventListener("pointerleave", () => {
    hoveredProduct = null;
    pointerX = pointerY = -1;
  }, { signal });
  stage.addEventListener("focusin", () => {
    focused = true;
    schedule();
  }, { signal });
  stage.addEventListener("focusout", (event) => {
    focused = event.relatedTarget instanceof Node && stage.contains(event.relatedTarget);
    schedule();
  }, { signal });
  window.addEventListener("scroll", () => {
    const position = window.scrollY;
    if (visible && position > lastScroll) boostUntil = performance.now() + 500;
    lastScroll = position;
    if (!scrollFrame) scrollFrame = requestAnimationFrame(measure);
  }, { passive: true, signal });
  window.addEventListener("resize", measure, { signal });
  window.visualViewport?.addEventListener("resize", measure, { signal });
  reduce.addEventListener("change", measure, { signal });
  document.addEventListener("visibilitychange", schedule, { signal });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    track.classList.toggle("is-offscreen", !visible);
    schedule();
  }, { threshold: 0.2 });
  observer.observe(sticky);
  measure();

  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(scrollFrame);
    clearTimeout(hoverTimer);
    observer.disconnect();
    events.abort();
    exit.destroy();
    track.style.removeProperty("height");
  };
}
