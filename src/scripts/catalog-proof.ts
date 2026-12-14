import { formatProof, parseProofPayload, proofChanged, type CatalogProof } from "../lib/proof-format.ts";

export const PROOF_DURATION = 1200;
export const PROOF_STAGGER = 80;
export const PROOF_VISIBLE = 0.3;

const COUNT_KEYS = ["products", "brands", "categories"] as const;

/** Ease-out count that lands on the exact integer. Elapsed time before zero stays at zero. */
export function nextProofValue(target: number, elapsed: number, duration = PROOF_DURATION): number {
  if (!Number.isFinite(target) || target < 0) return 0;
  if (elapsed <= 0) return 0;
  const progress = duration <= 0 ? 1 : Math.min(1, elapsed / duration);
  const eased = 1 - (1 - progress) ** 3;
  return Math.round(Math.min(target, target * eased));
}

export function staggeredProofValue(target: number, elapsed: number, index: number): number {
  return nextProofValue(target, elapsed - index * PROOF_STAGGER);
}

export function mountCatalogProof(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const stats = root.querySelector<HTMLElement>(".ceb-proof-stats");
  const figures = [...root.querySelectorAll<HTMLElement>("[data-proof]")];
  const counting = COUNT_KEYS.map((key) => figures.find((figure) => figure.dataset.proof === key)).filter((figure): figure is HTMLElement => !!figure);
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let generation = 0;
  let ratio = 0;
  let away = true;
  let played = false;
  let playing = false;
  let known: CatalogProof | null = null;

  function read(): CatalogProof | null {
    if (counting.length !== 3) return null;
    const next = {
      products: Number(counting[0]?.dataset.proofValue),
      brands: Number(counting[1]?.dataset.proofValue),
      categories: Number(counting[2]?.dataset.proofValue),
    };
    if (![next.products, next.brands, next.categories].every((value) => Number.isInteger(value) && value >= 0)) return null;
    return next;
  }

  function values(proof: CatalogProof): number[] {
    return [proof.products, proof.brands, proof.categories];
  }

  function visual(figure: HTMLElement, text: string) {
    const number = figure.querySelector<HTMLElement>("[data-proof-number]");
    if (!number) return;
    number.textContent = text;
    number.style.setProperty("--ceb-proof-width", `${Math.max(text.length, 1)}ch`);
    figure.removeAttribute("data-pending");
    figure.removeAttribute("aria-busy");
  }

  function announce(proof: CatalogProof) {
    counting.forEach((figure, index) => {
      const text = formatProof(values(proof)[index] ?? 0);
      const live = figure.querySelector<HTMLElement>("[data-proof-live]");
      if (live && live.textContent !== text) live.textContent = text;
      figure.querySelector<HTMLElement>("[data-proof-number]")?.style.setProperty("--ceb-proof-width", `${text.length}ch`);
    });
  }

  function showFinal(proof: CatalogProof) {
    counting.forEach((figure, index) => visual(figure, formatProof(values(proof)[index] ?? 0)));
    root.classList.add("is-countries-shown");
  }

  function zero() {
    for (const figure of counting) {
      if (!figure.hasAttribute("data-proof-value")) continue;
      visual(figure, "0");
    }
    root.classList.remove("is-countries-shown");
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    playing = false;
  }

  function tick(now: number, started: number, gen: number) {
    if (gen !== generation || !playing) return;
    const proof = read();
    if (!proof) return;
    let finished = true;
    counting.forEach((figure, index) => {
      const target = values(proof)[index] ?? 0;
      visual(figure, formatProof(staggeredProofValue(target, now - started, index)));
      if (now - started < index * PROOF_STAGGER + PROOF_DURATION) finished = false;
    });
    if (gen !== generation || !playing) return;
    if (!finished) frame = requestAnimationFrame((time) => tick(time, started, gen));
    else playing = false;
  }

  function play() {
    if (played || media.matches || ratio < PROOF_VISIBLE) return;
    if (!read()) return;
    played = true;
    playing = true;
    const gen = ++generation;
    zero();
    root.classList.add("is-countries-shown");
    const started = performance.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame((time) => tick(time, started, gen));
  }

  function reset() {
    if (away) return;
    away = true;
    played = false;
    generation += 1;
    stop();
    if (!media.matches) zero();
  }

  function apply(next: CatalogProof) {
    const changed = proofChanged(known, next);
    known = next;
    counting.forEach((figure, index) => {
      figure.dataset.proofValue = String(values(next)[index]);
    });
    announce(next);
    if (!changed) return;
    if (media.matches || (played && !playing)) showFinal(next);
    else if (!playing && !away && ratio >= PROOF_VISIBLE) play();
  }

  known = read();
  if (!media.matches) root.classList.add("is-motion");
  if (media.matches && known) showFinal(known);

    const observer = stats
    ? new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      ratio = entry?.intersectionRatio ?? 0;
      if (!entry?.isIntersecting || ratio === 0) {
        reset();
        return;
      }
      away = false;
      if (ratio >= PROOF_VISIBLE) play();
    }, { threshold: [0, PROOF_VISIBLE] })
    : null;
  if (stats && observer) observer.observe(stats);

  fetch("/api/catalog-figures", { headers: { Accept: "application/json" } })
    .then(async (response) => {
      if (!response.ok) throw new Error("unavailable");
      const next = parseProofPayload(await response.json());
      if (!next) throw new Error("unavailable");
      apply(next);
      if (!media.matches && !away && ratio >= PROOF_VISIBLE) play();
    })
    .catch(() => {
      if (known) return;
      for (const figure of counting) {
        const live = figure.querySelector<HTMLElement>("[data-proof-live]");
        if (live && live.textContent === "Loading") live.textContent = "Catalog figure unavailable";
      }
    });

  return () => {
    observer?.disconnect();
    stop();
    delete root.dataset.mounted;
    root.classList.remove("is-motion");
  };
}
