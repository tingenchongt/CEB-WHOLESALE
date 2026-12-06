export const PROOF_DURATION = 700;

export function nextProofValue(target: number, elapsed: number, duration = PROOF_DURATION): number {
  if (!Number.isFinite(target) || target < 0) return 0;
  const progress = duration <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / duration));
  const eased = 1 - (1 - progress) ** 3;
  return Math.round(target * eased);
}

export function mountCatalogProof(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";
  const figures = [...root.querySelectorAll<HTMLElement>("[data-proof]")];
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let started = false;
  let visible = false;

  function show(figure: HTMLElement, value: number, announce: boolean) {
    const number = figure.querySelector<HTMLElement>("[data-proof-number]");
    if (number) number.textContent = String(value);
    figure.removeAttribute("data-pending");
    figure.removeAttribute("aria-busy");
    if (!announce) return;
    const live = figure.querySelector<HTMLElement>("[data-proof-live]");
    if (live) live.textContent = String(value);
  }

  function paint(elapsed: number, announce: boolean) {
    for (const figure of figures) {
      if (figure.dataset.proof === "quote" || !figure.hasAttribute("data-proof-value")) continue;
      const target = Number(figure.dataset.proofValue);
      show(figure, nextProofValue(target, elapsed), announce);
    }
  }

  function run() {
    if (started || !visible) return;
    if (figures.some((figure) => figure.dataset.proof === "products" && !figure.hasAttribute("data-proof-value"))) return;
    started = true;
    if (media.matches) {
      paint(PROOF_DURATION, true);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      paint(elapsed, elapsed >= PROOF_DURATION);
      if (elapsed < PROOF_DURATION) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting === true;
    if (visible) run();
  }, { threshold: 0.35 });
  observer.observe(root);

  fetch("/api/catalog-figures/", { headers: { Accept: "application/json" } })
    .then(async (response) => {
      if (!response.ok) throw new Error("unavailable");
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object") throw new Error("unavailable");
      const record = payload as Record<string, unknown>;
      for (const key of ["products", "brands", "categories"] as const) {
        const value = record[key];
        if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error("unavailable");
        const figure = figures.find((item) => item.dataset.proof === key);
        if (!figure) continue;
        figure.dataset.proofValue = String(value);
      }
      if (media.matches) {
        started = true;
        paint(PROOF_DURATION, true);
        return;
      }
      if (visible) run();
    })
    .catch(() => {
      for (const figure of figures) {
        if (figure.dataset.proof === "quote") continue;
        const live = figure.querySelector<HTMLElement>("[data-proof-live]");
        if (live && !figure.hasAttribute("data-proof-value")) live.textContent = "Catalog figure unavailable";
      }
    });

  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    delete root.dataset.mounted;
  };
}
