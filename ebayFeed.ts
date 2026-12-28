import { featuredCards, marketPrice } from './api';
import { Deal, findDeals } from './deals';
import { EbayItem, searchEbay } from './server';
import { Card } from './types';

export type FeedDeal = Deal & { card: Card; wishlist: boolean };

const TTL = 15 * 60 * 1000;
let cache: { at: number; key: string; deals: FeedDeal[] } | null = null;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * "Best deals": live eBay listings priced below the market price of popular cards (and your wishlist cards first).
 * Uses at most 6 eBay searches by default, then remembers the answer for 15 minutes so opening the tab again costs nothing.
 */
export async function loadBestDeals(
  wishlist: Card[],
  onPartial?: (d: FeedDeal[]) => void,
  opts: { cards?: number; per?: number } = {},
): Promise<FeedDeal[]> {
  const nCards = opts.cards ?? 6;
  const per = opts.per ?? 3;
  const key = `${nCards}:${per}:${wishlist.slice(0, 3).map((c) => c.id).join(',')}`;
  if (cache && cache.key === key && Date.now() - cache.at < TTL) return cache.deals;
  const featured = await featuredCards().catch(() => [] as Card[]);
  const wl = new Set(wishlist.map((c) => c.id));
  const pool = [...wishlist.slice(0, 3), ...featured.filter((c) => !wl.has(c.id))]
    .filter((c) => marketPrice(c) != null)
    .slice(0, nCards);
  const all: FeedDeal[] = [];
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i];
    const market = marketPrice(c) as number;
    try {
      const r = await searchEbay(`${c.name} ${String(c.number ?? '').split('/')[0]}`.trim(), 'best', 'cards', 0, { buy: 'bin', limit: 30 });
      for (const d of findDeals(r.items, c, market).filter((x) => !x.warn).slice(0, per)) all.push({ ...d, card: c, wishlist: wl.has(c.id) });
    } catch (e: any) {
      if (i === 0) throw e; // not set up / keys rejected: let the screen say so
    }
    all.sort((a, b) => b.belowPct - a.belowPct);
    onPartial?.([...all]);
    if (i < pool.length - 1) await wait(400);
  }
  cache = { at: Date.now(), key, deals: all };
  return all;
}

const ENDING_TTL = 5 * 60 * 1000;
let endingCache: { at: number; items: EbayItem[] } | null = null;

/** Pokémon card auctions that end soonest (current bid, bid count and end time come from eBay). One eBay search, remembered 5 minutes. */
export async function loadEndingSoon(): Promise<EbayItem[]> {
  if (endingCache && Date.now() - endingCache.at < ENDING_TTL) return endingCache.items;
  const r = await searchEbay('cards', 'ending', 'cards', 0, { buy: 'auction', limit: 30 });
  const now = Date.now();
  const items = r.items.filter((i) => i.endsAt && Date.parse(i.endsAt) > now).slice(0, 20);
  endingCache = { at: Date.now(), items };
  return items;
}






