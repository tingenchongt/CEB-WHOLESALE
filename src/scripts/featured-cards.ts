export function mountFeaturedCards(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const sticky = root.querySelector<HTMLElement>("[data-featured-sticky]");
  const viewport = root.querySelector<HTMLElement>("[data-featured-viewport]");
  const track = root.querySelector<HTMLElement>("[data-featured-track]");
  if (!sticky || !viewport || !track) return () => {};

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ac = new AbortController();
  const { signal } = ac;
  let frame = 0;
  let pinTop = 16;
  let maxShift = 0;

  function navBottom() {
    const nav = document.querySelector<HTMLElement>(".ceb-nav");
    if (!nav) return 16;
    return Math.max(16, Math.ceil(nav.getBoundingClientRect().bottom + 18));
  }

  function layout() {
    if (reduce.matches) {
      root.classList.remove("is-scroll");
      root.style.height = "";
      sticky.style.top = "";
      track.style.transform = "";
      maxShift = 0;
      return;
    }

    pinTop = navBottom();
    sticky.style.top = `${pinTop}px`;
    root.classList.add("is-scroll");
    maxShift = Math.max(0, Math.round(track.scrollWidth - viewport.clientWidth));
    if (maxShift < 8) {
      root.classList.remove("is-scroll");
      root.style.height = "";
      track.style.transform = "";
      return;
    }
    root.style.height = `${sticky.offsetHeight + maxShift}px`;
  }

  function apply() {
    if (!root.classList.contains("is-scroll") || maxShift < 8) return;
    const start = root.getBoundingClientRect().top + window.scrollY - pinTop;
    const travel = Math.max(1, root.offsetHeight - sticky.offsetHeight);
    const progress = Math.min(Math.max(window.scrollY - start, 0), travel) / travel;
    track.style.transform = `translate3d(${(-progress * maxShift).toFixed(2)}px, 0, 0)`;
  }

  function update() {
    frame = 0;
    layout();
    apply();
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

  viewport.addEventListener(
    "focusin",
    (event) => {
      if (!root.classList.contains("is-scroll") || maxShift < 8) return;
      const item = (event.target as HTMLElement | null)?.closest("li");
      if (!item) return;
      const view = viewport.getBoundingClientRect();
      const box = item.getBoundingClientRect();
      if (box.left >= view.left - 1 && box.right <= view.right + 1) return;
      const delta = box.left < view.left ? box.left - view.left : box.right - view.right;
      const start = root.getBoundingClientRect().top + window.scrollY - pinTop;
      const travel = Math.max(1, root.offsetHeight - sticky.offsetHeight);
      const current = Math.min(Math.max(window.scrollY - start, 0), travel);
      const next = Math.min(Math.max(current + delta * (travel / maxShift), 0), travel);
      window.scrollTo({ top: start + next, behavior: reduce.matches ? "auto" : "smooth" });
    },
    { signal },
  );

  const observer = new ResizeObserver(() => schedule());
  observer.observe(viewport);
  observer.observe(track);
  window.addEventListener("resize", schedule, { signal });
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
