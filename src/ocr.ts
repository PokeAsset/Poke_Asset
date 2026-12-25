// Reads a card's printed number and name on the phone/browser with free text-reading software (Tesseract.js),
// so most clear photos never need the AI. The reader is downloaded the first time it is used (a few MB), then cached by the browser.
import { Platform } from 'react-native';
import type { PhotoData } from './ui';
import { shrinkPhoto } from './shrink';
import { lookupByNumber } from './api';
import { Card } from './types';
import { looksNonEnglish, parseCollector, pickByName } from './ocrlogic';

const SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const canWeb = () => Platform.OS === 'web' && typeof document !== 'undefined';

/** Turn off with ?ocr=0 on the site address if it ever misbehaves. */
const disabled = () => {
  try {
    return /[?&]ocr=0\b/.test(window.location.search);
  } catch {
    return false;
  }
};

let scriptP: Promise<any> | null = null;
function loadTesseract(): Promise<any> {
  if ((window as any).Tesseract) return Promise.resolve((window as any).Tesseract);
  if (!scriptP) {
    scriptP = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      s.onload = () => ((window as any).Tesseract ? ok((window as any).Tesseract) : no(new Error('no tesseract')));
      s.onerror = () => {
        scriptP = null;
        no(new Error('load'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptP;
}

let workerP: Promise<any> | null = null;
async function getWorker() {
  if (!workerP) {
    workerP = loadTesseract()
      .then((T) => T.createWorker('eng'))
      .catch((e) => {
        workerP = null;
        throw e;
      });
  }
  return workerP;
}
async function dropWorker() {
  const w = workerP;
  workerP = null;
  try {
    (await w)?.terminate?.();
  } catch {
    // ignore
  }
}

const dataUrl = (p: PhotoData) => (p.uri.startsWith('data:') ? p.uri : `data:${p.mime};base64,${p.base64}`);

/** The bottom part of the photo, enlarged: the small collector number sits there. */
async function cropBottom(p: PhotoData): Promise<string | null> {
  try {
    const image = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new (window as any).Image() as HTMLImageElement;
      i.onload = () => ok(i);
      i.onerror = () => no(new Error('load'));
      i.src = dataUrl(p);
    });
    const h = Math.round(image.naturalHeight * 0.3);
    const scale = Math.min(2, 2000 / image.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, 0, image.naturalHeight - h, image.naturalWidth, h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function recognize(src: string): Promise<string> {
  const w = await getWorker();
  const r = await w.recognize(src);
  return String(r?.data?.text ?? '');
}

export type LocalRead = { cards: Card[]; text: string };

/**
 * Tries to identify the card without AI: read the text, find "13/108", look that card up, and make sure the card's name
 * is also in the text. Returns null when anything is unsure, so the caller falls back to the AI.
 */
export async function readCardLocally(photo: PhotoData, ms = 20000): Promise<LocalRead | null> {
  if (!canWeb() || disabled()) return null;
  let timer: any;
  try {
    const work = (async () => {
      const small = await shrinkPhoto(photo, 1400, 0.85);
      let text = await recognize(dataUrl(small));
      if (looksNonEnglish(text)) return null; // other languages go to the AI, which reports the language
      let nums = parseCollector(text);
      if (!nums.length) {
        const crop = await cropBottom(small);
        if (crop) {
          text += '\n' + (await recognize(crop));
          nums = parseCollector(text);
        }
      }
      for (const n of nums.slice(0, 3)) {
        const cands = await lookupByNumber(n.number, n.total);
        const hit = pickByName(cands, text);
        if (hit.length) return { cards: hit, text };
      }
      return null;
    })();
    const timeout = new Promise<null>((ok) => {
      timer = setTimeout(() => {
        dropWorker();
        ok(null);
      }, ms);
    });
    return await Promise.race([work, timeout]);
  } catch {
    await dropWorker();
    return null;
  } finally {
    clearTimeout(timer);
  }
}
