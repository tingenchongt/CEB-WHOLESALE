import { layoutFor, posterPose, type RingLayout } from "../lib/ring-layout";

const TAU = Math.PI * 2;
const COAST_FOLLOW = 48;
const COAST_TAU = 580;
const GLIDE_MS = 820;
const MAX_VELOCITY = 0.0048;

function nearestIndex(rotation: number, count: number) {
  const index = Math.round((-rotation / TAU) * count);
  return ((index % count) + count) % count;
}

function rotationFor(index: number, count: number, rotation: number) {
  const base = -(index / count) * TAU;
  const turn = Math.round((rotation - base) / TAU);
  return base + turn * TAU;
}

export function mountRingCarousel(root: HTMLElement) {
  if (root.dataset.mounted === "true") return () => {};
  root.dataset.mounted = "true";

  const scene = root.querySelector<HTMLElement>("[data-scene]");
  const tilt = root.querySelector<HTMLElement>("[data-tilt]");
  const lock = root.querySelector<HTMLElement>("[data-lock]");
  const fit = root.querySelector<HTMLElement>("[data-fit]");
  const title = root.querySelector<HTMLElement>("[data-title]");
  const view = root.querySelector<HTMLAnchorElement>("[data-view]");
  const previewLink = root.querySelector<HTMLAnchorElement>("[data-preview-link]");
  const previewImg = root.querySelector<HTMLImageElement>("[data-preview]");
  const spare = root.querySelector<HTMLImageElement>("[data-preview-spare]");
  const live = root.querySelector<HTMLElement>("[data-live]");
  const posters = [...root.querySelectorAll<HTMLButtonElement>("[data-poster]")];
  if (!scene || !tilt || !lock || !fit || !title || !view || !previewLink || !previewImg || !spare || !live || posters.length === 0) {
    return () => {};
  }

  previewImg.classList.add("is-shown");
  let shown = previewImg;
  let hidden = spare;

  const ac = new AbortController();
  const { signal } = ac;
  let raf = 0;
  let dead = false;
  let layout: RingLayout = layoutFor(fit.clientWidth || root.clientWidth || 1440, posters.length);
  let rotation = 0;
  let target = 0;
  let velocity = 0;
  let spin = 0;
  let lastRotation = 0;
  let mode: "idle" | "drag" | "coast" | "glide" = "idle";
  let dragging = false;
  let tracking = false;
  let suppressClick = false;
  let pointerId = -1;
  let startX = 0;
  let startY = 0;
  let grabX = 0;
  let grabRotation = 0;
  let lastFrame = 0;
  let shownIndex = 0;
  let announced = false;
  let pinned: number | null = 0;
  let fadeToken = 0;
  let tween: { from: number; to: number; start: number; dur: number } | null = null;
  const trail: { x: number; t: number }[] = [];

  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduce = reduceQuery.matches;

  function applyVars() {
    root.style.setProperty("--preview-w", `${layout.previewWidth}px`);
    root.style.setProperty("--title-h", `${layout.titleHeight}px`);
    root.style.setProperty("--pad-top", `${layout.padTop}px`);
    root.style.setProperty("--stage-h", `${layout.stageHeight}px`);
    root.style.setProperty("--ring-y", `${layout.ringY}px`);
    root.style.setProperty("--poster-w", `${layout.posterWidth}px`);
    root.classList.toggle("is-compact", layout.compact);
    root.classList.toggle("is-reduced", reduce);
  }

  function applyPosters() {
    const count = posters.length;
    for (let index = 0; index < count; index += 1) {
      const pose = posterPose(index, count, rotation, layout);
      const poster = posters[index];
      poster.style.transform = pose.transform;
      poster.style.opacity = pose.opacity;
      poster.style.zIndex = String(pose.zIndex);
    }
  }

  function showPreview(image: string, alt: string) {
    if (shown.getAttribute("src") === image) return;
    const token = ++fadeToken;
    const incoming = hidden;
    const outgoing = shown;
    const fast = reduce || Math.abs(spin) > 0.0022;
    const reveal = () => {
      if (token !== fadeToken || incoming.dataset.want !== image) return;
      incoming.alt = alt;
      incoming.removeAttribute("aria-hidden");
      outgoing.alt = "";
      outgoing.setAttribute("aria-hidden", "true");
      if (fast) {
        incoming.style.transition = "none";
        outgoing.style.transition = "none";
      }
      incoming.classList.add("is-shown");
      outgoing.classList.remove("is-shown");
      shown = incoming;
      hidden = outgoing;
      if (fast) {
        requestAnimationFrame(() => {
          incoming.style.transition = "";
          outgoing.style.transition = "";
        });
      }
    };
    incoming.dataset.want = image;
    incoming.alt = "";
    if (incoming.getAttribute("src") === image && incoming.complete && incoming.naturalWidth > 0) reveal();
    else {
      incoming.addEventListener("load", reveal, { once: true, signal });
      incoming.src = image;
    }
  }

  function renderActive(moveFocus: boolean) {
    const index = pinned ?? nearestIndex(rotation, posters.length);
    const poster = posters[index];
    const changed = index !== shownIndex;
    shownIndex = index;
    if (changed) {
      const label = poster.dataset.title ?? "";
      const href = poster.dataset.href ?? "#";
      const image = poster.dataset.image ?? "";
      const alt = poster.dataset.alt ?? "";
      title.textContent = label;
      view.href = href;
      previewLink.href = href;
      previewLink.dataset.label = label;
      previewLink.classList.remove("is-missing");
      showPreview(image, alt);
      if (announced) live.textContent = `${label} selected`;
      announced = true;
    }
    posters.forEach((el, posterIndex) => {
      if (posterIndex === index) el.setAttribute("aria-current", "true");
      else el.removeAttribute("aria-current");
      if (!dragging) el.tabIndex = posterIndex === index ? 0 : -1;
    });
    if (moveFocus) poster.focus();
  }

  function ensureLoop() {
    if (raf || dead) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    const dt = Math.min(34, now - lastFrame);
    lastFrame = now;
    let moving = false;

    if (reduce) {
      if (tween) rotation = tween.to;
      tween = null;
      rotation = mode === "glide" ? rotation : target;
      target = rotation;
      velocity = 0;
      mode = "idle";
    } else if (tween && mode === "glide") {
      const progress = Math.min(1, (now - tween.start) / tween.dur);
      const eased = 1 - (1 - progress) ** 4;
      rotation = tween.from + (tween.to - tween.from) * eased;
      if (progress >= 1) {
        rotation = tween.to;
        target = rotation;
        tween = null;
        mode = "idle";
      } else moving = true;
    } else if (mode === "drag") {
      rotation = target;
      moving = true;
    } else {
      if (mode === "coast") {
        target += velocity * dt;
        velocity *= Math.exp(-dt / COAST_TAU);
        if (Math.abs(velocity) < 0.0000012) velocity = 0;
      }
      const follow = 1 - Math.exp(-dt / COAST_FOLLOW);
      rotation += (target - rotation) * follow;
      const caught = Math.abs(target - rotation) < 0.00002 && velocity === 0;
      moving = !caught;
      if (caught) mode = "idle";
    }

    spin = dt > 0 ? (rotation - lastRotation) / dt : 0;
    lastRotation = rotation;
    applyPosters();
    renderActive(false);
    raf = moving ? requestAnimationFrame(tick) : 0;
  }

  function selectIndex(index: number, moveFocus: boolean) {
    const count = posters.length;
    const next = ((index % count) + count) % count;
    pinned = next;
    velocity = 0;
    const dest = rotationFor(next, count, rotation);
    target = dest;
    if (reduce || Math.abs(dest - rotation) < 0.0001) {
      rotation = dest;
      tween = null;
      mode = "idle";
    } else {
      tween = { from: rotation, to: dest, start: performance.now(), dur: GLIDE_MS };
      mode = "glide";
    }
    renderActive(moveFocus);
    ensureLoop();
  }

  function pixelsToAngle(dx: number) {
    return dx / layout.radius;
  }

  function measure() {
    const width = fit.clientWidth || root.clientWidth;
    if (width < 1) return;
    layout = layoutFor(width, posters.length);
    applyVars();
    applyPosters();
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || tracking) return;
    suppressClick = false;
    tracking = true;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    dragging = false;
    velocity = 0;
    if (mode === "coast") {
      target = rotation;
      mode = "idle";
    }
    trail.length = 0;
    trail.push({ x: event.clientX, t: performance.now() });
  }

  function onPointerMove(event: PointerEvent) {
    if (!tracking || event.pointerId !== pointerId) return;
    const totalX = event.clientX - startX;
    const totalY = event.clientY - startY;
    if (!dragging) {
      if (Math.abs(totalX) < 8 && Math.abs(totalY) < 8) return;
      if (Math.abs(totalY) > Math.abs(totalX)) {
        tracking = false;
        return;
      }
      dragging = true;
      tween = null;
      pinned = null;
      grabX = startX;
      grabRotation = rotation;
      mode = "drag";
      scene.classList.add("is-dragging");
      trail.length = 0;
      if (!scene.hasPointerCapture(event.pointerId)) {
        try {
          scene.setPointerCapture(event.pointerId);
        } catch {
          /* The pointer can already be gone. */
        }
      }
    }
    const now = performance.now();
    target = grabRotation + pixelsToAngle(event.clientX - grabX);
    rotation = target;
    trail.push({ x: event.clientX, t: now });
    while (trail.length > 1 && now - trail[0].t > 120) trail.shift();
    applyPosters();
    renderActive(false);
    ensureLoop();
  }

  function releaseVelocity(now: number) {
    const recent = trail.filter((sample) => now - sample.t <= 90);
    if (recent.length < 2) return 0;
    const first = recent[0];
    const last = recent[recent.length - 1];
    const span = last.t - first.t;
    if (span < 16) return 0;
    const speed = pixelsToAngle(last.x - first.x) / span;
    return Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, speed));
  }

  function onPointerUp(event: PointerEvent) {
    if (!tracking || event.pointerId !== pointerId) return;
    tracking = false;
    const wasDragging = dragging;
    dragging = false;
    scene.classList.remove("is-dragging");
    if (wasDragging) {
      suppressClick = true;
      velocity = releaseVelocity(performance.now());
      mode = Math.abs(velocity) > 0.00001 || Math.abs(target - rotation) > 0.00002 ? "coast" : "idle";
    } else {
      velocity = 0;
    }
    renderActive(false);
    ensureLoop();
  }

  function onWheel(event: WheelEvent) {
    const horizontal = event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (Math.abs(horizontal) <= Math.abs(event.shiftKey ? 0 : event.deltaY)) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? layout.radius : 1;
    tween = null;
    pinned = null;
    velocity = 0;
    target += (horizontal * unit) / layout.radius;
    mode = "coast";
    ensureLoop();
  }

  function bindImage(img: HTMLImageElement, frame: HTMLElement) {
    img.addEventListener(
      "error",
      () => {
        frame.classList.add("is-missing");
      },
      { signal },
    );
  }

  measure();
  tilt.style.transform = "none";
  lock.style.transform = "none";
  const observer = new ResizeObserver(() => measure());
  observer.observe(fit);

  scene.addEventListener("pointerdown", onPointerDown, { signal });
  scene.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
  window.addEventListener("pointermove", onPointerMove, { signal });
  window.addEventListener("pointerup", onPointerUp, { signal });
  window.addEventListener("pointercancel", onPointerUp, { signal });
  scene.addEventListener("wheel", onWheel, { passive: false, signal });
  scene.addEventListener(
    "click",
    (event) => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    },
    { capture: true, signal },
  );
  posters.forEach((poster, index) => {
    const img = poster.querySelector("img");
    if (img) bindImage(img, poster);
    poster.addEventListener(
      "click",
      () => {
        if (suppressClick) return;
        selectIndex(index, false);
      },
      { signal },
    );
  });
  bindImage(previewImg, previewLink);
  bindImage(spare, previewLink);
  root.addEventListener(
    "keydown",
    (event) => {
      if (!root.contains(document.activeElement)) return;
      const count = posters.length;
      let next: number | null = null;
      if (event.key === "ArrowRight") next = (shownIndex + 1) % count;
      else if (event.key === "ArrowLeft") next = (shownIndex - 1 + count) % count;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = count - 1;
      if (next === null) return;
      event.preventDefault();
      selectIndex(next, true);
    },
    { signal },
  );
  reduceQuery.addEventListener(
    "change",
    () => {
      reduce = reduceQuery.matches;
      root.classList.toggle("is-reduced", reduce);
      if (reduce) {
        tween = null;
        velocity = 0;
        target = rotation;
        mode = "idle";
      }
    },
    { signal },
  );

  function destroy() {
    if (dead) return;
    dead = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    observer.disconnect();
    ac.abort();
    delete root.dataset.mounted;
  }

  window.addEventListener("pagehide", destroy, { signal });
  return destroy;
}
