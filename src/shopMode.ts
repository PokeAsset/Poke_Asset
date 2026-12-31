/** "At the card shop" mode: a single cash offer for several cards, compared with their market value. */
export const SHOP_LOW = 0.5;
export const SHOP_HIGH = 0.65;
export const SHOP_TARGET = 0.6;

export type ShopCard = { name: string; total: number };
export type ShopRead = {
  market: number;
  offer: number;
  pct: number;
  kind: 'good' | 'fair' | 'low' | 'lowball';
  fairLow: number;
  fairHigh: number;
  ask: number;
  accept: boolean;
  headline: string;
  advice: string;
  reply: string;
};

const r0 = (n: number) => Math.round(n);
const $ = (n: number) => `$${r0(n).toLocaleString('en-US')}`;

export function shopOffer(cards: ShopCard[], offer: number): ShopRead | null {
  const market = cards.reduce((n, c) => n + (isFinite(c.total) && c.total > 0 ? c.total : 0), 0);
  if (!(market > 0) || !isFinite(offer) || offer < 0) return null;
  const ratio = offer / market;
  const pct = r0(ratio * 100);
  const kind = ratio >= SHOP_HIGH ? 'good' : ratio >= SHOP_LOW ? 'fair' : ratio >= 0.4 ? 'low' : 'lowball';
  const fairLow = market * SHOP_LOW;
  const fairHigh = market * SHOP_HIGH;
  const ask = Math.max(r0(market * SHOP_TARGET), r0(offer) + 1);
  const accept = ratio >= SHOP_TARGET;
  const n = cards.filter((c) => c.total > 0).length;
  const headline = `They are offering ${pct}% of market value (${$(offer)} for ${$(market)} of cards).`;
  const advice =
    kind === 'good'
      ? `That is at or above a typical shop cash offer (${$(fairLow)} to ${$(fairHigh)}). It is a fair deal.`
      : kind === 'fair'
        ? `That is inside the typical shop cash range of ${$(fairLow)} to ${$(fairHigh)}. You could still ask for a little more, or ask about store credit, which is often higher.`
        : kind === 'low'
          ? `That is below the typical shop cash range of ${$(fairLow)} to ${$(fairHigh)}. Counter before you accept.`
          : `That is well below the typical shop cash range of ${$(fairLow)} to ${$(fairHigh)}. Do not accept it. Counter, or try another shop.`;
  const reply = accept
    ? `Thanks, ${$(offer)} works for me.`
    : `Thanks for the offer. I checked current TCGplayer market prices and these ${n} card${n === 1 ? '' : 's'} come to about ${$(market)} together. Shops usually pay around 50-65% of market in cash, so I was hoping for about ${$(ask)}. Could you do ${$(ask)}? If not, I will sell them online.`;
  return { market: Math.round(market * 100) / 100, offer, pct, kind, fairLow, fairHigh, ask, accept, headline, advice, reply };
}
