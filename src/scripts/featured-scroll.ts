const STEP_RATIO = 0.62;
const HOLD_RATIO = 0.23;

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

function viewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

export function mountFeaturedScroll(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const sticky = root.querySelector<HTMLElement>("[data-feature-sticky]");
  const cards = [...root.querySelectorAll<HTMLElement>("[data-feature-card]")];
  if (!sticky || cards.length === 0) return () => {};

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ac = new AbortController();
  const { signal } = ac;
  let frame = 0;
  let pinTop = 16;
  let per = 0;
  let hold = 0;
  let position = 0;
  let nearest = -1;

  function navBottom() {
    const nav = document.querySelector<HTMLElement>(".ceb-nav");
    if (!nav) return 16;
    return Math.max(16, Math.ceil(nav.getBoundingClientRect().bottom + 12));
  }

  function readLocal() {
    return pinTop - root.getBoundingClientRect().top;
  }

  function scrollTopFor(index: number) {
    const pageTop = root.getBoundingClientRect().top + window.scrollY;
    return pageTop - pinTop + index * per;
  }

  function layout() {
    pinTop = navBottom();
    document.documentElement.style.setProperty("--header-h", `${pinTop}px`);
    sticky.style.top = `${pinTop}px`;
    const usable = Math.max(320, viewportHeight() - pinTop);
    const steps = Math.max(0, cards.length - 1);
    per = steps === 0 ? 0 : usable * STEP_RATIO;
    hold = steps === 0 ? 0 : usable * HOLD_RATIO;
    root.style.height = `${sticky.offsetHeight + steps * per + hold}px`;
  }

  function paint(active: number) {
    cards.forEach((card, index) => {
      const place = cardPosition(index, active);
      card.dataset.position = place;
      const links = card.querySelectorAll<HTMLAnchorElement>("a");
      if (place === "active") {
        card.setAttribute("aria-current", "true");
        card.removeAttribute("aria-hidden");
        links.forEach((link) => link.removeAttribute("tabindex"));
      } else {
        card.removeAttribute("aria-current");
        links.forEach((link) => link.setAttribute("tabindex", "-1"));
        if (place === "hidden") card.setAttribute("aria-hidden", "true");
        else card.removeAttribute("aria-hidden");
      }
    });
    nearest = active;
  }

  function apply() {
    position = featurePosition(readLocal(), per, cards.length, hold);
    const active = Math.round(position);
    if (active !== nearest) paint(active);
  }

  function update() {
    frame = 0;
    layout();
    apply();
    root.classList.add("is-ready");
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(update);
  }

  function onScroll() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      apply();
    });
  }

  function scrollToIndex(index: number) {
    const next = Math.max(0, Math.min(cards.length - 1, index));
    window.scrollTo({
      top: scrollTopFor(next),
      behavior: reduce.matches ? "auto" : "smooth",
    });
  }

  cards.forEach((card, index) => {
    card.addEventListener(
      "click",
      (event) => {
        if (index === nearest && Math.abs(index - position) < 0.35) return;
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
      cards[next]?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
    },
    { signal },
  );

  const observer = new ResizeObserver(() => schedule());
  observer.observe(sticky);
  window.addEventListener("resize", schedule, { signal });
  window.visualViewport?.addEventListener("resize", schedule, { signal });
  window.addEventListener("scroll", onScroll, { passive: true, signal });
  reduce.addEventListener("change", schedule, { signal });
  update();

  function destroy() {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    ac.abort();
    delete root.dataset.mounted;
  }

  window.addEventListener("pagehide", destroy, { signal });
  return destroy;
}
