import { Card, Condition } from './types';
import { marketPrice, priceDetail, variantList } from './api';
import { CONDITION_FACTORS } from './valuePrefs';
import { PLATFORMS, feesFor } from './seller';

/**
 * Shoebox mode: someone found a box of old cards and wants to know what it is worth and what to do with it.
 * Everything here is a rule of thumb on top of TCGplayer's Near Mint market prices, and the screen says so.
 */

export type BoxItem = { id: string; card: Card; qty: number; condition: Condition; variant?: string; keep?: boolean };
export type Verdict = 'grade' | 'sell' | 'lot' | 'bulk' | 'keep' | 'noprice';

export const CONDITIONS: Condition[] = ['Mint', 'Near Mint', 'Lightly Played', 'Moderately Played', 'Heavily Played', 'Damaged'];

/** Rules of thumb (dollars of Near Mint market price). They are guesses, not facts, and are shown to the user. */
export const GRADE_MIN = 40; // grading costs about $30, so cheaper cards rarely pay off
export const GRADE_SHOW_MIN = 30; // below this Near Mint value, grading loses money, so the grading question is not shown
export const SELL_MIN = 5; // worth listing on its own after fees
export const LOT_MIN = 1; // below this a card is bulk
export const MAX_ITEMS = 500;

export const VERDICT_LABEL: Record<Verdict, string> = {
  grade: 'Check for grading',
  sell: 'Sell',
  lot: 'Sell in a lot',
  bulk: 'Bulk',
  keep: 'Keep',
  noprice: 'No price yet',
};

const money = (n: number) => `$${n.toFixed(2)}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const EBAY = PLATFORMS.find((p) => p.id === 'ebay')!;

export const itemId = (card: Card, condition: Condition, variant?: string) => `${card.id}|${variant ?? ''}|${condition}`;

/** Adds one copy; the same card, printing and condition just goes up by one. */
export function addItem(list: BoxItem[], card: Card, condition: Condition, variant?: string): BoxItem[] {
  const id = itemId(card, condition, variant);
  if (list.some((x) => x.id === id)) return list.map((x) => (x.id === id ? { ...x, qty: Math.min(999, x.qty + 1) } : x));
  if (list.length >= MAX_ITEMS) return list;
  return [...list, { id, card, qty: 1, condition, variant }];
}

export const removeItem = (list: BoxItem[], id: string) => list.filter((x) => x.id !== id);

export function setQty(list: BoxItem[], id: string, qty: number): BoxItem[] {
  if (qty <= 0) return removeItem(list, id);
  return list.map((x) => (x.id === id ? { ...x, qty: Math.min(999, Math.floor(qty)) } : x));
}

export const toggleKeep = (list: BoxItem[], id: string): BoxItem[] => list.map((x) => (x.id === id ? { ...x, keep: !x.keep } : x));

/** Changes a card's condition or printing. If that matches another row, the two rows are combined. */
export function changeItem(list: BoxItem[], id: string, change: { condition?: Condition; variant?: string | null }): BoxItem[] {
  const cur = list.find((x) => x.id === id);
  if (!cur) return list;
  const condition = change.condition ?? cur.condition;
  const variant = change.variant === undefined ? cur.variant : change.variant ?? undefined;
  const nid = itemId(cur.card, condition, variant);
  if (nid === id) return list;
  const other = list.find((x) => x.id === nid);
  const moved: BoxItem = { ...cur, id: nid, condition, variant, qty: other ? Math.min(999, other.qty + cur.qty) : cur.qty, keep: cur.keep || other?.keep };
  return list.filter((x) => x.id !== id && x.id !== nid).concat(moved);
}

export type Rated = {
  item: BoxItem;
  /** Near Mint market price of one copy, before the condition estimate */
  market: number | null;
  /** estimated value of one copy in its condition */
  unit: number | null;
  total: number | null;
  /** what you keep from one copy sold alone on eBay, after fees, before shipping */
  net: number | null;
  verdict: Verdict;
  why: string;
};

export function rate(item: BoxItem): Rated {
  const market = marketPrice(item.card, item.variant);
  const unit = market == null ? null : round2(market * (CONDITION_FACTORS[item.condition] ?? 1));
  const total = unit == null ? null : round2(unit * item.qty);
  const net = unit == null ? null : round2(unit - feesFor(EBAY, unit, 0).total);
  const goodShape = item.condition === 'Mint' || item.condition === 'Near Mint';
  let verdict: Verdict;
  let why: string;
  if (item.keep) {
    verdict = 'keep';
    why = 'You marked this one to keep.';
  } else if (unit == null || market == null) {
    verdict = 'noprice';
    why = 'This card has no price in the catalog yet. Check its TCGplayer page or eBay listings.';
  } else if (goodShape && market >= GRADE_MIN) {
    verdict = 'grade';
    why = `At ${money(market)} raw, a good grade could pay off. Look at centering, corners and surface first, then use the grade estimate.`;
  } else if (unit >= SELL_MIN) {
    verdict = 'sell';
    why = `Worth listing on its own. About ${money(net ?? 0)} after eBay fees, before shipping.`;
  } else if (unit >= LOT_MIN) {
    verdict = 'lot';
    why = 'Fees and shipping take most of a single sale. It sells better together with other cards in a lot.';
  } else {
    verdict = 'bulk';
    why = 'Under $1. Keep it for fun or sell it by the pile.';
  }
  return { item, market, unit, total, net, verdict, why };
}

/** Rated cards, most valuable first (cards with no price last). */
export function rateAll(items: BoxItem[]): Rated[] {
  return items
    .map(rate)
    .sort((a, b) => (b.unit ?? -1) - (a.unit ?? -1) || a.item.card.name.localeCompare(b.item.card.name));
}

export type BoxSummary = {
  cards: number;
  kinds: number;
  value: number;
  unpriced: number;
  byVerdict: Record<Verdict, { count: number; value: number }>;
};

export function summarize(rated: Rated[]): BoxSummary {
  const byVerdict = { grade: { count: 0, value: 0 }, sell: { count: 0, value: 0 }, lot: { count: 0, value: 0 }, bulk: { count: 0, value: 0 }, keep: { count: 0, value: 0 }, noprice: { count: 0, value: 0 } } as BoxSummary['byVerdict'];
  let cards = 0;
  let value = 0;
  let unpriced = 0;
  for (const r of rated) {
    cards += r.item.qty;
    byVerdict[r.verdict].count += r.item.qty;
    if (r.total == null) unpriced += r.item.qty;
    else {
      value += r.total;
      byVerdict[r.verdict].value += r.total;
    }
  }
  return { cards, kinds: rated.length, value: round2(value), unpriced, byVerdict };
}

/** If a card has several printings and none was chosen, says which one it is priced as. */
export function printingHint(item: BoxItem): string | null {
  if (item.variant) return null;
  const priced = variantList(item.card).filter((v) => v.market != null);
  if (priced.length < 2) return null;
  const used = priceDetail(item.card).variant;
  return `Priced as ${used ?? 'the first printing'}. This card has ${priced.length} printings with different prices, so pick yours.`;
}

export const sellQuery = (card: Card) => `${card.name} ${card.set.name} ${(card.number ?? '').split('/')[0]}`.trim();
