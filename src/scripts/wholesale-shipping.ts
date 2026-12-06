/** Play the shipping entrance once, the first time the scene is about 20% visible. */
export function mountWholesaleShipping(section: HTMLElement) {
  if (section.dataset.mounted === "true") return () => {};
  section.dataset.mounted = "true";

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scene = section.querySelector<HTMLElement>(".ceb-shipping__scene") ?? section;
  let played = false;

  const settle = () => {
    section.classList.remove("is-armed");
    section.classList.add("is-entered");
  };

  if (media.matches) {
    settle();
    return () => {
      delete section.dataset.mounted;
    };
  }

  const play = () => {
    if (played || media.matches) {
      if (media.matches) settle();
      return;
    }
    played = true;
    observer.disconnect();
    const freshlyArmed = !section.classList.contains("is-armed");
    section.classList.add("is-armed");
    if (freshlyArmed) void section.offsetWidth;
    requestAnimationFrame(() => {
      if (media.matches) {
        settle();
        return;
      }
      section.classList.add("is-entered");
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.2)) play();
    },
    { threshold: [0.2] },
  );

  observer.observe(scene);
  media.addEventListener("change", play);

  return () => {
    observer.disconnect();
    media.removeEventListener("change", play);
    delete section.dataset.mounted;
  };
}
