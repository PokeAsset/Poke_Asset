import { Card } from './types';
import { marketPrice } from './api';

export type PlanMode = 'main' | 'master';
export type PlanRow = { card: Card; price: number; cumulative: number; within: boolean };
export type Plan = {
  considered: number;
  ownedCount: number;
  missingCount: number;
  rows: PlanRow[];
  unpriced: Card[];
  /** cost of every priced missing card */
  costToFinish: number;
  /** how many cards the budget covers, cheapest first */
  addable: number;
  spend: number;
  leftToFinish: number;
};

const numberOf = (c: Card): number | null => {
  const m = /^\d+/.exec(String(c.number ?? '').trim());
  return m ? parseInt(m[0], 10) : null;
};

/**
 * Which cards are still missing and the cheapest order to buy them in.
 * "main" = the numbered set (up to the printed total); "master" = every card in the set, secret rares included.
 */
export function planCompletion(cards: Card[], ownedIds: Set<string>, budget: number | null, mode: PlanMode, printedTotal?: number): Plan {
  const considered = cards.filter((c) => {
    if (mode === 'master' || !printedTotal) return true;
    const n = numberOf(c);
    return n != null && n <= printedTotal;
  });
  const missing = considered.filter((c) => !ownedIds.has(c.id));
  const priced = missing
    .map((c) => ({ card: c, price: marketPrice(c) }))
    .filter((x): x is { card: Card; price: number } => x.price != null && x.price >= 0)
    .sort((a, b) => a.price - b.price);
  const unpriced = missing.filter((c) => marketPrice(c) == null);
  let run = 0;
  const rows: PlanRow[] = priced.map((x) => {
    run += x.price;
    return { card: x.card, price: x.price, cumulative: Math.round(run * 100) / 100, within: budget != null && run <= budget + 1e-9 };
  });
  const within = rows.filter((r) => r.within);
  const costToFinish = Math.round(run * 100) / 100;
  const spend = within.length ? within[within.length - 1].cumulative : 0;
  return {
    considered: considered.length,
    ownedCount: considered.length - missing.length,
    missingCount: missing.length,
    rows,
    unpriced,
    costToFinish,
    addable: within.length,
    spend,
    leftToFinish: Math.max(0, Math.round((costToFinish - spend) * 100) / 100),
  };
}
