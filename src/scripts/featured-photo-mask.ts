// Reference points inside the open bands of these exact catalog photos.
const enclosedBackground: Partial<Record<string, readonly [number, number]>> = {
  "/images/catalog/ceb-049/01.jpg": [0.673, 0.517],
  "/images/catalog/ceb-052/01.jpg": [0.635, 0.544],
  "/images/catalog/ceb-053/01.jpg": [0.635, 0.544],
  "/images/catalog/ceb-054/01.jpg": [0.667, 0.517],
  "/images/catalog/ceb-056/01.jpg": [0.684, 0.533],
  "/images/catalog/ceb-057/01.jpg": [0.645, 0.567],
  "/images/catalog/ceb-058/01.jpg": [0.691, 0.528],
  "/images/catalog/ceb-060/01.jpg": [0.691, 0.528],
  "/images/catalog/ceb-063/sandstone-front.jpg": [0.628, 0.433],
  "/images/catalog/ceb-346/01.jpg": [0.641, 0.506],
};

/** Feather light, neutral pixels connected to the border or a reviewed background point. */
function backgroundAlpha(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  inside?: readonly [number, number],
) {
  const size = width * height;
  const alpha = new Uint8ClampedArray(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  let changed = false;

  function visit(index: number) {
    if (alpha[index] !== 255) return;
    const offset = index * 4;
    const red = pixels[offset];
    const green = pixels[offset + 1];
    const blue = pixels[offset + 2];
    const low = Math.min(red, green, blue);
    const alreadyTransparent = pixels[offset + 3] < 16;
    if (!alreadyTransparent && (low <= 238 || Math.max(red, green, blue) - low > 12)) return;
    alpha[index] = alreadyTransparent ? 0 : Math.max(0, ((249 - low) * 255) / 11);
    if (!alreadyTransparent) changed = true;
    queue[tail++] = index;
  }

  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit((y + 1) * width - 1);
  }
  if (inside) visit(Math.floor(inside[1] * height) * width + Math.floor(inside[0] * width));
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < size - width) visit(index + width);
  }
  return changed ? alpha : null;
}

export function maskFeaturedPhoto(photo: HTMLImageElement) {
  if (!photo.naturalWidth || !photo.naturalHeight) return;
  const scale = Math.min(1, 640 / Math.max(photo.naturalWidth, photo.naturalHeight));
  const canvas = document.createElement("canvas");
  const width = canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
  const height = canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;

  try {
    context.drawImage(photo, 0, 0, width, height);
    const alpha = backgroundAlpha(
      context.getImageData(0, 0, width, height).data,
      width,
      height,
      enclosedBackground[photo.dataset.src ?? ""],
    );
    if (!alpha) return;
    const mask = context.createImageData(width, height);
    for (let index = 0; index < alpha.length; index++) mask.data[index * 4 + 3] = alpha[index];
    context.putImageData(mask, 0, 0);
    photo.style.setProperty("--photo-mask", `url("${canvas.toDataURL("image/png")}")`);
  } catch {
    // A cross-origin photo can still be displayed if the browser blocks canvas reads.
  }
}
