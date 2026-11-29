export function mountCebHero(home: HTMLElement) {
  const scene = home.querySelector<HTMLElement>(".ceb-story");
  const photo = scene?.querySelector<HTMLElement>(".ceb-backdrop");
  if (!scene || !photo) return () => {};

  const rail = home.querySelector<HTMLElement>(".ceb-link-rail");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let frame = 0;
  let sceneVisible = true;
  let travel = 0;
  let inset = 0;

  function paintExit() {
    frame = 0;
    const distance = inset - scene.getBoundingClientRect().top;
    const progress = travel > 0 ? Math.min(1, Math.max(0, distance / travel)) : 0;
    const shade = (progress * 0.54).toFixed(3);
    if (photo.style.getPropertyValue("--ceb-darken") !== shade) {
      photo.style.setProperty("--ceb-darken", shade);
    }
  }
  function onScroll() {
    if (sceneVisible && travel > 0 && !frame) frame = requestAnimationFrame(paintExit);
  }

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
      const box = link.getBoundingClientRect();
      rail.style.setProperty("--ceb-pill-left", `${box.left - rail.getBoundingClientRect().left}px`);
      rail.style.setProperty("--ceb-pill-width", `${box.width}px`);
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
    const style = getComputedStyle(photo);
    inset = parseFloat(style.top) || 0;
    travel = style.position === "sticky" ? Math.max(0, scene.offsetHeight - photo.offsetHeight) : 0;
    if (frame) cancelAnimationFrame(frame);
    paintExit();
    queueNav();
  }

  const visibility = new IntersectionObserver(([entry]) => {
    sceneVisible = entry.isIntersecting;
    if (sceneVisible) onScroll();
  });
  visibility.observe(scene);
  const sizes = new ResizeObserver(measure);
  sizes.observe(scene);
  sizes.observe(photo);
  if (rail) sizes.observe(rail);
  window.addEventListener("scroll", onScroll, { ...options, passive: true });
  window.addEventListener("resize", measure, options);
  window.addEventListener("pageshow", measure, options);
  motion.addEventListener("change", measure, options);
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
      if (event.key === "Escape") setMenu(false);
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
    visibility.disconnect();
    sizes.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(navFrame);
    window.clearTimeout(clearTimer);
    selected?.removeAttribute("data-ceb-hot");
    home.removeAttribute("data-ceb-nav-active");
    root.removeAttribute("data-nav-blur");
    photo.style.removeProperty("--ceb-darken");
  };
}
