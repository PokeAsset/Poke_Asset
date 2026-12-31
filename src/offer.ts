import { PLATFORMS, feesFor, profitFor } from './seller';

/**
 * "Is this offer fair?" Compares what someone offers for a card with its estimated value and with what the owner
 * would keep selling it alone on eBay. These are rules of thumb, shown to the user as such, not facts about any buyer.
 */
export type OfferKind = 'high' | 'good' | 'fair' | 'low' | 'verylow';
export type OfferResult = { kind: OfferKind; ratio: number; ebayNet: number; headline: string; text: string };

const EBAY = PLATFORMS.find((p) => p.id === 'ebay')!;
const money = (n: number) => `$${n.toFixed(2)}`;

/** What you keep from one sale on eBay after fees, before shipping. */
export const ebayNet = (value: number) => Math.max(0, value - feesFor(EBAY, value, 0).total);

/**
 * Rules of thumb (shown to people as such):
 *   Good price   : 90% of the estimated value or more (near market)
 *   Fair price   : 70% to 90%
 *   Lowball      : under 70%
 */
export const GOOD_AT = 0.9;
export const FAIR_AT = 0.7;

export function checkOffer(offer: number, value: number): OfferResult | null {
  if (!(value > 0) || !(offer >= 0) || !isFinite(offer) || !isFinite(value)) return null;
  const net = ebayNet(value);
  const ratio = offer / value;
  const pct = `${Math.round(ratio * 100)}%`;
  if (ratio >= 1.15) {
    return {
      kind: 'high', ratio, ebayNet: net,
      headline: 'Well above the estimate',
      text: `${money(offer)} is ${pct} of the estimated value. That would be great if it's real. Be careful: some scammers offer too much, then ask you to send back the extra. Wait until the payment has fully cleared before you hand over the card.`,
    };
  }
  if (ratio >= GOOD_AT) {
    return {
      kind: 'good', ratio, ebayNet: net,
      headline: 'Good price',
      text: `${money(offer)} is ${pct} of the estimated value, close to market. ${value >= 3 ? `Selling it yourself on eBay you would keep about ${money(net)} after fees (before shipping), so this is as good or better, with no fees, shipping or waiting.` : 'This card is cheap, so selling it alone costs more in fees and shipping than it is worth. This is a fine price.'}`,
    };
  }
  if (ratio >= FAIR_AT) {
    return {
      kind: 'fair', ratio, ebayNet: net,
      headline: 'Fair price',
      text: `${money(offer)} is ${pct} of the estimated value. A little under market. Shops usually pay less than market because they have to resell the card, and selling on eBay would leave you about ${money(net)}. You could ask for a bit more.`,
    };
  }
  if (ratio >= 0.5) {
    return {
      kind: 'low', ratio, ebayNet: net,
      headline: 'Lowball',
      text: `${money(offer)} is ${pct} of the estimated value. That is low. If it's a card shop, ask what percent of market they pay and get a second quote. If it's a private buyer, or you're not in a hurry, compare eBay listings and ask at least one other buyer.`,
    };
  }
  return {
    kind: 'verylow', ratio, ebayNet: net,
    headline: 'Very low',
    text: `${money(offer)} is only ${pct} of the estimated value. Don't accept this without checking the price yourself on eBay and TCGplayer and asking another buyer. Lowball offers are common when someone thinks you don't know what the card is worth.`,
  };
}

/** Price bands for one card, using the same rules of thumb as checkOffer. */
export function priceTiers(value: number): { good: number; fair: number; lowball: number } | null {
  if (!(value > 0) || !isFinite(value)) return null;
  const r = (n: number) => Math.round(n * 100) / 100;
  return { good: r(value * GOOD_AT), fair: r(value * FAIR_AT), lowball: r(value * FAIR_AT) };
}

/** General safe-selling reminders. Common sense, not legal advice. */
export const SCAM_TIPS: string[] = [
  'Check the price yourself before you answer. Anyone who rushes you ("today only") is a warning sign.',
  'Never ship before the payment has cleared in your own account. A screenshot of a payment is not a payment.',
  'Be careful with offers far above your price, especially if the buyer then asks you to refund the difference.',
  'Refuse gift cards, wire transfers and crypto as payment, and sell through a site with buyer and seller protection when you can.',
  'To sell in person, meet in a public place or a card shop, and bring the cards yourself.',
  'Take clear photos of the card and keep your shipping receipt and tracking number.',
];

/** Shipping a seller would pay, assumed from the card's value: a stamped envelope for cheap cards, tracked and insured above that. */
export const assumedShipping = (value: number) => (value < 20 ? 1.5 : value < 100 ? 5 : 9);

export type SellOption = { id: string; label: string; keep: number; note: string };

/**
 * What you would keep at each place, next to the offer on the table. Estimates from the fee tables in seller.ts plus
 * an assumed shipping cost (shown to the person). The best option comes first. Fees and shipping are not exact.
 */
export function sellCompare(value: number, offer: number | null): { options: SellOption[]; ship: number; best: string } | null {
  if (!(value > 0) || !isFinite(value)) return null;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const ship = assumedShipping(value);
  const net = (id: string, shipCost: number) => {
    const p = PLATFORMS.find((x) => x.id === id)!;
    return Math.max(0, r2(profitFor(p, { price: value, shipCharged: 0, shipCost, supplies: 0.25, cost: 0 }).net));
  };
  const options: SellOption[] = [
    { id: 'tcg', label: 'TCGplayer', keep: net('tcg', ship), note: 'after fees and shipping' },
    { id: 'ebay', label: 'eBay', keep: net('ebay', ship), note: 'after fees and shipping' },
    { id: 'person', label: 'In person at full price', keep: r2(value), note: 'no fees, but you have to find a buyer' },
  ];
  if (offer != null && isFinite(offer) && offer >= 0) options.push({ id: 'offer', label: 'The offer you got', keep: r2(offer), note: 'paid now, no shipping or waiting' });
  options.sort((a, b) => b.keep - a.keep);
  return { options, ship, best: options[0].label };
}
