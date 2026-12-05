const PRODUCT_RATIO = 0.85;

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

export function featurePosition(local: number, per: number, count: number, hold: number) {
  if (count <= 1 || per <= 0) return 0;
  const max = Math.max(0, (count - 1) * per + hold);
  const clamped = Math.min(Math.max(local, 0), max);
  return Math.min(count - 1, clamped / per);
}

export function cardPosition(index: number, active: number) {
  if (index === active) return "active";
  if (index === active - 1) return "previous";
  if (index === active + 1) return "next";
  return "hidden";
}

/** How far the active product has moved toward the next or previous step, from 0 to 1. */
export function featureExit(position: number, index: number) {
  return Math.max(0, Math.min(1, Math.abs(position - index) * 2));
}

/** One timeline: product index, progress inside that product, then the final exit. */
export function featuredTimeline(
  distance: number,
  count: number,
  productDistance: number,
  exitDistance: number,
) {
  const safeCount = Math.max(1, count);
  const step = Math.max(1, productDistance);
  const exitSpan = Math.max(1, exitDistance);
  const sequence = step * safeCount;
  const clamped = Math.max(0, Math.min(sequence + exitSpan, distance));
  const activeIndex = Math.min(safeCount - 1, Math.floor(clamped / step));
  const productProgress = Math.max(0, Math.min(1, (clamped - activeIndex * step) / step));
  const exitProgress = Math.max(0, Math.min(1, (clamped - sequence) / exitSpan));
  return { activeIndex, productProgress, exitProgress };
}

function viewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

export function mountFeaturedScroll(track: HTMLElement) {
  if (track.dataset.mounted === "true") return () => {};
  track.dataset.mounted = "true";

  const sticky = track.querySelector<HTMLElement>("[data-feature-sticky]");
  const scene = track.querySelector<HTMLElement>("[data-feature-scene]");
  const titles = [...track.querySelectorAll<HTMLElement>("[data-feature-title]")];
  const products = [...track.querySelectorAll<HTMLElement>("[data-feature-product]")];
  const infos = [...track.querySelectorAll<HTMLElement>("[data-feature-info]")];
  const prev = track.querySelector<HTMLButtonElement>("[data-feature-prev]");
  const next = track.querySelector<HTMLButtonElement>("[data-feature-next]");
  const count = titles.length;
  const stage = track.querySelector<HTMLElement>("[data-cp-exit-stage]");
  if (!sticky || !scene || !stage || count === 0) return () => {};
  const featuredExit = createFeaturedExit(stage);

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ac = new AbortController();
  const { signal } = ac;
  let frame = 0;
  let pinTop = 0;
  let productDistance = 1;
  let exitDistance = 1;
  let activeIndex = 0;
  let focusOnActive = false;
  let showToken = 0;
  let pendingShow = -1;
  let fittedIndex = -1;

  function navBottom() {
    const nav = document.querySelector<HTMLElement>(".ceb-nav");
    if (!nav) return 0;
    return Math.max(0, Math.ceil(nav.getBoundingClientRect().bottom));
  }

  function scrollTopFor(index: number) {
    const pageTop = track.getBoundingClientRect().top + window.scrollY;
    return pageTop - pinTop + index * productDistance;
  }

  function fitProductTitle(title: HTMLElement, stage: HTMLElement) {
    const desktop = stage.clientWidth >= 800;
    const target = stage.clientWidth * (desktop ? 0.5 : 0.86);
    const probe = desktop ? 120 : 64;
    title.style.fontSize = `${probe}px`;
    const rendered = title.getBoundingClientRect().width;
    if (rendered > 1) {
      title.style.fontSize = `${(probe * target) / rendered}px`;
    }
  }

  function fitTitle() {
    const title = titles[activeIndex];
    if (!title || scene.clientWidth < 200) return;
    fitProductTitle(title, scene);
  }

  function show(index: number) {
    const nextIndex = Math.max(0, Math.min(count - 1, index));
    if (pendingShow === nextIndex) return;
    pendingShow = nextIndex;
    const token = ++showToken;
    const incoming = products[nextIndex] as HTMLImageElement | undefined;
    const reveal = () => {
      if (token !== showToken) return;
      pendingShow = -1;
      activeIndex = nextIndex;
      titles.forEach((title, item) => {
        const on = item === nextIndex;
        title.classList.toggle("is-active", on);
        title.toggleAttribute("aria-hidden", !on);
      });
      products.forEach((product, item) => {
        const on = item === nextIndex;
        product.classList.toggle("is-active", on);
        if (product instanceof HTMLImageElement) product.loading = "eager";
      });
      const upcoming = products[nextIndex + 1];
      if (upcoming instanceof HTMLImageElement) upcoming.decode?.().catch(() => {});
    infos.forEach((info, item) => {
      const on = item === nextIndex;
      info.classList.toggle("is-active", on);
      info.toggleAttribute("aria-hidden", !on);
      info.querySelectorAll<HTMLAnchorElement>("a").forEach((link) => {
        if (on) link.removeAttribute("tabindex");
        else link.setAttribute("tabindex", "-1");
      });
    });
    if (prev) prev.disabled = nextIndex <= 0;
    if (next) next.disabled = nextIndex >= count - 1;
    const activeTitle = titles[nextIndex];
    if (activeTitle?.id) scene.setAttribute("aria-labelledby", activeTitle.id);
    fitTitle();
    fittedIndex = nextIndex;
    if (focusOnActive) {
      focusOnActive = false;
      const link = infos[nextIndex]?.querySelector<HTMLAnchorElement>("a");
      requestAnimationFrame(() => link?.focus({ preventScroll: true }));
    }
    };
    if (incoming && !incoming.complete) {
      incoming.decode?.().then(reveal).catch(reveal);
      return;
    }
    reveal();
  }

  function update() {
    frame = 0;
    const viewport = Math.max(320, viewportHeight());
    const pin = navBottom();
    const trackTop = track.getBoundingClientRect().top;
    const stickyHeight = Math.max(320, viewport - pin);
    pinTop = pin;
    track.style.setProperty("--cp-header-offset", `${pin}px`);

    if (reduce.matches) {
      track.style.height = "auto";
      sticky.style.removeProperty("top");
      sticky.style.removeProperty("height");
      featuredExit.render(0);
      track.classList.add("is-ready");
      return;
    }
    productDistance = viewport * PRODUCT_RATIO;
    exitDistance = Math.max(stickyHeight, featuredExit.distance);
    const sequence = productDistance * count;
    const height = sequence + exitDistance + stickyHeight;
    if (track.style.height !== `${height}px`) track.style.height = `${height}px`;

    const distance = Math.max(0, Math.min(sequence + exitDistance, pin - trackTop));
    const timeline = featuredTimeline(distance, count, productDistance, exitDistance);
    if (timeline.activeIndex !== activeIndex) show(timeline.activeIndex);
    else if (fittedIndex !== activeIndex) {
      fitTitle();
      fittedIndex = activeIndex;
    }
    featuredExit.render(timeline.exitProgress);
    track.classList.add("is-ready");
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(update);
  }

  function scrollToIndex(index: number) {
    const target = Math.max(0, Math.min(count - 1, index));
    if (reduce.matches) {
      show(target);
      return;
    }
    window.scrollTo({
      top: scrollTopFor(target),
      behavior: "smooth",
    });
  }

  track.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-feature-prev]")) {
        event.preventDefault();
        focusOnActive = false;
        scrollToIndex(activeIndex - 1);
      } else if (target.closest("[data-feature-next]")) {
        event.preventDefault();
        focusOnActive = false;
        scrollToIndex(activeIndex + 1);
      }
    },
    { signal },
  );

  track.addEventListener(
    "keydown",
    (event) => {
      if (!track.contains(document.activeElement)) return;
      let target: number | null = null;
      if (event.key === "ArrowRight") target = Math.min(count - 1, activeIndex + 1);
      else if (event.key === "ArrowLeft") target = Math.max(0, activeIndex - 1);
      else if (event.key === "Home") target = 0;
      else if (event.key === "End") target = count - 1;
      if (target === null || target === activeIndex) return;
      event.preventDefault();
      focusOnActive = true;
      scrollToIndex(target);
    },
    { signal },
  );

  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", schedule, { signal });
  window.addEventListener("pageshow", schedule, { signal });
  window.visualViewport?.addEventListener("resize", schedule, { signal });
  reduce.addEventListener("change", schedule, { signal });
  const observer = new ResizeObserver(() => {
    fittedIndex = -1;
    schedule();
  });
  observer.observe(sticky);
  const visibility = new IntersectionObserver(([entry]) => {
    track.classList.toggle("is-offscreen", !entry.isIntersecting);
  });
  visibility.observe(track);
  update();
  document.fonts?.ready.then(() => {
    if (!signal.aborted) schedule();
  });

  function destroy() {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    visibility.disconnect();
    featuredExit.destroy();
    ac.abort();
    track.style.removeProperty("height");
    delete track.dataset.mounted;
  }

  window.addEventListener("pagehide", destroy, { signal });
  return destroy;
}
