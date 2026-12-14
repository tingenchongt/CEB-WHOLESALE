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

const AUTOPLAY_MS = 4500;
const SCROLL_AUTOPLAY_MS = 650;
const SCROLL_BOOST_MS = 350;
const SCROLL_PIXELS_PER_SLIDE = 260;

export function mountFeaturedScroll(track: HTMLElement) {
  const sticky = track.querySelector<HTMLElement>("[data-feature-sticky]");
  const stage = track.querySelector<HTMLElement>("[data-feature-scene]");
  const titles = [...track.querySelectorAll<HTMLElement>("[data-feature-title]")];
  const photos = [...track.querySelectorAll<HTMLImageElement>("[data-feature-product]")];
  const details = [...track.querySelectorAll<HTMLElement>("[data-feature-info]")];
  if (!sticky || !stage || titles.length < 2) return () => {};

  const exit = createFeaturedExit(stage);
  const controls = track.querySelector<HTMLElement>("[data-feature-controls]");
  const toggle = track.querySelector<HTMLButtonElement>("[data-feature-toggle]");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const { signal } = events;
  let index = 0;
  let progress = 0;
  let previousFrame = 0;
  let frame = 0;
  let boostUntil = 0;
  let lastScroll = window.scrollY;
  let visible = false;
  let paused = false;
  let hovered = false;
  let focusedOnProduct = false;
  let leaving = false;

  function prepare(photo: HTMLImageElement) {
    if (!photo.hasAttribute("src") && photo.dataset.src) photo.src = photo.dataset.src;
  }

  function show(next: number) {
    index = (next + titles.length) % titles.length;
    prepare(photos[index]);
    prepare(photos[(index + 1) % photos.length]);
    titles.forEach((title, position) => {
      const active = position === index;
      const photo = photos[position];
      const detail = details[position];
      for (const element of [title, photo, detail]) {
        element.classList.toggle("is-active", active);
        if (active) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", "true");
      }
      detail.inert = !active;
    });
    stage?.setAttribute("aria-labelledby", titles[index].id);
  }

  function schedule() {
    track.classList.toggle("is-paused", paused || hovered || focusedOnProduct || document.hidden);
    if (!visible || reduce.matches || paused || hovered || focusedOnProduct || leaving || document.hidden) {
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
      const interval = now < boostUntil ? SCROLL_AUTOPLAY_MS : AUTOPLAY_MS;
      progress += Math.min(50, now - previousFrame) / interval;
      if (progress >= 1) {
        progress -= 1;
        show(index + 1);
      }
    }
    previousFrame = now;
    schedule();
  }

  function measure() {
    const navBottom = document.querySelector(".ceb-nav")?.getBoundingClientRect().bottom ?? 0;
    const pin = Math.max(0, Math.ceil(navBottom));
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
    if (toggle) toggle.hidden = reduce.matches;
    schedule();
  }

  function changeSlide(direction: number) {
    progress = 0;
    show(index + direction);
    schedule();
  }

  track.querySelector("[data-feature-prev]")?.addEventListener("click", () => changeSlide(-1), { signal });
  track.querySelector("[data-feature-next]")?.addEventListener("click", () => changeSlide(1), { signal });
  toggle?.addEventListener("click", () => {
    paused = !paused;
    toggle.textContent = paused ? "Play" : "Pause";
    schedule();
  }, { signal });
  track.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    changeSlide(event.key === "ArrowLeft" ? -1 : 1);
  }, { signal });
  details.forEach((detail) => {
    detail.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") hovered = true;
      schedule();
    }, { signal });
    detail.addEventListener("pointerleave", () => {
      hovered = false;
      schedule();
    }, { signal });
    detail.addEventListener("focusin", () => {
      focusedOnProduct = true;
      schedule();
    }, { signal });
    detail.addEventListener("focusout", () => {
      focusedOnProduct = false;
      schedule();
    }, { signal });
  });
  window.addEventListener("scroll", () => {
    const position = window.scrollY;
    if (visible && position > lastScroll && !paused && !hovered && !focusedOnProduct && !leaving && !reduce.matches) {
      boostUntil = performance.now() + SCROLL_BOOST_MS;
      progress = Math.min(1, progress + (position - lastScroll) / SCROLL_PIXELS_PER_SLIDE);
    }
    lastScroll = position;
    measure();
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
  if (controls) controls.hidden = false;
  show(0);
  measure();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    events.abort();
    exit.destroy();
    track.style.removeProperty("height");
  };
}
