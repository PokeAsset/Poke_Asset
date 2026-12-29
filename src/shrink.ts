// Makes photos smaller before they are sent to the AI (web). Smaller photos upload and read faster.
import { Platform } from 'react-native';
import type { PhotoData } from './ui';
import { normalizeSignature } from './scanlogic';

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new (window as any).Image() as HTMLImageElement;
    i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => no(new Error('load'));
    i.src = src;
  });

const canWeb = () => Platform.OS === 'web' && typeof document !== 'undefined';

/** Redraws the photo so its long edge is at most `edge` pixels. Returns the original if it is already small or this is not the web. */
export async function shrinkPhoto(p: PhotoData, edge = 1000, quality = 0.8): Promise<PhotoData> {
  if (!canWeb()) return p;
  try {
    const src = p.uri.startsWith('data:') || p.uri.startsWith('blob:') ? p.uri : `data:${p.mime};base64,${p.base64}`;
    const image = await load(src);
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (longest <= edge && p.base64.length < 400_000) return p;
    const scale = Math.min(1, edge / longest);
    const w = Math.max(1, Math.round(image.naturalWidth * scale));
    const h = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return p;
    ctx.drawImage(image, 0, 0, w, h);
    const url = canvas.toDataURL('image/jpeg', quality);
    const b64 = url.split(',')[1];
    return b64 && b64.length < p.base64.length ? { uri: p.uri, base64: b64, mime: 'image/jpeg' } : p;
  } catch {
    return p;
  }
}

/**
 * The quick-scan photo: at most `width` pixels wide, re-saved as a JPEG at `quality`. Small enough to upload in a blink.
 * Always re-saves, so a big camera photo never goes out as is. Returns the original if this is not the web or it fails.
 */
export async function shrinkToWidth(p: PhotoData, width = 600, quality = 0.75): Promise<PhotoData> {
  if (!canWeb()) return p;
  try {
    const src = p.uri.startsWith('data:') || p.uri.startsWith('blob:') ? p.uri : `data:${p.mime};base64,${p.base64}`;
    const image = await load(src);
    const scale = Math.min(1, width / image.naturalWidth);
    const w = Math.max(1, Math.round(image.naturalWidth * scale));
    const h = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return p;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, w, h);
    const b64 = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    return b64 ? { uri: p.uri, base64: b64, mime: 'image/jpeg' } : p;
  } catch {
    return p;
  }
}

/** 6x8 grid of average colors for a picture, or null when it cannot be read (not the web, or the image host blocks it). */
async function signature(src: string): Promise<number[] | null> {
  if (!canWeb()) return null;
  try {
    const image = await load(src);
    const canvas = document.createElement('canvas');
    canvas.width = 6;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, 6, 8);
    const d = ctx.getImageData(0, 0, 6, 8).data;
    const out: number[] = [];
    for (let i = 0; i < d.length; i += 4) out.push(d[i], d[i + 1], d[i + 2]);
    return normalizeSignature(out);
  } catch {
    return null;
  }
}

export const photoSignature = (p: PhotoData) => signature(p.uri.startsWith('data:') || p.uri.startsWith('blob:') ? p.uri : `data:${p.mime};base64,${p.base64}`);
export const imageSignature = (url: string) => signature(url);
