export function mountCebHero(home: HTMLElement) {
  const rail = home.querySelector<HTMLElement>(".ceb-link-rail");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const controller = new AbortController();
  const options = { signal: controller.signal };

  let navFrame = 0;
  let clearTimer = 0;
  let selected: HTMLElement | null = null;
  const root = document.documentElement;
  function navActive() {
    if (!rail) return false;
    if (rail.querySelector("a:focus-visible")) return true;
    return finePointer.matches && rail.matches(":hover");
  }
  function paintNav() {
    navFrame = 0;
    if (!rail) return;
    const link =
      rail.querySelector<HTMLElement>("a:focus-visible") ||
      (finePointer.matches ? rail.querySelector<HTMLElement>("a:hover") : null);
    const active = navActive();
    if (link) {
      if (selected !== link) selected?.removeAttribute("data-ceb-hot");
      selected = link;
      const railBox = rail.getBoundingClientRect();
      const box = link.getBoundingClientRect();
      rail.style.setProperty("--ceb-pill-left", `${box.left - railBox.left}px`);
      rail.style.setProperty("--ceb-pill-top", `${box.top - railBox.top}px`);
      rail.style.setProperty("--ceb-pill-width", `${box.width}px`);
      rail.style.setProperty("--ceb-pill-height", `${box.height}px`);
      link.setAttribute("data-ceb-hot", "");
    } else if (!active) {
      selected?.removeAttribute("data-ceb-hot");
      selected = null;
    }
    home.toggleAttribute("data-ceb-nav-active", active);
    root.toggleAttribute("data-nav-blur", active);
  }
  function queueNav() {
    window.clearTimeout(clearTimer);
    if (navActive()) {
      if (!navFrame) navFrame = requestAnimationFrame(paintNav);
      return;
    }
    clearTimer = window.setTimeout(() => {
      if (!navFrame) navFrame = requestAnimationFrame(paintNav);
    }, 32);
  }
  function measure() {
    queueNav();
  }

  const sizes = new ResizeObserver(measure);
  if (rail) sizes.observe(rail);
  window.addEventListener("resize", measure, options);
  window.addEventListener("pageshow", measure, options);
  for (const name of ["pointerover", "pointerout", "focusin", "focusout"] as const) {
    rail?.addEventListener(name, queueNav, options);
  }

  const toggle = home.querySelector<HTMLButtonElement>(".ceb-menu");
  const menu = home.querySelector<HTMLElement>("#home-menu");
  const nav = home.querySelector<HTMLElement>(".ceb-nav");
  const setMenu = (open: boolean) => {
    menu?.classList.toggle("is-open", open);
    toggle?.setAttribute("aria-expanded", open ? "true" : "false");
  };
  toggle?.addEventListener(
    "click",
    () => setMenu(toggle.getAttribute("aria-expanded") !== "true"),
    options,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || toggle?.getAttribute("aria-expanded") !== "true") return;
      setMenu(false);
      toggle.focus();
    },
    options,
  );
  document.addEventListener(
    "click",
    (event) => {
      if (!nav?.contains(event.target as Node)) setMenu(false);
    },
    options,
  );

  measure();

  return () => {
    controller.abort();
    sizes.disconnect();
    cancelAnimationFrame(navFrame);
    window.clearTimeout(clearTimer);
    selected?.removeAttribute("data-ceb-hot");
    home.removeAttribute("data-ceb-nav-active");
    root.removeAttribute("data-nav-blur");
  };
}
