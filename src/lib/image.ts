// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

const MAX_SIDE = 1600;
/** Below this, a picture that needs no downscaling is kept as it is. */
const SMALL_FILE = 150_000;
const JPEG_QUALITY = 0.85;
const LIGHT_QUALITY = 0.82;

/**
 * Reads an image file as a data URL, downscaling large pictures so project
 * files stay a reasonable size. Pictures without transparency (photos,
 * screenshots) are stored as JPEG, often several times lighter than PNG;
 * the others stay PNG. The original is kept when it is already lighter.
 */
export async function readImage(file: File): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null;
  const original = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  if (file.type === 'image/svg+xml' || file.type === 'image/gif') return original;

  const img = new Image();
  img.src = original;
  try {
    await img.decode();
  } catch {
    return original;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1 && file.size < SMALL_FILE) return original;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return original;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const opaque = file.type === 'image/jpeg' || !hasTransparency(ctx, canvas.width, canvas.height);
  const encoded = opaque ? canvas.toDataURL('image/jpeg', JPEG_QUALITY) : canvas.toDataURL('image/png');
  return scale === 1 && encoded.length >= original.length ? original : encoded;
}

const lighter = new Map<string, Promise<string>>();

/**
 * The same picture, no larger than `maxSide`, as light as the browser can write
 * it (WebP, else JPEG): for a file that travels by mail. The project keeps its
 * own. Drawings (SVG) and animations (GIF) are left as they are.
 */
export function lightImage(src: string, maxSide: number): Promise<string> {
  const key = `${maxSide}:${src}`;
  let done = lighter.get(key);
  if (!done) lighter.set(key, (done = lightened(src, maxSide).catch(() => src)));
  return done;
}

/** Lets go of the pictures made lighter, once the export is over. */
export const forgetLightImages = () => lighter.clear();

async function lightened(src: string, maxSide: number): Promise<string> {
  if (/^data:image\/(svg|gif)/i.test(src)) return src;
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  // An engine that can't write WebP answers with a PNG.
  const webp = canvas.toDataURL('image/webp', LIGHT_QUALITY);
  const out = webp.startsWith('data:image/webp') ? webp : hasTransparency(ctx, canvas.width, canvas.height) ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', LIGHT_QUALITY);
  return out.length < src.length ? out : src;
}

/** Whether any pixel of the canvas is not fully opaque. */
export function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    return alphaBelowFull(ctx.getImageData(0, 0, width, height).data);
  } catch {
    return true;
  }
}

/** Whether RGBA pixel data holds any alpha below 255. */
export function alphaBelowFull(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/** Natural size of an image, or null when it cannot be decoded. */
export async function imageSize(src: string): Promise<{ width: number; height: number } | null> {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    return null;
  }
  return img.naturalWidth && img.naturalHeight ? { width: img.naturalWidth, height: img.naturalHeight } : null;
}

const BACKDROP_SIDE = 12;
const backdrops = new Map<string, Promise<string | null>>();

/**
 * A tiny copy of an image (a dozen pixels across). Stretched over a frame, the
 * browser smooths it into a soft blur, the same on screen and in every export
 * engine, which a CSS filter is not.
 */
export function imageBackdrop(src: string): Promise<string | null> {
  let done = backdrops.get(src);
  if (!done) {
    done = (async () => {
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
      } catch {
        return null;
      }
      const scale = BACKDROP_SIDE / Math.max(img.naturalWidth, img.naturalHeight, 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        return canvas.toDataURL('image/png');
      } catch {
        return null;
      }
    })();
    backdrops.set(src, done);
  }
  return done;
}
