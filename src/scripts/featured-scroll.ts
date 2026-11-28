const STEP_RATIO = 0.62;
const HOLD_RATIO = 0.23;
const SIDE_SCALE = 0.44;
const NARROW_AT = 720;
const HEIGHT_RATIO = 0.6;
const SHORT_HEIGHT_RATIO = 0.54;

export function featurePosition(local: number, per: number, count: number, hold: number) {
  if (count <= 1 || per <= 0) return 0;
  const max = Math.max(0, (count - 1) * per + hold);
  const clamped = Math.min(Math.max(local, 0), max);
  return Math.min(count - 1, clamped / per);
}

function viewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

type Trim = { x: number; y: number; w: number; h: number; aspect: number };
type Box = { w: number; h: number };

function readTrim(card: HTMLAnchorElement): Trim {
  const img = card.querySelector("img");
  const [rx, ry, rw, rh] = (card.dataset.trim || "0,0,1,1").split(",").map(Number);
  const pad = 0.012;
  const x = Math.max(0, rx - pad);
  const y = Math.max(0, ry - pad);
  const w = Math.min(1 - x, rw + pad * 2);
  const h = Math.min(1 - y, rh + pad * 2);
  const natW = Number(img?.getAttribute("width")) || img?.naturalWidth || 1;
  const natH = Number(img?.getAttribute("height")) || img?.naturalHeight || 1;
  return { x, y, w, h, aspect: (w * natW) / (h * natH) };
}

function boxFor(aspect: number, longest: number): Box {
  if (aspect >= 1) return { w: longest, h: longest / aspect };
  return { w: longest * aspect, h: longest };
}

export function mountFeaturedScroll(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const sticky = root.querySelector<HTMLElement>("[data-feature-sticky]");
  const visual = root.querySelector<HTMLElement>("[data-feature-visual]");
  const copy = root.querySelector<HTMLElement>("[data-feature-copy]");
  const actions = root.querySelector<HTMLElement>("[data-feature-actions]");
  const title = root.querySelector<HTMLElement>("[data-feature-title]");
  const view = root.querySelector<HTMLAnchorElement>("[data-feature-view]");
  const quote = root.querySelector<HTMLAnchorElement>("[data-feature-quote]");
  const catalog = root.querySelector<HTMLAnchorElement>("[data-feature-catalog]");
  const live = root.querySelector<HTMLElement>("[data-feature-live]");
  const cards = [...root.querySelectorAll<HTMLAnchorElement>("[data-feature-card]")];
  if (!sticky || !visual || !copy || !actions || !title || !view || !quote || !catalog || !live || cards.length === 0) {
    return () => {};
  }

  const ac = new AbortController();
  const { signal } = ac;
  const header = document.querySelector<HTMLElement>(".site-header");
  const hero = document.querySelector<HTMLElement>(".hero");
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const trims = cards.map(readTrim);
  let reduce = reduceQuery.matches;
  let headerH = 0;
  let per = 0;
  let hold = 0;
  let position = 0;
  let nearest = 0;
  let announced = false;
  let raf = 0;
  let framing = false;
  let narrow = false;
  let longest = 0;
  let sideOffset = 0;
  let maxVisual = 240;
  let bases: Box[] = trims.map(() => ({ w: 240, h: 240 }));

  function headerHeight() {
    if (!header) return 0;
    const box = header.getBoundingClientRect();
    if (getComputedStyle(header).position === "fixed") return Math.ceil(box.bottom);
    return Math.ceil(box.height);
  }

  function scrollTopFor(next: number) {
    const pageTop = root.getBoundingClientRect().top + window.scrollY;
    return pageTop - headerH + next * per;
  }

  function readLocal() {
    return headerH - root.getBoundingClientRect().top;
  }

  function applyHero() {
    if (!hero) return;
    const available = Math.max(0, viewportHeight() - hero.offsetTop);
    hero.style.minHeight = `${available}px`;
  }

  function layout() {
    headerH = headerHeight();
    document.documentElement.style.setProperty("--header-h", `${headerH}px`);
    applyHero();
    const usable = Math.max(240, viewportHeight() - headerH);
    sticky.style.top = `${headerH}px`;
    sticky.style.height = `${usable}px`;
    const steps = Math.max(0, cards.length - 1);
    per = steps === 0 ? 0 : usable * STEP_RATIO;
    hold = steps === 0 ? 0 : usable * HOLD_RATIO;
    root.style.height = `${usable + steps * per + hold}px`;

    const stageW = visual.clientWidth || sticky.clientWidth;
    const gapTop = 8;
    const gapActions = 16;
    const padBottom = 32;
    narrow = stageW < NARROW_AT;
    const catalogBlock = narrow ? catalog.offsetHeight : 0;
    maxVisual = Math.max(120, sticky.clientHeight - copy.offsetHeight - actions.offsetHeight - catalogBlock - gapTop - gapActions - padBottom);
    const gap = Math.max(22, stageW * 0.02);
    const edge = 36;
    const byWidth = stageW / 2 - edge - gap;
    const heightCap = Math.min(usable * (usable < 640 ? SHORT_HEIGHT_RATIO : HEIGHT_RATIO), maxVisual * 0.86);
    longest = narrow
      ? Math.max(120, Math.min(stageW * 0.86, heightCap))
      : Math.max(160, Math.min(byWidth, heightCap));
    sideOffset = longest * 0.78 + gap;
    bases = trims.map((trim) => boxFor(trim.aspect, longest));
    cards.forEach((card, index) => {
      const box = bases[index];
      const trim = trims[index];
      const img = card.querySelector("img");
      card.style.width = `${box.w}px`;
      card.style.height = `${box.h}px`;
      if (!img) return;
      const imgW = box.w / trim.w;
      const imgH = box.h / trim.h;
      img.style.width = `${imgW}px`;
      img.style.height = `${imgH}px`;
      img.style.left = `${-trim.x * imgW}px`;
      img.style.top = `${-trim.y * imgH}px`;
    });
  }

  function render(index: number) {
    const card = cards[index];
    if (!card) return;
    const label = card.dataset.title ?? "";
    const href = card.dataset.href ?? "#";
    const quoteHref = card.dataset.quote ?? "/quote/";
    title.textContent = label;
    view.href = href;
    view.dataset.label = label;
    quote.href = quoteHref;
    cards.forEach((item, itemIndex) => {
      if (itemIndex === index) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });
    if (announced) live.textContent = label;
    announced = true;
  }

  function apply() {
    const count = cards.length;
    position = featurePosition(readLocal(), per, count, hold);
    cards.forEach((card, index) => {
      const delta = index - position;
      const distance = Math.abs(delta);
      let x = 0;
      let depth = 0;
      let angle = 0;
      let scale = 1;
      let opacity = 1;
      if (narrow) {
        opacity = Math.max(0, 1 - distance);
        angle = 0;
      } else {
        const travel = Math.max(-1, Math.min(1, delta));
        const span = Math.abs(travel);
        x = travel * sideOffset;
        scale = 1 - span * (1 - SIDE_SCALE);
        depth = span * (reduce ? 10 : 130);
        angle = -travel * (reduce ? 2 : 12);
        opacity = distance <= 1 ? 1 : distance >= 1.1 ? 0 : (1.1 - distance) / 0.1;
      }
      card.style.transform = `translate3d(${x.toFixed(2)}px, 0, ${(-depth).toFixed(2)}px) translate(-50%, -50%) rotateY(${angle.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      card.style.opacity = opacity.toFixed(3);
      card.style.visibility = opacity < 0.02 ? "hidden" : "visible";
      card.style.zIndex = String(200 - Math.round(distance * 40) + (delta > 0 ? 1 : 0));
      card.style.pointerEvents = opacity < 0.2 ? "none" : "auto";
      if (opacity < 0.02) card.setAttribute("aria-hidden", "true");
      else card.removeAttribute("aria-hidden");
    });
    const next = Math.round(position);
    if (next !== nearest) {
      nearest = next;
      render(next);
    }
    placeCatalog();
    root.style.setProperty("--feature-position", position.toFixed(4));
    root.classList.toggle("is-narrow", narrow);
  }

  function placeCatalog() {
    const last = cards.length - 1;
    const remaining = last - position;
    const reveal = remaining <= 0 ? 1 : Math.max(0, 1 - remaining / 0.12);
    const shown = reveal > 0.04;
    catalog.style.opacity = reveal.toFixed(3);
    catalog.style.visibility = shown ? "visible" : "hidden";
    catalog.style.pointerEvents = reveal > 0.8 ? "auto" : "none";
    if (reveal > 0.8) {
      catalog.removeAttribute("tabindex");
      catalog.removeAttribute("aria-hidden");
    } else {
      catalog.tabIndex = -1;
      catalog.setAttribute("aria-hidden", "true");
      if (document.activeElement === catalog) catalog.blur();
    }
    if (narrow) {
      catalog.style.left = "";
      catalog.style.top = "";
      catalog.style.transform = "";
      return;
    }
    const visualBox = visual.getBoundingClientRect();
    const stickyBox = sticky.getBoundingClientRect();
    const center = visualBox.left - stickyBox.left + visualBox.width / 2;
    let x = center + sideOffset;
    const half = catalog.offsetWidth / 2;
    const limit = sticky.clientWidth - half - 24;
    const featuredHalf = (bases[last]?.w ?? longest) / 2;
    x = Math.min(Math.max(x, center + featuredHalf + half + 16), limit);
    const y = visualBox.top - stickyBox.top + visualBox.height / 2;
    catalog.style.left = `${x}px`;
    catalog.style.top = `${y}px`;
    catalog.style.transform = "translate(-50%, -50%)";
  }

  function frame(preserve: boolean) {
    const kept = preserve ? position : null;
    const local = readLocal();
    const inside = preserve && local >= -1 && local <= root.offsetHeight;
    const previousHeader = headerH;
    const previousStep = per;
    layout();
    const metricsChanged = headerH !== previousHeader || Math.abs(per - previousStep) > 0.5;
    if (kept !== null && inside && metricsChanged) {
      const top = scrollTopFor(kept);
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: "auto" });
    }
    apply();
    root.classList.add("is-ready");
  }

  function schedule(preserve: boolean) {
    if (framing) return;
    framing = true;
    requestAnimationFrame(() => {
      framing = false;
      frame(preserve);
    });
  }

  function onScroll() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      apply();
    });
  }

  function scrollToIndex(index: number) {
    const next = Math.max(0, Math.min(cards.length - 1, index));
    window.scrollTo({
      top: scrollTopFor(next),
      behavior: reduce ? "auto" : "smooth",
    });
  }

  cards.forEach((card, index) => {
    card.addEventListener(
      "click",
      (event) => {
        const centered = index === nearest && Math.abs(index - position) < 0.28;
        if (centered) return;
        event.preventDefault();
        scrollToIndex(index);
      },
      { signal },
    );
  });

  root.addEventListener(
    "keydown",
    (event) => {
      if (!root.contains(document.activeElement)) return;
      let next: number | null = null;
      if (event.key === "ArrowRight") next = Math.min(cards.length - 1, nearest + 1);
      else if (event.key === "ArrowLeft") next = Math.max(0, nearest - 1);
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = cards.length - 1;
      if (next === null || next === nearest) return;
      event.preventDefault();
      scrollToIndex(next);
      cards[next]?.focus({ preventScroll: true });
    },
    { signal },
  );

  reduceQuery.addEventListener(
    "change",
    () => {
      reduce = reduceQuery.matches;
      root.classList.toggle("is-reduced", reduce);
      apply();
    },
    { signal },
  );

  const observer = new ResizeObserver(() => schedule(true));
  if (header) observer.observe(header);
  observer.observe(copy);
  window.addEventListener("resize", () => schedule(true), { signal });
  window.visualViewport?.addEventListener("resize", () => schedule(true), { signal });
  window.addEventListener("scroll", onScroll, { passive: true, signal });

  render(0);
  announced = false;
  frame(false);
  root.classList.toggle("is-reduced", reduce);

  function destroy() {
    if (raf) cancelAnimationFrame(raf);
    observer.disconnect();
    ac.abort();
    delete root.dataset.mounted;
  }

  window.addEventListener("pagehide", destroy, { signal });
  return destroy;
}
