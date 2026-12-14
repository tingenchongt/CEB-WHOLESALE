import { maskFeaturedPhoto } from "./featured-photo-mask";

const FRAME_ASPECT = 4 / 3;

function fitProductPhoto(photo: HTMLImageElement) {
  const side = 80;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !photo.naturalWidth || !photo.naturalHeight) return;

  context.drawImage(photo, 0, 0, side, side);
  let pixels: Uint8ClampedArray;
  try {
    pixels = context.getImageData(0, 0, side, side).data;
  } catch {
    return;
  }
  const rows = new Array<number>(side).fill(0);
  const columns = new Array<number>(side).fill(0);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const offset = (y * side + x) * 4;
      if (pixels[offset + 3] < 40 || Math.min(...pixels.subarray(offset, offset + 3)) > 239) continue;
      rows[y]++;
      columns[x]++;
    }
  }
  const occupied = (value: number) => value >= 2;
  const left = columns.findIndex(occupied);
  const right = columns.findLastIndex(occupied);
  const top = rows.findIndex(occupied);
  const bottom = rows.findLastIndex(occupied);
  if (right <= left || bottom <= top) return;

  const width = (right - left + 1) / side;
  const height = (bottom - top + 1) / side;
  const aspect = photo.naturalWidth / photo.naturalHeight;
  // Fit the visible product instead of the original photo's white margin.
  const scale = Math.min(2.5, 0.9 / width, (0.86 * aspect) / (FRAME_ASPECT * height));
  photo.style.setProperty("--photo-width", `${scale * 100}%`);
  photo.style.setProperty("--photo-x", `${-(left + right + 1) / (2 * side) * 100}%`);
  photo.style.setProperty("--photo-y", `${-(top + bottom + 1) / (2 * side) * 100}%`);
  photo.dataset.normalized = "";
}

export function prepareOrbitPhotos(photos: HTMLImageElement[], signal: AbortSignal) {
  for (const photo of photos) {
    const prepare = () => {
      fitProductPhoto(photo);
      maskFeaturedPhoto(photo);
    };
    photo.addEventListener("load", prepare, { signal });
    if (photo.complete) prepare();
  }
}

export function loadOrbitPhoto(photo: HTMLImageElement) {
  if (!photo.hasAttribute("src") && photo.dataset.src) photo.src = photo.dataset.src;
}
