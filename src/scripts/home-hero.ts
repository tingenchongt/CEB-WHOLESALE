export function mountHomeHero(root: HTMLElement) {
  const html = document.documentElement;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || window.scrollY > 40) html.classList.add("hero-skip");

  const shade = root.querySelector<HTMLElement>("[data-hero-shade]");
  const about = root.querySelector<HTMLElement>(".about-intro");
  const onScroll = () => {
    if (!shade || !about || reduce) return;
    const top = about.getBoundingClientRect().top;
    const start = window.innerHeight * 0.88;
    const end = Math.min(window.innerHeight * 0.46, 420);
    const progress = Math.min(1, Math.max(0, (start - top) / (start - end)));
    shade.style.opacity = String(progress * 0.62);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const pill = document.querySelector<HTMLElement>(".nav-pill");
  const highlight = pill?.querySelector<HTMLElement>(".nav-highlight");
  const links = [...(pill?.querySelectorAll<HTMLAnchorElement>(".nav-links a") ?? [])];
  const placeHighlight = (link: HTMLElement) => {
    if (!highlight || !highlight.parentElement) return;
    const base = highlight.parentElement.getBoundingClientRect();
    const box = link.getBoundingClientRect();
    highlight.style.opacity = "1";
    highlight.style.width = `${box.width}px`;
    highlight.style.height = `${box.height}px`;
    highlight.style.transform = `translate(${box.left - base.left}px, ${box.top - base.top}px)`;
  };
  const hideHighlight = () => {
    if (highlight) highlight.style.opacity = "0";
  };
  for (const link of links) {
    link.addEventListener("mouseenter", () => placeHighlight(link));
    link.addEventListener("focus", () => placeHighlight(link));
  }
  pill?.addEventListener("mouseleave", hideHighlight);
  pill?.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !pill.contains(next)) hideHighlight();
  });

  const toggle = document.querySelector<HTMLButtonElement>(".menu-toggle");
  const menu = document.getElementById("home-menu");
  const setMenu = (open: boolean) => {
    menu?.classList.toggle("is-open", open);
    toggle?.setAttribute("aria-expanded", open ? "true" : "false");
  };
  toggle?.addEventListener("click", () => {
    setMenu(toggle.getAttribute("aria-expanded") !== "true");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setMenu(false);
  });
  document.addEventListener("click", (event) => {
    if (!pill?.contains(event.target as Node)) setMenu(false);
  });

  const pause = root.querySelector<HTMLButtonElement>("[data-brand-pause]");
  const track = root.querySelector<HTMLElement>("[data-brand-track]");
  pause?.addEventListener("click", () => {
    const paused = track?.classList.toggle("is-paused") ?? false;
    pause.setAttribute("aria-pressed", paused ? "true" : "false");
    pause.setAttribute("aria-label", paused ? "Play brand movement" : "Pause brand movement");
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) html.classList.add("hero-skip");
  });
}
