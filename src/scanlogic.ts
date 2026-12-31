// Small pure helpers for update 47: trimmed average, price confidence, comparing two reads of a card, ranking by artwork.
import { Card, SeriesPoint } from './types';
import { priceDetail, priceAge } from './api';

/** Average after dropping the highest and lowest share of the values, so one crazy number cannot skew it. */
export function trimmedMean(values: number[], trim = 0.2): number | null {
  const v = values.filter((x) => typeof x === 'number' && isFinite(x) && x > 0).sort((a, b) => a - b);
  if (v.length === 0) return null;
  if (v.length < 4) return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; // too few to trim: median
  const cut = Math.max(1, Math.floor(v.length * trim));
  const kept = v.slice(cut, v.length - cut);
  return kept.reduce((s, x) => s + x, 0) / kept.length;
}

/** Typical price over the last `days` days of readings (trimmed average). */
export function typicalPrice(history: SeriesPoint[] | null | undefined, days = 30, now = Date.now()): { value: number; n: number } | null {
  if (!history || !history.length) return null;
  const since = now - days * 86400000;
  const pts = history
    .filter((p) => {
      const t = new Date(String(p.date).slice(0, 10) + 'T12:00:00').getTime();
      return isFinite(t) && t >= since;
    })
    .map((p) => p.price);
  if (pts.length < 3) return null;
  const m = trimmedMean(pts);
  return m == null ? null : { value: Math.round(m * 100) / 100, n: pts.length };
}

export type Confidence = { level: 'high' | 'medium' | 'low'; reasons: string[]; good: string[]; low: number | null; high: number | null };

/**
 * How much to trust the price shown. Fresh prices and a second source that agrees raise confidence; old, thin or
 * jumping prices lower it. `cross` is another source's price for the same card (TCGdex), used only to check agreement.
 */
export function priceConfidence(card: Card, variant?: string, typical?: { value: number; n: number } | null, now = Date.now(), cross?: number | null): Confidence | null {
  const d = priceDetail(card, variant);
  if (d.market == null) return null;
  const reasons: string[] = [];
  const good: string[] = [];
  let level: Confidence['level'] = 'high';
  const bump = (to: Confidence['level']) => {
    const rank = { high: 0, medium: 1, low: 2 } as const;
    if (rank[to] > rank[level]) level = to;
  };
  const age = priceAge(d.updatedAt, now);
  const fresh = age.days != null && age.days <= 3;
  let agrees = false;
  if (cross != null && cross > 0 && d.market > 0) {
    const gap = Math.abs(cross - d.market) / d.market;
    if (gap <= 0.1) {
      agrees = true;
      good.push(`A second source (TCGdex) agrees within ${Math.max(1, Math.round(gap * 100))}%.`);
    } else if (gap > 0.25) {
      reasons.push(`A second source (TCGdex) shows about $${cross.toFixed(2)}, so check sold listings.`);
      bump('medium');
    }
  }
  if (age.days == null) {
    reasons.push('This price has no date on it.');
    bump('medium');
  } else if (age.days > 14) {
    reasons.push(`The price is ${age.days} days old.`);
    bump('low');
  } else if (age.days > 7) {
    reasons.push(`The price is ${age.days} days old.`);
    bump('medium');
  } else if (fresh) {
    good.push(age.days <= 1 ? 'Price updated in the last day.' : `Price updated ${age.days} days ago.`);
  }
  if (d.low == null || d.high == null) {
    if (!fresh && !agrees) {
      reasons.push('Only one price point is available.');
      bump('medium');
    }
  } else if (d.market > 0 && (d.high - d.low) / d.market > 3 && !agrees) {
    reasons.push('Listings for this card vary a lot.');
    bump('medium');
  }
  if (typical && d.market > 0 && Math.abs(typical.value - d.market) / d.market > 0.35) {
    reasons.push(`The price moved recently: the typical price this month is about $${typical.value.toFixed(2)}.`);
    if (!agrees) bump('medium');
  }
  if (d.market < 1) reasons.push('Cheap cards swing a lot in price.');
  return { level, reasons, good, low: d.low, high: d.high };
}

const norm = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const num = (s?: string | null) => (s ?? '').split('/')[0].replace(/^0+/, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Do two separate reads of the same photo say the same card? A missing number or set does not count against it. */
export function readsAgree(a: { name?: string | null; number?: string | null; setName?: string | null }, b: { name?: string | null; number?: string | null; setName?: string | null }): boolean {
  const na = norm(a.name);
  const nb = norm(b.name);
  if (!na || !nb) return false;
  if (!(na === nb || na.includes(nb) || nb.includes(na))) return false;
  const xa = num(a.number);
  const xb = num(b.number);
  if (xa && xb && xa !== xb) return false;
  const sa = norm(a.setName);
  const sb = norm(b.setName);
  if (sa && sb && !(sa === sb || sa.includes(sb) || sb.includes(sa))) return false;
  return true;
}

/** Union of candidate lists, no repeats, in the given order. */
export function mergeCandidates(...lists: Card[][]): Card[] {
  const seen = new Set<string>();
  const out: Card[] = [];
  for (const l of lists) for (const c of l) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
  return out;
}

/** Color-layout fingerprint: subtract the average so brightness differences do not matter. */
export function normalizeSignature(rgb: number[]): number[] {
  if (!rgb.length) return rgb;
  const mean = rgb.reduce((s, x) => s + x, 0) / rgb.length;
  return rgb.map((x) => x - mean);
}
export function signatureDistance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (!n) return Infinity;
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s / n);
}
/** Candidate indexes ordered by how close their artwork is to the photo. Returns null if any distance is missing. */
export function orderByArtwork(distances: (number | null)[]): number[] | null {
  if (distances.some((d) => d == null || !isFinite(d as number))) return null;
  return distances.map((d, i) => ({ d: d as number, i })).sort((x, y) => x.d - y.d).map((x) => x.i);
}

/** True for an English card, or when the language is unknown. Anything else gets the "prices may be very different" notice. */
export const isEnglishCard = (language?: string | null): boolean => !language || /^\s*(english|en|eng|unknown|n\/a|none)\s*$/i.test(language);

/**
 * Which printing price to use, from what the reader saw. Only picks when the card has that printing in its price data
 * and the reader was sure; otherwise returns undefined and the person picks the printing chip.
 */
export function variantFromGuess(g: { holo?: boolean | null; reverseHolo?: boolean | null; firstEdition?: boolean | null }, keys: string[]): string | undefined {
  const has = (k: string) => keys.includes(k);
  if (g.firstEdition === true) {
    if (g.holo === true && has('1stEditionHolofoil')) return '1stEditionHolofoil';
    if (g.holo === false && has('1stEditionNormal')) return '1stEditionNormal';
    if (keys.filter((k) => /^1stEdition/.test(k)).length === 1) return keys.find((k) => /^1stEdition/.test(k));
    return undefined;
  }
  if (g.reverseHolo === true && has('reverseHolofoil')) return 'reverseHolofoil';
  if (g.holo === true && has('holofoil') && !keys.some((k) => /^1stEdition/.test(k) && g.firstEdition == null)) return 'holofoil';
  if (g.holo === false && g.reverseHolo !== true && has('normal')) return 'normal';
  return undefined;
}

/**
 * True when a real catalog card has the same name, collector number and set total as what was read.
 * A counterfeit that copies all three is very rare, so this overrides a "fake" guess from the photo reader.
 */
export function catalogConfirms(g: { name?: string | null; number?: string | null; printedTotal?: string | null }, cards: { name: string; number: string; set: { printedTotal?: number | string | null } }[]): boolean {
  const norm = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const num = (x: unknown) => String(x ?? '').split('/')[0].replace(/^0+(?=\d)/, '').toLowerCase();
  if (!g.name || !g.number) return false;
  return cards.some((c) => norm(c.name) === norm(g.name) && num(c.number) === num(g.number) && (!g.printedTotal || !c.set.printedTotal || String(c.set.printedTotal).replace(/\D/g, '').replace(/^0+/, '') === String(g.printedTotal).replace(/\D/g, '').replace(/^0+/, '')));
}

/**
 * Decides whether the quick read (name, number, rarity) found the right catalog card.
 * Accepts only when the best catalog match has the same collector number and a matching name.
 * Anything else goes on to the slower full read, which also checks language and fakes.
 */
export function fastAccepted(
  read: { cardName?: string | null; cardNumber?: string | null; printedTotal?: string | null; special?: string | null },
  cards: { name: string; number: string; set?: { printedTotal?: number | string | null; name?: string } }[],
): boolean {
  const norm = (x: unknown) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const num = (x: unknown) => String(x ?? '').split('/')[0].replace(/^0+(?=\d)/, '').toLowerCase();
  if (!read.cardName || !read.cardNumber || !cards.length) return false;
  const top = cards[0];
  const a = norm(read.cardName);
  const b = norm(top.name);
  if (!(num(top.number) === num(read.cardNumber) && !!a && !!b && (a === b || a.includes(b) || b.includes(a)))) return false;
  // The number after the slash names the set: when it was read, the matched card's set must agree.
  const total = String(read.printedTotal ?? '').replace(/\D/g, '');
  if (total && top.set?.printedTotal != null && String(top.set.printedTotal) !== total) return false;
  // Gold star, promo and Celebrations cards are easy to confuse with the normal printing: the match must show it too.
  if (read.special === 'gold_star' && !top.name.includes('★')) return false;
  if (read.special === 'promo' && !/promo/i.test(top.set?.name ?? '') && !/^[a-z]/i.test(top.number)) return false;
  if (read.special === 'celebrations' && !/celebrations/i.test(top.set?.name ?? '')) return false;
  return true;
}

/**
 * Where the on-screen guide frame sits inside the camera picture, in the picture's own pixels.
 * The video fills the screen with "cover" scaling (edges cropped), so the screen position has to be mapped back.
 */
export function guideCrop(cw: number, ch: number, vw: number, vh: number, g: { x: number; y: number; w: number; h: number }): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(cw / vw, ch / vh);
  const ox = (vw * scale - cw) / 2;
  const oy = (vh * scale - ch) / 2;
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
  const sx = clamp((g.x + ox) / scale, 0, vw - 1);
  const sy = clamp((g.y + oy) / scale, 0, vh - 1);
  const sw = clamp(g.w / scale, 1, vw - sx);
  const sh = clamp(g.h / scale, 1, vh - sy);
  return { sx: Math.round(sx), sy: Math.round(sy), sw: Math.round(sw), sh: Math.round(sh) };
}

/** Running total of the scanned cards' prices (cards with no price count as 0). */
export function scanTotal(items: { price: number | null; qty?: number }[]): number {
  return Math.round(items.reduce((s, i) => s + (i.price ?? 0) * (i.qty ?? 1), 0) * 100) / 100;
}
