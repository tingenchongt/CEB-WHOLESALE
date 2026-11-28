const STEP_RATIO = 0.62;
const HOLD_RATIO = 0.23;

export function featurePosition(local: number, per: number, count: number, hold: number) {
  if (count <= 1 || per <= 0) return 0;
  const max = Math.max(0, (count - 1) * per + hold);
  const clamped = Math.min(Math.max(local, 0), max);
  return Math.min(count - 1, clamped / per);
}

function viewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

export function mountFeaturedScroll(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const sticky = root.querySelector<HTMLElement>("[data-feature-sticky]");
  const visual = root.querySelector<HTMLElement>("[data-feature-visual]");
  const title = root.querySelector<HTMLElement>("[data-feature-title]");
  const view = root.querySelector<HTMLAnchorElement>("[data-feature-view]");
  const quote = root.querySelector<HTMLAnchorElement>("[data-feature-quote]");
  const live = root.querySelector<HTMLElement>("[data-feature-live]");
  const cards = [...root.querySelectorAll<HTMLAnchorElement>("[data-feature-card]")];
  if (!sticky || !visual || !title || !view || !quote || !live || cards.length === 0) return () => {};

  const ac = new AbortController();
  const { signal } = ac;
  const header = document.querySelector<HTMLElement>(".site-header");
  const hero = document.querySelector<HTMLElement>(".hero");
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduce = reduceQuery.matches;
  let headerH = 0;
  let per = 0;
  let hold = 0;
  let position = 0;
  let nearest = 0;
  let announced = false;
  let raf = 0;
  let framing = false;

  function headerHeight() {
    if (!header) return 0;
    return Math.ceil(header.getBoundingClientRect().height);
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
    const box = visual.getBoundingClientRect();
    const cardH = Math.max(120, Math.min(box.height * 0.9, box.width * 0.72));
    const cardW = Math.min(box.width * 0.7, cardH * 0.82);
    for (const card of cards) {
      card.style.width = `${cardW}px`;
      card.style.height = `${cardH}px`;
    }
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
    const stageWidth = visual.clientWidth || root.clientWidth;
    cards.forEach((card, index) => {
      const delta = index - position;
      const distance = Math.abs(delta);
      const x = delta * stageWidth * (stageWidth < 700 ? 0.48 : 0.34);
      const depth = Math.min(distance, 2.6) * (reduce ? 24 : 150);
      const angle = Math.max(-18, Math.min(18, -delta * (reduce ? 2 : 12)));
      const scale = 1 / (1 + distance * 0.72);
      const opacity = distance > 1.35 ? Math.max(0, 1 - (distance - 1.35) / 0.85) : 1;
      card.style.transform = `translate3d(${x.toFixed(2)}px, 0, ${(-depth).toFixed(2)}px) translate(-50%, -50%) rotateY(${angle.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      card.style.opacity = opacity.toFixed(3);
      card.style.zIndex = String(200 - Math.round(distance * 40) + (delta > 0 ? 1 : 0));
      card.style.pointerEvents = opacity < 0.08 ? "none" : "auto";
    });
    const next = Math.round(position);
    if (next !== nearest) {
      nearest = next;
      render(next);
    }
    root.style.setProperty("--feature-position", position.toFixed(4));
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
