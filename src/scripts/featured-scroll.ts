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

/** How far the active product has moved toward the next or previous step, from 0 to 1. */
export function featureExit(position: number, index: number) {
  return Math.max(0, Math.min(1, Math.abs(position - index) * 2));
}

function viewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

export function mountFeaturedScroll(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const sticky = root.querySelector<HTMLElement>("[data-feature-sticky]");
  const runway = root.querySelector<HTMLElement>("[data-feature-runway]");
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
  let focusOnActive = false;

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

  function fitTitles() {
    const stageWidth = sticky.getBoundingClientRect().width;
    if (stageWidth < 200) return;
    const portion = stageWidth < 760 ? 0.84 : 0.7;
    const target = stageWidth * portion;
    cards.forEach((card) => {
      const title = card.querySelector<HTMLElement>(".ceb-feature-scene__title");
      if (!title) return;
      title.style.fontSize = "100px";
      const range = document.createRange();
      range.selectNodeContents(title);
      const measured = range.getBoundingClientRect().width;
      if (measured < 1) return;
      const size = (100 * target) / measured;
      title.style.fontSize = `${Math.round(size * 100) / 100}px`;
    });
  }

  function layout() {
    pinTop = navBottom();
    document.documentElement.style.setProperty("--header-h", `${pinTop}px`);
    sticky.style.top = `${pinTop}px`;
    const usable = Math.max(320, viewportHeight() - pinTop);
    const steps = Math.max(0, cards.length - 1);
    per = steps === 0 ? 0 : usable * STEP_RATIO;
    hold = steps === 0 ? 0 : usable * HOLD_RATIO;
    const distance = sticky.offsetHeight + steps * per + hold;
    if (runway) {
      runway.style.height = `${distance}px`;
      root.style.height = "";
    } else {
      root.style.height = `${distance}px`;
    }
    fitTitles();
  }

  function paint(active: number) {
    cards.forEach((card, index) => {
      const on = index === active;
      card.dataset.position = on ? "active" : "hidden";
      const links = card.querySelectorAll<HTMLAnchorElement>("a");
      const prev = card.querySelector<HTMLButtonElement>("[data-feature-prev]");
      const next = card.querySelector<HTMLButtonElement>("[data-feature-next]");
      if (prev) prev.disabled = active <= 0;
      if (next) next.disabled = active >= cards.length - 1;
      if (on) {
        card.querySelectorAll("img").forEach((img) => {
          if (img.loading !== "eager") img.loading = "eager";
          if (!img.complete && img.src) img.src = img.src;
        });
        card.setAttribute("aria-current", "true");
        card.removeAttribute("aria-hidden");
        links.forEach((link) => link.removeAttribute("tabindex"));
        if (focusOnActive) {
          focusOnActive = false;
          const link = links[0];
          requestAnimationFrame(() => link?.focus({ preventScroll: true }));
        }
      } else {
        card.removeAttribute("aria-current");
        card.setAttribute("aria-hidden", "true");
        links.forEach((link) => link.setAttribute("tabindex", "-1"));
      }
    });
    nearest = active;
  }

  function apply() {
    const local = Math.max(0, readLocal());
    position = featurePosition(local, per, cards.length, hold);
    const active = Math.round(position);
    const reduced = reduce.matches;
    if (reduced) resetPointer();
    cards.forEach((card, index) => {
      const exit = reduced || index !== active ? 0 : featureExit(position, index);
      card.style.setProperty("--exit", exit.toFixed(4));
    });
    if (active !== nearest) paint(active);
  }

  function movePointer(event: PointerEvent) {
    if (event.pointerType !== "mouse" || reduce.matches) return;
    const stage = (event.target as HTMLElement).closest<HTMLElement>("[data-feature-card]");
    if (!stage || stage.dataset.position !== "active") return;
    const bounds = stage.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    stage.style.setProperty("--pointer-x", `${x * 14}px`);
    stage.style.setProperty("--pointer-y", `${y * 10}px`);
  }

  function resetPointer() {
    cards.forEach((card) => {
      card.style.setProperty("--pointer-x", "0px");
      card.style.setProperty("--pointer-y", "0px");
    });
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
        const target = event.target;
        if (target instanceof Element && target.closest("a, button")) return;
        if (index === nearest && Math.abs(index - position) < 0.35) return;
        event.preventDefault();
        scrollToIndex(index);
      },
      { signal },
    );
  });

  root.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-feature-prev]")) {
        event.preventDefault();
        scrollToIndex(nearest - 1);
      } else if (target.closest("[data-feature-next]")) {
        event.preventDefault();
        scrollToIndex(nearest + 1);
      }
    },
    { signal },
  );

  root.addEventListener("pointermove", movePointer, { signal });
  root.addEventListener("pointerleave", resetPointer, { signal });
  root.addEventListener("pointercancel", resetPointer, { signal });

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
      focusOnActive = true;
      scrollToIndex(next);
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
  document.fonts?.ready.then(() => {
    if (!signal.aborted) schedule();
  });

  function destroy() {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    ac.abort();
    delete root.dataset.mounted;
  }

  window.addEventListener("pagehide", destroy, { signal });
  return destroy;
}
