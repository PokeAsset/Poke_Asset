import { EbayItem } from './server';
import { Card } from './types';

// Words that mean the listing is not a single raw card in normal condition.
const SKIP = /\b(psa|bgs|cgc|sgc|ace|graded|grade|slab|lot|lots|bundle|proxy|custom|digital|online|code|sealed|booster|pack|bulk|collection|choose|pick|reprint|replica|fake|orica|metal|beckett|pristine|gem\s*m(?:in)?t|japanese|japan|jpn|jp|korean|chinese|german|french|italian|spanish|portuguese|thai|indonesian)\b/i;

export type Deal = {
  item: EbayItem;
  /** price plus shipping when eBay gave one */
  total: number;
  market: number;
  /** 0.25 = 25% below market */
  belowPct: number;
  /** so far below market (over 35%) that it is probably a different version, a grade or a scam, so it is not shown as a deal */
  warn: boolean;
};


/** Titles often print "3/70". If the set's printed total is known and the title shows a different total, it is another set's card. */
const sameSetTotal = (title: string, card: Card): boolean => {
  const total = (card.set as any)?.printedTotal;
  if (!total) return true;
  const m = title.match(/\b(\d{1,3})\s*\/\s*(\d{1,3})\b/);
  return !m || Number(m[2]) === Number(total);
};

const numPart = (c: Card) => String(c.number ?? '').split('/')[0].replace(/^0+/, '').toLowerCase();

/**
 * Keeps single, raw, fixed-price US-dollar listings of this card that cost less than its market price.
 * Auctions are skipped because their price is only the current bid.
 */
export function findDeals(items: EbayItem[], card: Card, market: number, minBelow = 0.1): Deal[] {
  const num = numPart(card);
  const first = card.name.toLowerCase().split(/\s+/)[0];
  const out: Deal[] = [];
  for (const it of items) {
    if (it.price == null || it.price <= 0) continue;
    if (it.currency && it.currency !== 'USD') continue;
    if (it.buyingOptions.length && !it.buyingOptions.includes('FIXED_PRICE')) continue;
    const title = it.title.toLowerCase();
    if (SKIP.test(title)) continue;
    if (/\bgraded\b/i.test(it.condition ?? '')) continue; // eBay itself says this is a graded card ("Ungraded" is fine)
    if (!title.includes(first)) continue;
    if (!sameSetTotal(title, card)) continue;
    if (num && !new RegExp(`(^|[^0-9a-z])0*${num.replace(/[^a-z0-9]/g, '')}([^0-9a-z]|$)`).test(title)) continue;
    const total = it.price + (it.shipping ?? 0);
    const belowPct = (market - total) / market;
    if (belowPct < minBelow) continue;
    out.push({ item: it, total, market, belowPct, warn: belowPct > 0.35 });
  }
  return out.sort((a, b) => b.belowPct - a.belowPct);
}

export type GradeKey = 'raw' | 'PSA 10' | 'PSA 9';

/** Fixed-price USD listings of this card, cheapest first. Raw = ungraded single cards; "PSA 10"/"PSA 9" = that slab only. */
export function lowestFor(items: EbayItem[], card: Card, grade: GradeKey = 'raw'): { item: EbayItem; total: number }[] {
  const num = numPart(card);
  const first = card.name.toLowerCase().split(/\s+/)[0];
  const slab = grade === 'raw' ? null : new RegExp(`\\bpsa\\s*${grade.split(' ')[1]}\\b`, 'i');
  const lotWords = /\b(lot|lots|bundle|proxy|custom|digital|online|code|sealed|booster|pack|bulk|collection|choose|pick|reprint|replica|fake|orica|metal)\b/i;
  const out: { item: EbayItem; total: number }[] = [];
  for (const it of items) {
    if (it.price == null || it.price <= 0) continue;
    if (it.currency && it.currency !== 'USD') continue;
    if (it.buyingOptions.length && !it.buyingOptions.includes('FIXED_PRICE')) continue;
    const title = it.title.toLowerCase();
    if (!title.includes(first)) continue;
    if (!sameSetTotal(title, card)) continue;
    if (num && !new RegExp(`(^|[^0-9a-z])0*${num.replace(/[^a-z0-9]/g, '')}([^0-9a-z]|$)`).test(title)) continue;
    if (slab) {
      if (!slab.test(title) || lotWords.test(title)) continue;
    } else if (SKIP.test(title)) continue;
    out.push({ item: it, total: it.price + (it.shipping ?? 0) });
  }
  return out.sort((a, b) => a.total - b.total);
}

/** "2h 15m", "3d 4h", "Ended" */
export function timeLeft(iso?: string | null, now = Date.now()): string {
  if (!iso) return '';
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return 'Ended';
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${Math.max(1, m)}m left`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m left`;
  return `${Math.floor(h / 24)}d ${h % 24}h left`;
}
