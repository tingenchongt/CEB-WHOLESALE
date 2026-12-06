export function mountHomepageSections(root: HTMLElement): () => void {
  const cleanups: Array<() => void> = [];
  root.querySelectorAll<HTMLElement>(".ceb-testimonials").forEach((section) => {
    const track = section.querySelector<HTMLElement>(".ceb-review-track");
    const prev = section.querySelector<HTMLButtonElement>("[data-ceb-prev]");
    const next = section.querySelector<HTMLButtonElement>("[data-ceb-next]");
    if (!track || !prev || !next) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    };
    const move = (direction: number) => {
      const card = track.querySelector<HTMLElement>(".ceb-review");
      const distance = (card?.getBoundingClientRect().width ?? track.clientWidth) + 20;
      track.scrollBy({ left: direction * distance, behavior: reduced.matches ? "auto" : "smooth" });
    };
    const onPrev = () => move(-1);
    const onNext = () => move(1);
    const onKey = (event: KeyboardEvent) => {
      if (event.target !== track) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    };
    prev.addEventListener("click", onPrev);
    next.addEventListener("click", onNext);
    track.addEventListener("scroll", update, { passive: true });
    track.addEventListener("keydown", onKey);
    const observer = new ResizeObserver(update);
    observer.observe(track);
    update();
    cleanups.push(() => {
      prev.removeEventListener("click", onPrev);
      next.removeEventListener("click", onNext);
      track.removeEventListener("scroll", update);
      track.removeEventListener("keydown", onKey);
      observer.disconnect();
    });
  });
  return () => cleanups.forEach((cleanup) => cleanup());
}
