const VARS = [
  "--hero-y",
  "--hero-opacity",
  "--frame-inset",
  "--frame-radius",
  "--warehouse-scale",
  "--warehouse-blur",
  "--warehouse-shade",
  "--white-y",
] as const;

export function mountCebScrollStory(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>(".ceb-scroll-stage");
  const hero = root.querySelector<HTMLElement>(".ceb-scroll-hero");
  const sentence = root.querySelector<HTMLElement>("[data-scroll-words]");
  const lines = [...root.querySelectorAll<HTMLElement>("[data-scroll-line]")];
  const book = root.querySelector<HTMLElement>(":scope > .ceb-book");
  if (!stage || !hero || !sentence) return () => {};

  const scrollMotion = window.matchMedia("(min-width: 800px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)");
  const originalText = sentence.textContent?.trim() ?? "";
  const words = originalText.split(/\s+/).filter(Boolean).map((word) => {
    const span = document.createElement("span");
    span.textContent = word;
    return span;
  });
  sentence.replaceChildren();
  words.forEach((word, index) => {
    sentence.append(word);
    if (index < words.length - 1) sentence.append(" ");
  });

  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const range = (value: number, start: number, end: number) =>
    clamp((value - start) / (end - start));
  const smooth = (value: number) => value * value * (3 - 2 * value);

  let frame = 0;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const page = document.documentElement;

  function draw() {
    frame = 0;
    if (!scrollMotion.matches) {
      root.removeAttribute("data-scroll-ready");
      page.removeAttribute("data-ceb-scroll");
      root.style.cssText = "";
      hero.inert = false;
      if (book) book.inert = false;
      words.forEach((word) => word.removeAttribute("style"));
      lines.forEach((line) => line.removeAttribute("style"));
      return;
    }

    page.setAttribute("data-ceb-scroll", "");
    root.setAttribute("data-scroll-ready", "");

    const height = stage.getBoundingClientRect().height || window.innerHeight;
    const travel = Math.max(1, root.offsetHeight - height);
    const progress = clamp(-root.getBoundingClientRect().top / travel);
    const set = (name: string, value: string) => root.style.setProperty(name, value);

    const exit = range(progress, 0, 0.18);
    set("--hero-y", `${-exit * height * 1.15}px`);
    set("--hero-opacity", `${1 - range(progress, 0.12, 0.18)}`);
    set("--frame-inset", `${24 * (1 - exit)}px`);
    set("--frame-radius", `${40 * (1 - exit)}px`);
    const gone = exit > 0.98;
    hero.inert = gone;
    if (book) book.inert = gone;

    const zoom = range(progress, 0.18, 0.56);
    set("--warehouse-scale", `${1 + zoom * 0.18}`);
    set("--warehouse-blur", `${zoom * 8}px`);
    set("--warehouse-shade", `${0.12 + zoom * 0.42}`);

    words.forEach((word, index) => {
      const start = 0.25 + (index / words.length) * 0.2;
      const reveal = smooth(range(progress, start, start + 0.045));
      word.style.opacity = `${reveal}`;
      word.style.filter = `blur(${(1 - reveal) * 7}px)`;
      word.style.transform = `translateY(${(1 - reveal) * 10}px)`;
    });

    const white = range(progress, 0.56, 0.7);
    set("--white-y", `${100 * (1 - white)}%`);

    const enter = smooth(range(progress, 0.65, 0.76));
    const disperse = smooth(range(progress, 0.8, 0.98));
    lines.forEach((line, index) => {
      const direction = index === 0 ? -1 : 1;
      const offset = direction * ((1 - enter) * 26 + disperse * 70);
      line.style.transform = `translateX(${offset}vw)`;
      line.style.opacity = `${enter * (1 - disperse)}`;
      line.style.filter = `blur(${(1 - enter) * 10 + disperse * 8}px)`;
    });
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  window.addEventListener("scroll", requestDraw, { ...options, passive: true });
  window.addEventListener("resize", requestDraw, options);
  window.addEventListener("pageshow", requestDraw, options);
  scrollMotion.addEventListener("change", requestDraw, options);
  const resize = new ResizeObserver(requestDraw);
  resize.observe(root);
  resize.observe(stage);
  draw();

  return () => {
    controller.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
    root.removeAttribute("data-scroll-ready");
    page.removeAttribute("data-ceb-scroll");
    VARS.forEach((name) => root.style.removeProperty(name));
    hero.inert = false;
    if (book) book.inert = false;
    sentence.textContent = originalText;
    lines.forEach((line) => line.removeAttribute("style"));
  };
}
