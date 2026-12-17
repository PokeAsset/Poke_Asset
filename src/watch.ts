import { EbayItem } from './server';
import { lowestFor } from './deals';
import { Card } from './types';

export type TargetHit = { item: EbayItem; total: number };

/**
 * Fixed-price, single, raw listings of a card at or under your target price. Listings under 40% of market are skipped,
 * because that low is nearly always a different card, a lot or a scam.
 */
export function targetHits(items: EbayItem[], card: Card, target: number, market: number | null): TargetHit[] {
  return lowestFor(items, card, 'raw')
    .filter((x) => x.total <= target && (market == null || x.total >= market * 0.4))
    .slice(0, 3);
}
