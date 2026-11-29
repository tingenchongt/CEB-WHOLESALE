export function mountWhyCards(root: HTMLElement) {
  const cards = [...root.querySelectorAll<HTMLElement>("[data-why-card]")];
  const panels = cards.map((card) => card.querySelector<HTMLElement>(".ceb-why-panel"));
  if (cards.length === 0) return () => {};

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = window.matchMedia("(max-width: 799px)");
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let frame = 0;

  function plain() {
    return reduced.matches || narrow.matches;
  }

  function draw() {
    frame = 0;
    if (plain()) {
      cards.forEach((card, index) => {
        card.removeAttribute("data-active");
        const panel = panels[index];
        if (panel) panel.style.transform = "";
      });
      return;
    }

    cards.forEach((card, index) => {
      const panel = panels[index];
      const next = cards[index + 1];
      if (!panel) return;
      let cover = 0;
      if (next) {
        const box = card.getBoundingClientRect();
        const nextTop = next.getBoundingClientRect().top;
        cover = Math.max(0, Math.min(1, (box.top + box.height - nextTop) / Math.max(1, box.height)));
      }
      const scale = 1 - cover * 0.045;
      panel.style.transform = `scale(${scale})`;
    });

    const line = window.innerHeight * 0.42;
    let active = 0;
    cards.forEach((card, index) => {
      if (card.getBoundingClientRect().top <= line) active = index;
    });
    cards.forEach((card, index) => {
      card.toggleAttribute("data-active", index === active);
    });
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  window.addEventListener("scroll", requestDraw, { ...options, passive: true });
  window.addEventListener("resize", requestDraw, options);
  window.addEventListener("pageshow", requestDraw, options);
  reduced.addEventListener("change", requestDraw, options);
  narrow.addEventListener("change", requestDraw, options);
  const resize = new ResizeObserver(requestDraw);
  resize.observe(root);
  draw();

  return () => {
    controller.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
    cards.forEach((card, index) => {
      card.removeAttribute("data-active");
      const panel = panels[index];
      if (panel) panel.style.transform = "";
    });
  };
}
