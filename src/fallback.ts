import { EbayItem, epnLink, searchEbay } from './server';
import { Card } from './types';
import { sellQuery } from './shoebox';

/**
 * When a card has no catalog price, estimate a range from what sellers are asking on eBay right now.
 * Asking prices are not sold prices, and a search can pull in other printings, so the app labels this clearly.
 */
export type AskingRange = { low: number; median: number; high: number; count: number };

const NOT_RAW = /\b(lots?|bundles?|psa|bgs|cgc|sgc|graded|slab|proxy|custom|reprint|replica|fake|digital|code card|booster|pack|sealed|empty|binder|collection)\b/i;

const pct = (sorted: number[], p: number) => {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

export function askingRange(items: EbayItem[]): AskingRange | null {
  const prices = items
    .filter((x) => x.price != null && x.price > 0 && isFinite(x.price) && (x.currency == null || x.currency === 'USD') && !NOT_RAW.test(x.title ?? ''))
    .map((x) => x.price as number)
    .sort((a, b) => a - b);
  if (prices.length < 3) return null;
  const r = (n: number) => Math.round(n * 100) / 100;
  return { low: r(pct(prices, 0.2)), median: r(pct(prices, 0.5)), high: r(pct(prices, 0.8)), count: prices.length };
}

export async function fetchAskingRange(card: Card): Promise<AskingRange | null> {
  const res = await searchEbay(sellQuery(card), 'price-low', 'cards', 0, { buy: 'bin', limit: 30 });
  return askingRange(res.items);
}

/** eBay search showing only items that actually sold (a free way to see real sale prices). */
export const ebaySoldUrl = (q: string): string =>
  epnLink(`https://www.ebay.com/sch/i.php?_nkw=${encodeURIComponent(`pokemon ${q}`.trim())}&LH_Sold=1&LH_Complete=1`, 'pokeasset-sold');
