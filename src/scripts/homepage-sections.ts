export function mountHomepageSections(root: HTMLElement): () => void {
  const cleanups: Array<() => void> = [];
  root.querySelectorAll<HTMLElement>(".ceb-testimonials").forEach((section) => {
    const slides = [...section.querySelectorAll<HTMLElement>("[data-testimonial]")];
    const prev = section.querySelector<HTMLButtonElement>("[data-ceb-prev]");
    const next = section.querySelector<HTMLButtonElement>("[data-ceb-next]");
    const region = section.querySelector<HTMLElement>("#ceb-reviews");
    if (slides.length < 2 || !prev || !next || !region) return;

    let index = 0;
    const show = (nextIndex: number) => {
      index = (nextIndex + slides.length) % slides.length;
      slides.forEach((slide, slideIndex) => {
        const active = slideIndex === index;
        slide.classList.toggle("is-active", active);
        if (active) slide.removeAttribute("aria-hidden");
        else slide.setAttribute("aria-hidden", "true");
      });
    };
    const onPrev = () => show(index - 1);
    const onNext = () => show(index + 1);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      show(event.key === "ArrowRight" ? index + 1 : index - 1);
    };
    prev.addEventListener("click", onPrev);
    next.addEventListener("click", onNext);
    region.addEventListener("keydown", onKey);
    cleanups.push(() => {
      prev.removeEventListener("click", onPrev);
      next.removeEventListener("click", onNext);
      region.removeEventListener("keydown", onKey);
    });
  });
  return () => cleanups.forEach((cleanup) => cleanup());
}
