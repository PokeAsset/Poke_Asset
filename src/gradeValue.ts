// What a grade is worth in dollars: the price at the estimated grade, how much more than raw, and what is left after fees and grading cost.
import { GradePrices } from './gradeMath';

export type GradeValue = {
  grade: number;
  /** sale price at the estimated grade (null when no sold price is known for it) */
  gradedPrice: number | null;
  /** true when the grade is 6 or lower: graded cards at that level sell near the raw price */
  atRaw: boolean;
  raw: number | null;
  /** gradedPrice - raw */
  uplift: number | null;
  upliftPct: number | null;
  /** after the selling fee and the grading cost, compared with selling raw after the same fee */
  netGain: number | null;
};

export function gradeValue(grade: number, prices: GradePrices, gradingCost: number, sellFeePct: number): GradeValue {
  const raw = prices.raw;
  const atRaw = grade <= 6;
  const table: Record<number, number | null> = { 10: prices.psa10, 9: prices.psa9, 8: prices.psa8, 7: prices.psa7 };
  const gradedPrice = atRaw ? raw : table[Math.max(7, Math.min(10, Math.round(grade)))] ?? null;
  const keep = 1 - Math.max(0, Math.min(100, sellFeePct)) / 100;
  const uplift = gradedPrice != null && raw != null ? Math.round((gradedPrice - raw) * 100) / 100 : null;
  const upliftPct = uplift != null && raw ? (uplift / raw) * 100 : null;
  const netGain = gradedPrice != null && raw != null ? Math.round((gradedPrice * keep - Math.max(0, gradingCost) - raw * keep) * 100) / 100 : null;
  return { grade, gradedPrice, atRaw, raw, uplift, upliftPct, netGain };
}
