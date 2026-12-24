import { Card } from './types';
import { ebayNet } from './offer';

/* ---------- 1st Edition / Shadowless (vintage Wizards of the Coast sets) ---------- */

const VINTAGE_SETS = /^(base[1-5]|gym[12]|neo[1-4])$/i;
export const isVintage = (card: Card) => VINTAGE_SETS.test(card.set?.id ?? '');
export const canBeShadowless = (card: Card) => /^base1$/i.test(card.set?.id ?? '');

export type CompareRow = { what: string; first: string; shadowless: string; unlimited: string };
/** What to look at on the card itself. Written as plain descriptions: no card images are used. */
export const VINTAGE_ROWS: CompareRow[] = [
  { what: 'Stamp', first: 'A small black "Edition 1" stamp on the left, just under the artwork box', shadowless: 'No stamp', unlimited: 'No stamp' },
  { what: 'Shadow', first: 'No drop shadow (it only exists in the first Base Set print run)', shadowless: 'No drop shadow: the right edge of the artwork box is flat', unlimited: 'A soft shadow runs down the right side of the artwork box' },
  { what: 'Border / text', first: 'Thin lines, same as Shadowless', shadowless: 'The name font and the "Pokémon" lettering look thinner and cleaner', unlimited: 'The lettering is a little bolder and the copyright line says 1999-2000' },
];
export const VINTAGE_WARNING =
  'A 1st Edition or Shadowless card can be worth many times more than the same card in the Unlimited print. Check the card before you accept any price, and pick the right printing below.';

/* ---------- authenticity checklist ---------- */

export const AUTH_CHECKS: { id: string; title: string; how: string }[] = [
  { id: 'font', title: 'Text looks sharp and even', how: 'The letters are crisp, evenly spaced and the same weight as on a card you know is real. Blurry or too-bold text is a warning sign.' },
  { id: 'holo', title: 'Holo pattern matches', how: 'Tilt it in the light. Real holos have a clean, consistent pattern for that set. Smooth rainbow sheen with no pattern can mean a fake.' },
  { id: 'back', title: 'Back color is right', how: 'The blue on the back should be a deep, even blue with a clean border. Washed-out, purple or very light backs are a warning sign.' },
  { id: 'edge', title: 'Edge and thickness feel normal', how: 'Real cards have a thin dark layer inside the edge. Compare the thickness with a card you know is real.' },
  { id: 'number', title: 'Number and set symbol match', how: 'The number at the bottom and the set symbol match what the app read. A mismatch is worth a second look.' },
  { id: 'light', title: 'Light test (use a sleeve, be gentle)', how: 'Real cards block most light from a phone flashlight held behind them. Many fakes glow through.' },
];

/* ---------- cash vs store credit ---------- */

/** Rules of thumb for what a card shop pays. Not any one shop's offer: shops set their own rates. */
export const CASH_RANGE: [number, number] = [0.5, 0.6];
export const CREDIT_RANGE: [number, number] = [0.7, 0.8];
export const payoutRange = (value: number, range: [number, number]): [number, number] => [
  Math.round(value * range[0] * 100) / 100,
  Math.round(value * range[1] * 100) / 100,
];

/* ---------- listing and counter-offer writers ---------- */

const money = (n: number) => `$${n.toFixed(2)}`;
const SHORT: Record<string, string> = { Mint: 'Mint', 'Near Mint': 'NM', 'Lightly Played': 'LP', 'Moderately Played': 'MP', 'Heavily Played': 'HP', Damaged: 'Damaged' };

/** An eBay title (80 characters at most). */
export function ebayTitle(card: Card, condition: string, printing?: string): string {
  const num = card.number ? `${card.number}${card.set.printedTotal ? '/' + card.set.printedTotal : ''}` : '';
  const parts = ['Pokemon', card.name, num, card.set.name, printing && !/^normal$/i.test(printing) ? printing : '', SHORT[condition] ?? condition].filter(Boolean);
  let t = parts.join(' ');
  while (t.length > 80 && parts.length > 4) {
    parts.splice(parts.length - 2, 1); // drop the least important part before the condition
    t = parts.join(' ');
  }
  return t.slice(0, 80);
}

export function listingDescription(card: Card, condition: string, value: number, printing?: string): string {
  return [
    `${card.name} from ${card.set.name}${card.number ? `, card number ${card.number}` : ''}${printing && !/^normal$/i.test(printing) ? `, ${printing}` : ''}.`,
    `Condition: ${condition}. Please look at the photos: they show the actual card.`,
    `Market price at the time of listing is about ${money(value)} (TCGplayer market, adjusted for condition).`,
    'Ships in a sleeve and top loader inside a rigid mailer, with tracking. Smoke-free home.',
    'Message me with any questions before you buy.',
  ].join('\n');
}

export type Counter = { suggested: number; accept: boolean; text: string };
/** A polite reply to an offer. The numbers are the estimated value and what the seller would keep on eBay. */
export function counterOffer(value: number, offer: number, label = 'my cards'): Counter | null {
  if (!(value > 0) || !(offer >= 0) || !isFinite(value) || !isFinite(offer)) return null;
  const net = ebayNet(value);
  const goodFloor = Math.round(value * 0.9 * 100) / 100;
  if (offer >= goodFloor) {
    return { suggested: offer, accept: true, text: `Thanks for the offer. ${money(offer)} works for me for ${label}. Let me know how you'd like to pay and pick up, and I'll bring the cards in a sleeve.` };
  }
  // Ask for near market, but never below what eBay would leave me, and never below their offer.
  const suggested = Math.max(Math.round(Math.max(goodFloor, net) * 100) / 100, offer);
  return {
    suggested,
    accept: false,
    text:
      `Thanks for the offer, I appreciate it. I checked current market prices and ${label} come to about ${money(value)}. ` +
      `If I sold them myself on eBay I'd keep about ${money(net)} after fees, so ${money(offer)} is a bit low for me. ` +
      `Would you do ${money(suggested)}? I'm happy to meet in a public place or a card shop.`,
  };
}

/** A short "proof of value" receipt as a printable page. Values are estimates and say where they came from. */
export type ReceiptRow = { name: string; set: string; number: string; condition: string; qty: number; unit: number | null };
export function buildReceiptHtml(rows: ReceiptRow[], opts: { now?: Date; ref?: string } = {}): string {
  const now = opts.now ?? new Date();
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  const total = rows.reduce((n, r) => n + (r.unit == null ? 0 : r.unit * r.qty), 0);
  const keep = rows.reduce((n, r) => n + (r.unit == null ? 0 : ebayNet(r.unit) * r.qty), 0);
  const unpriced = rows.filter((r) => r.unit == null).length;
  const ref = opts.ref ?? `PA-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${Math.abs(rows.length * 7919 + Math.round(total)) % 10000}`;
  const body = rows
    .map((r) => `<tr><td>${esc(r.name)}<br><small>${esc(r.set)} #${esc(r.number)}</small></td><td>${esc(r.condition)}</td><td class="r">${r.qty}</td><td class="r">${r.unit == null ? '—' : money(r.unit)}</td><td class="r">${r.unit == null ? '—' : money(r.unit * r.qty)}</td></tr>`)
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Proof of value ${esc(ref)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{font:15px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;color:#111;max-width:760px;margin:24px auto;padding:0 16px}
h1{margin:0 0 4px;font-size:24px}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{padding:8px 6px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}.r{text-align:right}
.tot{font-size:20px;font-weight:700}.note{color:#555;font-size:12px;margin-top:14px}</style></head><body>
<h1>Proof of value</h1><div>Pokémon card estimate · ${esc(now.toISOString().slice(0, 10))} · Ref ${esc(ref)}</div>
<table><tr><th>Card</th><th>Condition</th><th class="r">Qty</th><th class="r">Each</th><th class="r">Total</th></tr>${body}</table>
<div class="tot">Estimated total: ${money(total)}</div>
<div>If sold card by card on eBay, about ${money(keep)} after fees (13.25% plus $0.40 per order), before shipping.</div>
${unpriced ? `<div>${unpriced} card kind(s) have no price yet and are not counted.</div>` : ''}
<div class="note">Source: TCGplayer Near Mint market prices, lowered for condition by a rule of thumb. These are estimates, not sold prices and not an offer to buy. Prices change. Made with PokéAsset.</div>
</body></html>`;
}
