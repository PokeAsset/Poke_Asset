import { PLATFORMS, feesFor } from './seller';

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

export function checkOffer(offer: number, value: number): OfferResult | null {
  if (!(value > 0) || !(offer >= 0) || !isFinite(offer) || !isFinite(value)) return null;
  const net = ebayNet(value);
  // Very cheap cards are not worth listing alone: compare with 60% of the value instead.
  const benchmark = value >= 3 ? net : value * 0.6;
  const ratio = offer / value;
  const pct = `${Math.round(ratio * 100)}%`;
  if (offer >= value * 1.15) {
    return {
      kind: 'high', ratio, ebayNet: net,
      headline: 'Well above the estimate',
      text: `${money(offer)} is ${pct} of the estimated value. That would be great if it's real. Be careful: some scammers offer too much, then ask you to send back the extra. Wait until the payment has fully cleared before you hand over the card.`,
    };
  }
  if (offer >= benchmark) {
    return {
      kind: 'good', ratio, ebayNet: net,
      headline: 'Fair or good',
      text: `${money(offer)} is ${pct} of the estimated value. ${value >= 3 ? `Selling it yourself on eBay you would keep about ${money(net)} after fees (before shipping), so this offer is as good or better, with no fees, shipping or waiting.` : 'This card is cheap, so selling it alone costs more in fees and shipping than it is worth. This is a fine price.'}`,
    };
  }
  if (offer >= benchmark * 0.8) {
    return {
      kind: 'fair', ratio, ebayNet: net,
      headline: 'Close to fair',
      text: `${money(offer)} is ${pct} of the estimated value. A bit under what you would keep on eBay (about ${money(net)}), but fine if you want cash now. You could ask for a little more.`,
    };
  }
  if (offer >= value * 0.5) {
    return {
      kind: 'low', ratio, ebayNet: net,
      headline: 'On the low side',
      text: `${money(offer)} is ${pct} of the estimated value. Card shops often pay about half to most of market because they need to resell the card, so this can be normal for a shop. If it's a private buyer, or you're not in a hurry, compare eBay listings and ask at least one other buyer.`,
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
  const benchmark = value >= 3 ? ebayNet(value) : value * 0.6;
  const r = (n: number) => Math.round(n * 100) / 100;
  return { good: r(benchmark), fair: r(benchmark * 0.8), lowball: r(value * 0.5) };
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
