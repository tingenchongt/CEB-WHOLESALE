/** Desktop reference for the elliptical project ring. */
export const RING = {
  referenceWidth: 1440,
  previewFraction: 0.36,
  previewMax: 560,
  previewRatio: 0.86,
  posterFraction: 0.48,
  posterRatio: 0.72,
  ellipseHeight: 128,
  perspective: 900,
  depth: 80,
  titleHeight: 30,
  opacityMin: 0.88,
} as const;

export type RingLayout = {
  width: number;
  scale: number;
  phone: boolean;
  compact: boolean;
  previewWidth: number;
  previewHeight: number;
  titleHeight: number;
  posterWidth: number;
  ellipseHeight: number;
  radius: number;
  perspective: number;
  depth: number;
  padTop: number;
  ringY: number;
  stageHeight: number;
};

export function layoutFor(viewportWidth: number, count = 7): RingLayout {
  const width = Math.max(280, viewportWidth);
  const scale = width / RING.referenceWidth;
  const phone = width <= 640;
  const compact = width <= 810;
  const previewWidth = phone
    ? width * 0.9
    : Math.min(RING.previewMax, Math.max(300, width * RING.previewFraction));
  const previewHeight = previewWidth / RING.previewRatio;
  const posterWidth = previewWidth * (phone ? 0.34 : RING.posterFraction);
  const ellipseHeight = RING.ellipseHeight * Math.min(scale, 1.15);
  const sideHalf = (posterWidth * 0.38) / 2;
  const maxRadius = Math.max(posterWidth, width / 2 - sideHalf - 16);
  const neighbor = (Math.PI * 2) / Math.max(count, 3);
  const desiredX = previewWidth * (phone ? 0.62 : 0.78);
  const radius = Math.min(maxRadius, desiredX / Math.sin(neighbor));
  const padTop = 8;
  const titleHeight = RING.titleHeight;
  const ringY = padTop + titleHeight + previewHeight / 2;
  const stageHeight = padTop + titleHeight + previewHeight + 8;
  return {
    width,
    scale,
    phone,
    compact,
    previewWidth,
    previewHeight,
    titleHeight,
    posterWidth,
    ellipseHeight,
    radius,
    perspective: RING.perspective,
    depth: RING.depth * Math.min(scale, 1.15),
    padTop,
    ringY,
    stageHeight,
  };
}

export type PosterPose = {
  transform: string;
  opacity: string;
  zIndex: number;
};

/** Pose of one poster. Rotation 0 parks index 0 at the front. */
export function posterPose(index: number, count: number, rotation: number, layout: RingLayout): PosterPose {
  const theta = (index / count) * Math.PI * 2 + rotation;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const scale = 0.38 + 0.62 * Math.max(0, cos);
  const z = cos * layout.depth;
  const projection = layout.perspective / (layout.perspective - z);
  const x = (sin * layout.radius) / projection;
  const y = (-(1 - cos) * (layout.ellipseHeight / 2)) / projection;
  const drawScale = scale / projection;
  const opacity = RING.opacityMin + (1 - RING.opacityMin) * (cos * 0.5 + 0.5);
  const rotateY = -sin * 18;
  return {
    transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) translate(-50%, -50%) rotateY(${rotateY.toFixed(2)}deg) scale(${drawScale.toFixed(4)})`,
    opacity: opacity.toFixed(3),
    zIndex: Math.round(cos * 20),
  };
}
