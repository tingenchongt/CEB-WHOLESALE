/** Desktop reference for the elliptical project ring. */
export const RING = {
  referenceWidth: 1152,
  previewWidth: 400,
  previewRatio: 0.86,
  posterWidth: 126,
  posterRatio: 0.72,
  radius: 480,
  ellipseHeight: 110,
  perspective: 700,
  depth: 70,
  tiltY: 26,
  tiltX: 12,
  titleHeight: 28,
  opacityMin: 0.85,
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

export function layoutFor(viewportWidth: number): RingLayout {
  const width = Math.max(280, viewportWidth);
  const scale = Math.min(1, width / RING.referenceWidth);
  const phone = width <= 640;
  const compact = width <= 810;
  const previewWidth = phone ? width * 0.9 : RING.previewWidth * scale;
  const previewHeight = previewWidth / RING.previewRatio;
  const posterWidth = RING.posterWidth * scale;
  const ellipseHeight = RING.ellipseHeight * scale;
  const sideHalf = (posterWidth * 0.3) / 2;
  const radius = Math.min(RING.radius * scale, Math.max(posterWidth, width / 2 - sideHalf - 8));
  const padTop = 10;
  const titleHeight = RING.titleHeight;
  const ringY = padTop + titleHeight + previewHeight / 2;
  const stageHeight = padTop + titleHeight + previewHeight + 10;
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
    depth: RING.depth * scale,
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
  const scale = 0.3 + 0.7 * Math.max(0, cos);
  const z = cos * layout.depth;
  const projection = layout.perspective / (layout.perspective - z);
  const x = (sin * layout.radius) / projection;
  const y = (-(1 - cos) * (layout.ellipseHeight / 2)) / projection;
  const drawScale = scale / projection;
  const opacity = RING.opacityMin + (1 - RING.opacityMin) * (cos * 0.5 + 0.5);
  const rotateY = -sin * 22;
  return {
    transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) translate(-50%, -50%) rotateY(${rotateY.toFixed(2)}deg) scale(${drawScale.toFixed(4)})`,
    opacity: opacity.toFixed(3),
    zIndex: Math.round(cos * 20),
  };
}
