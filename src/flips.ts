import { GradeOdds, worthGrading } from './gradeMath';

/** Rough shape of PSA results for raw cards. An assumption, not data. Only the chance of a 10 is user-chosen. */
const REST = { g9: 0.4 / 0.7, g8: 0.2 / 0.7, g7: 0.07 / 0.7, low: 0.03 / 0.7 };
export const GRADING_COST_DEFAULT = 30;
export const SELL_FEE_DEFAULT = 13;

/** Odds for a chance of PSA 10 (0.05 to 0.9); the rest is spread with the same shape. */
export function oddsForTen(p10: number): GradeOdds {
  const p = Math.max(0.05, Math.min(0.9, p10));
  const rest = 1 - p;
  return { g10: p, g9: rest * REST.g9, g8: rest * REST.g8, g7: rest * REST.g7, low: rest * REST.low };
}

export type FlipInput = {
  /** what the raw card costs to buy, shipping included */
  buy: number;
  /** market price of the raw card: used where a grade has no price */
  raw: number | null;
  psa10: number | null;
  psa9: number | null;
  psa8?: number | null;
  odds: GradeOdds;
  gradingCost: number;
  sellFeePct: number;
};

export type FlipResult = {
  ok: boolean;
  reason?: string;
  /** expected sale price of the graded card, before fees */
  expected: number;
  /** expected profit after fees and grading cost, minus the buy price */
  profit: number;
  profitPct: number | null;
  verdict: 'flip' | 'thin' | 'no';
  /** chance of a PSA 10 at which this flip breaks even, or null */
  breakEven10: number | null;
};

const none = (reason: string): FlipResult => ({ ok: false, reason, expected: 0, profit: 0, profitPct: null, verdict: 'no', breakEven10: null });

/** Buy raw, grade it, sell the slab. Grades with no price are counted at the raw price (the card sells as raw at worst). */
export function flipMath(i: FlipInput): FlipResult {
  if (!(i.buy > 0)) return none('No buy price.');
  const raw = i.raw ?? i.buy;
  const w = worthGrading({
    prices: { raw, psa10: i.psa10, psa9: i.psa9, psa8: i.psa8 ?? null, psa7: null },
    odds: i.odds,
    gradingCost: i.gradingCost,
    sellFeePct: i.sellFeePct,
  });
  if (!w.ok) return none(w.reason ?? 'Not enough graded prices.');
  const keep = 1 - Math.max(0, Math.min(100, i.sellFeePct)) / 100;
  const expected = w.rows.reduce((n, r) => n + r.odds * r.price, 0);
  const profit = w.gradedNet - i.buy;
  const verdict: FlipResult['verdict'] = profit >= Math.max(10, i.buy * 0.2) ? 'flip' : profit > 0 ? 'thin' : 'no';

  let breakEven10: number | null = null;
  const p10 = i.psa10 ?? raw;
  const restOdds = 1 - i.odds.g10;
  if (restOdds > 0 && keep > 0) {
    const rest = (expected - i.odds.g10 * p10) / restOdds;
    const target = (i.buy + i.gradingCost) / keep;
    if (p10 !== rest) {
      const p = (target - rest) / (p10 - rest);
      if (p >= 0 && p <= 1) breakEven10 = p;
    }
  }
  return { ok: true, expected, profit, profitPct: (profit / i.buy) * 100, verdict, breakEven10 };
}
