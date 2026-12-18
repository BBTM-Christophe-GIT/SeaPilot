// Measure the contact edges of the image. Keep the original
// pixels and their coordinate system for the equipment and saved attachments.
export interface HullMargin { top: number; bottom: number; left?: number; right?: number }

export function blankEdges(pixels: Uint8ClampedArray, width: number, height: number): HullMargin | undefined {
  const minimum = Math.max(1, Math.ceil(width * .002));
  function hasInk(y: number) {
    let count = 0;
    const end = (y + 1) * width * 4;
    for (let i = y * width * 4; i < end; i += 4) {
      const darkness = 255 - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
      if (darkness * pixels[i + 3] > 28 * 255 && ++count >= minimum) return true;
    }
    return false;
  }
  let first = 0, last = height - 1;
  while (first < height && !hasInk(first)) first++;
  while (last > first && !hasInk(last)) last--;
  if (last <= first) return;
  const colInk = (x: number) => {
    for (let y = first; y <= last; y++) {
      const i = (y * width + x) * 4;
      if ((255 - Math.min(pixels[i], pixels[i + 1], pixels[i + 2])) * pixels[i + 3] > 28 * 255) return true;
    }
    return false;
  };
  let left = 0, right = 0;
  while (left < width && !colInk(left)) left++;
  while (right < width && !colInk(width - 1 - right)) right++;
  if (!left && !right && first === 0 && last === height - 1) return;
  return { top: first / height, bottom: (height - 1 - last) / height, left: left / width, right: right / width };
}

async function measure(bytes: Uint8Array) {
  const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  try {
    const canvas = document.createElement('canvas');
    const k = Math.min(1, 2000 / Math.max(image.width, image.height));
    const w = canvas.width = Math.max(1, Math.round(image.width * k));
    const h = canvas.height = Math.max(1, Math.round(image.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image, 0, 0, w, h);
    return blankEdges(ctx.getImageData(0, 0, w, h).data, w, h);
  } finally {
    image.close();
  }
}

const cache = new WeakMap<Uint8Array, Promise<HullMargin | undefined>>();

export function hullMargin(bytes?: Uint8Array) {
  if (!bytes || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return;
  let result = cache.get(bytes);
  if (!result) {
    // When the browser has no decoder for the source, retain the full frame.
    result = measure(bytes).catch(() => undefined);
    cache.set(bytes, result);
  }
  return result;
}
