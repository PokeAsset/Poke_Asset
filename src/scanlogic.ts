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

export type Confidence = { level: 'high' | 'medium' | 'low'; reasons: string[]; low: number | null; high: number | null };

/** How much to trust the price shown. Honest about thin or old data. */
export function priceConfidence(card: Card, variant?: string, typical?: { value: number; n: number } | null, now = Date.now()): Confidence | null {
  const d = priceDetail(card, variant);
  if (d.market == null) return null;
  const reasons: string[] = [];
  let level: Confidence['level'] = 'high';
  const bump = (to: Confidence['level']) => {
    const rank = { high: 0, medium: 1, low: 2 } as const;
    if (rank[to] > rank[level]) level = to;
  };
  const age = priceAge(d.updatedAt, now);
  if (age.days == null) {
    reasons.push('This price has no date on it.');
    bump('medium');
  } else if (age.days > 14) {
    reasons.push(`The price is ${age.days} days old.`);
    bump('low');
  } else if (age.days > 7) {
    reasons.push(`The price is ${age.days} days old.`);
    bump('medium');
  }
  if (d.low == null || d.high == null) {
    reasons.push('Only one price point is available.');
    bump('medium');
  } else if (d.market > 0 && (d.high - d.low) / d.market > 2) {
    reasons.push('Listings for this card vary a lot.');
    bump('medium');
  }
  if (typical && d.market > 0 && Math.abs(typical.value - d.market) / d.market > 0.25) {
    reasons.push(`The price moved recently: the typical price this month is about $${typical.value.toFixed(2)}.`);
    bump('medium');
  }
  if (d.market < 1) reasons.push('Cheap cards swing a lot in price.');
  return { level, reasons, low: d.low, high: d.high };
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
