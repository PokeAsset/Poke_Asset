// Keep / Sell / Grade for Shoebox Mode. Pure maths on real prices: no AI guessing anywhere in this file.
import { GradeOdds, GradePrices, worthGrading } from './gradeMath';
import { gradeValue } from './gradeValue';

export type Action = 'keep' | 'sell' | 'grade';

export type DecisionInput = {
  /** raw (ungraded) value in dollars, or null when unknown */
  raw: number | null;
  /** sold prices for graded copies (null = no sale known) */
  graded: { psa10: number | null; psa9: number | null; psa8: number | null; psa7: number | null };
  /** the grade estimate: most likely whole grade plus the 80% range */
  grade: { likely: number; low: number; high: number } | null;
  /** chance of each grade, if known (from the grade engine). Without it the likely grade is used alone. */
  odds?: GradeOdds | null;
  /** how clearly the photos showed the card, 0 to 1 */
  photoConfidence?: number;
  /** selling fee percent (eBay about 13) */
  sellFeePct?: number;
  /** grading fee + shipping + insurance for one card, dollars (about 15 to 25 plus shipping) */
  gradingCost?: number;
  /** shipping you pay when you sell a raw card */
  rawShipping?: number;
  /** the owner wants to keep it */
  keep?: boolean;
};

export type Decision = {
  action: Action;
  /** one plain sentence for the headline */
  headline: string;
  reasons: string[];
  /** what you keep from selling raw, after fees and shipping */
  netRaw: number | null;
  /** expected net from grading then selling (uses the odds when given) */
  netGradedExpected: number | null;
  /** net if the card lands at the LOW end of the range (the bad case) */
  netGradedLow: number | null;
  /** net if it lands at the HIGH end (the good case) */
  netGradedHigh: number | null;
  /** extra money from grading versus selling raw (expected case) */
  gradingGain: number | null;
  /** the money figure that goes with the recommended action */
  netPayoff: number | null;
};

/** Rules of thumb, all visible to the user. Change them here. */
export const RULES = {
  keepBelow: 1, // under this a single card is bulk: keep it or sell by the pile
  minGradeLikely: 8, // below a likely PSA 8 grading rarely pays
  minGain: 10, // expected extra money needed to bother grading
  minGainPct: 0.15, // ...and at least this share of the raw net
  worstCaseLoss: 20, // the low end of the range may lose at most this much
  minPhotoConfidence: 0.4,
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function decide(i: DecisionInput): Decision {
  const fee = i.sellFeePct ?? 13;
  const cost = i.gradingCost ?? 25;
  const ship = i.rawShipping ?? 0;
  const keepRate = 1 - Math.max(0, Math.min(100, fee)) / 100;
  const base = { netRaw: null, netGradedExpected: null, netGradedLow: null, netGradedHigh: null, gradingGain: null, netPayoff: null } as const;

  if (i.keep) {
    const netRaw = i.raw != null ? r2(i.raw * keepRate - ship) : null;
    return { ...base, action: 'keep', headline: 'Keep it.', reasons: ['You marked this card to keep.'], netRaw, netPayoff: null };
  }
  if (i.raw == null) {
    return { ...base, action: 'sell', headline: 'No price yet: check its sold listings before you decide.', reasons: ['This card has no raw price in the catalog.'], netPayoff: null };
  }

  const netRaw = r2(i.raw * keepRate - ship);
  if (i.raw < RULES.keepBelow) {
    return { ...base, netRaw, action: 'keep', headline: 'Keep it, or sell it in a pile.', reasons: [`Worth under $${RULES.keepBelow}: fees and shipping would eat the sale.`], netPayoff: netRaw };
  }

  const prices: GradePrices = { raw: i.raw, psa10: i.graded.psa10, psa9: i.graded.psa9, psa8: i.graded.psa8, psa7: i.graded.psa7 };
  const reasons: string[] = [];
  const sellOnly = (why: string[]): Decision => ({ ...base, netRaw, action: 'sell', headline: `Sell it raw: about $${netRaw.toFixed(2)} after fees.`, reasons: why, netPayoff: netRaw });

  if (!i.grade) return sellOnly(['No grade estimate yet. Estimate the grade to see whether grading could pay.']);
  if (prices.psa10 == null && prices.psa9 == null) return sellOnly(['No graded sale prices are known for this card, so grading cannot be judged.']);
  if ((i.photoConfidence ?? 1) < RULES.minPhotoConfidence) reasons.push('The photos were hard to read, so the grade is uncertain.');

  // value at the likely grade, at the low end and at the high end of the range
  const at = (g: number) => gradeValue(g, prices, cost, fee).netGain; // gain versus selling raw, after fees and grading cost
  const gainLikely = at(i.grade.likely);
  const gainLow = at(i.grade.low);
  const gainHigh = at(i.grade.high);
  const netAt = (gain: number | null) => (gain == null ? null : r2(gain + netRaw + ship)); // gain is measured against raw*keep, shipping applies to both
  let expectedNet: number | null = netAt(gainLikely);
  let gain: number | null = gainLikely;
  if (i.odds) {
    const w = worthGrading({ prices, odds: i.odds, gradingCost: cost, sellFeePct: fee });
    if (w.ok) {
      gain = r2(w.gain);
      expectedNet = r2(w.gradedNet - ship);
    }
  }
  const netGradedLow = netAt(gainLow);
  const netGradedHigh = netAt(gainHigh);
  const out = { netRaw, netGradedExpected: expectedNet, netGradedLow, netGradedHigh, gradingGain: gain };

  if (gain == null) return sellOnly(['No sold price is known for the estimated grade.']);

  const needGain = Math.max(RULES.minGain, netRaw * RULES.minGainPct);
  const likelyOk = i.grade.likely >= RULES.minGradeLikely;
  const worstOk = gainLow == null || gainLow >= -RULES.worstCaseLoss;
  const lowShown = gainLow == null ? null : r2(gainLow);

  if (gain >= needGain && likelyOk && worstOk && (i.photoConfidence ?? 1) >= RULES.minPhotoConfidence) {
    reasons.push(`Expected to net about $${expectedNet!.toFixed(2)} graded versus $${netRaw.toFixed(2)} raw: about $${gain.toFixed(2)} more after fees and the grading cost.`);
    if (lowShown != null) reasons.push(lowShown >= 0 ? 'Even at the low end of the grade range you would not lose money.' : `At the low end of the range you would lose about $${Math.abs(lowShown).toFixed(2)}.`);
    return { ...out, action: 'grade', headline: `Grade it: about $${gain.toFixed(2)} more than selling raw (expected).`, reasons, netPayoff: expectedNet };
  }

  // not worth grading: say exactly why, then sell
  if (!likelyOk) reasons.push(`Most likely grade is PSA ${i.grade.likely}. Below PSA ${RULES.minGradeLikely}, graded copies rarely sell for enough to cover the cost.`);
  if (gain < needGain) reasons.push(gain > 0 ? `Grading is only expected to add about $${gain.toFixed(2)}, less than the $${needGain.toFixed(2)} needed to be worth the risk.` : `Grading is expected to lose about $${Math.abs(gain).toFixed(2)} after fees and the grading cost.`);
  if (!worstOk && lowShown != null) reasons.push(`If it grades at the low end, you could lose about $${Math.abs(lowShown).toFixed(2)}.`);
  return { ...out, action: 'sell', headline: `Sell it raw: about $${netRaw.toFixed(2)} after fees.`, reasons, netPayoff: netRaw };
}
