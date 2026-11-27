import { layoutFor, posterPose, RING, type RingLayout } from "../lib/ring-layout";

const TAU = Math.PI * 2;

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
  const fit = root.querySelector<HTMLElement>("[data-fit]");
  const title = root.querySelector<HTMLElement>("[data-title]");
  const view = root.querySelector<HTMLAnchorElement>("[data-view]");
  const previewLink = root.querySelector<HTMLAnchorElement>("[data-preview-link]");
  const previewImg = root.querySelector<HTMLImageElement>("[data-preview]");
  const live = root.querySelector<HTMLElement>("[data-live]");
  const posters = [...root.querySelectorAll<HTMLButtonElement>("[data-poster]")];
  if (!scene || !tilt || !fit || !title || !view || !previewLink || !previewImg || !live || posters.length === 0) {
    return () => {};
  }

  const ac = new AbortController();
  const { signal } = ac;
  let raf = 0;
  let dead = false;
  let layout: RingLayout = layoutFor(RING.referenceWidth);
  let rotation = 0;
  let velocity = 0;
  let dragging = false;
  let tracking = false;
  let suppressClick = false;
  let pointerId = -1;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let lastFrame = 0;
  let shown = 0;
  let announced = false;
  let pinned: number | null = 0;
  let tiltX = 0;
  let tiltY = 0;
  let shiftX = 0;
  let shiftY = 0;
  let targetTiltX = 0;
  let targetTiltY = 0;
  let targetShiftX = 0;
  let targetShiftY = 0;
  let tween: { from: number; to: number; start: number; dur: number } | null = null;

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

  function applyTilt() {
    if (!tilt) return;
    if (layout.compact || reduce) {
      tilt.style.transform = "none";
      return;
    }
    tilt.style.transform = `translate3d(${shiftX.toFixed(2)}px, ${shiftY.toFixed(2)}px, 0) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
  }

  function renderActive(moveFocus: boolean) {
    const index = pinned ?? nearestIndex(rotation, posters.length);
    const poster = posters[index];
    const changed = index !== shown;
    shown = index;
    if (changed) {
      const label = poster.dataset.title ?? "";
      const href = poster.dataset.href ?? "#";
      const image = poster.dataset.image ?? "";
      const alt = poster.dataset.alt ?? "";
      title.textContent = label;
      view.href = href;
      previewLink.href = href;
      previewLink.dataset.label = label;
      if (previewImg.getAttribute("src") !== image) {
        previewLink.classList.remove("is-missing");
        previewImg.hidden = false;
        previewImg.alt = alt;
        previewImg.src = image;
      }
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

    if (tween && !reduce) {
      const progress = Math.min(1, (now - tween.start) / tween.dur);
      const eased = 1 - (1 - progress) ** 3;
      rotation = tween.from + (tween.to - tween.from) * eased;
      if (progress >= 1) {
        rotation = tween.to;
        tween = null;
      }
      moving = true;
    } else if (!dragging && !reduce && Math.abs(velocity) > 0.000002) {
      rotation += velocity * dt;
      velocity *= Math.exp(-dt / 320);
      if (Math.abs(velocity) < 0.000002) velocity = 0;
      moving = velocity !== 0;
    }

    const ease = 1 - Math.exp(-dt / 90);
    const drift = Math.abs(targetTiltX - tiltX) + Math.abs(targetTiltY - tiltY) + Math.abs(targetShiftX - shiftX) + Math.abs(targetShiftY - shiftY);
    if (drift > 0.08) {
      tiltX += (targetTiltX - tiltX) * ease;
      tiltY += (targetTiltY - tiltY) * ease;
      shiftX += (targetShiftX - shiftX) * ease;
      shiftY += (targetShiftY - shiftY) * ease;
      moving = true;
    } else {
      tiltX = targetTiltX;
      tiltY = targetTiltY;
      shiftX = targetShiftX;
      shiftY = targetShiftY;
    }
    if (dragging) moving = true;

    applyPosters();
    applyTilt();
    renderActive(false);
    raf = moving ? requestAnimationFrame(tick) : 0;
  }

  function selectIndex(index: number, moveFocus: boolean) {
    const count = posters.length;
    const next = ((index % count) + count) % count;
    pinned = next;
    velocity = 0;
    const target = rotationFor(next, count, rotation);
    if (reduce || Math.abs(target - rotation) < 0.0001) {
      rotation = target;
      tween = null;
    } else {
      tween = { from: rotation, to: target, start: performance.now(), dur: 560 };
    }
    renderActive(moveFocus);
    ensureLoop();
  }

  function zeroTilt() {
    targetTiltX = 0;
    targetTiltY = 0;
    targetShiftX = 0;
    targetShiftY = 0;
    if (reduce || layout.compact) {
      tiltX = 0;
      tiltY = 0;
      shiftX = 0;
      shiftY = 0;
      applyTilt();
    }
  }

  function tiltFrom(event: PointerEvent) {
    if (layout.compact || reduce || event.pointerType === "touch") {
      zeroTilt();
      return;
    }
    const rect = scene.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const px = Math.max(-0.5, Math.min(0.5, (event.clientX - rect.left) / rect.width - 0.5));
    const py = Math.max(-0.5, Math.min(0.5, (event.clientY - rect.top) / rect.height - 0.5));
    targetTiltY = px * 2 * RING.tiltY;
    targetTiltX = -py * 2 * RING.tiltX;
    targetShiftX = px * 2 * 18;
    targetShiftY = py * 2 * 10;
    ensureLoop();
  }

  function measure() {
    const width = fit.clientWidth || root.clientWidth;
    if (width < 1) return;
    layout = layoutFor(width);
    applyVars();
    if (layout.compact || reduce) zeroTilt();
    applyPosters();
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || tracking) return;
    suppressClick = false;
    tracking = true;
    pointerId = event.pointerId;
    startX = lastX = event.clientX;
    startY = event.clientY;
    lastTime = performance.now();
    dragging = false;
    velocity = 0;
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
      scene.classList.add("is-dragging");
    }
    if (event.pointerType !== "touch") tiltFrom(event);
    const now = performance.now();
    const dt = Math.max(1, now - lastTime);
    const dx = event.clientX - lastX;
    const instant = dx / layout.radius / dt;
    rotation += dx / layout.radius;
    velocity = velocity * 0.6 + instant * 0.4;
    lastX = event.clientX;
    lastTime = now;
    ensureLoop();
  }

  function onPointerUp(event: PointerEvent) {
    if (!tracking || event.pointerId !== pointerId) return;
    tracking = false;
    const wasDragging = dragging;
    dragging = false;
    scene.classList.remove("is-dragging");
    if (wasDragging) suppressClick = true;
    else velocity = 0;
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
    rotation += (horizontal * unit) / layout.radius;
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
  const observer = new ResizeObserver(() => measure());
  observer.observe(fit);

  scene.addEventListener("pointerdown", onPointerDown, { signal });
  scene.addEventListener(
    "pointermove",
    (event) => {
      if (!dragging && event.pointerType !== "touch") tiltFrom(event);
    },
    { signal },
  );
  scene.addEventListener("pointerleave", () => {
    if (tracking) return;
    zeroTilt();
    ensureLoop();
  }, { signal });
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
  root.addEventListener(
    "keydown",
    (event) => {
      if (!root.contains(document.activeElement)) return;
      const count = posters.length;
      let next: number | null = null;
      if (event.key === "ArrowRight") next = (shown + 1) % count;
      else if (event.key === "ArrowLeft") next = (shown - 1 + count) % count;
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
        zeroTilt();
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
