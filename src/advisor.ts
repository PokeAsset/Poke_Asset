/**
 * "Sell, hold or grade?" Plain rules over numbers the app already has. Every reason is listed so the person can
 * see why, and nothing here is financial advice.
 */
export type SeriesPoint = { date: string; price: number };

export type AdviceInput = {
  market: number | null;
  copies: number;
  /** average price paid per copy, when known */
  avgCost: number | null;
  rawSeries: SeriesPoint[];
  psa10: number | null;
  psa9: number | null;
  gradingCost: number;
  sellFeePct: number;
};

export type Advice = {
  verdict: 'sell' | 'hold' | 'grade' | 'none';
  headline: string;
  reasons: string[];
  facts: { label: string; value: string }[];
};

const money = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(0)}%`;

/** Change over roughly the last 30 days, or null if there are not enough readings. */
export function recentTrend(series: SeriesPoint[]): number | null {
  const pts = series.filter((p) => p && p.price > 0 && !isNaN(Date.parse(p.date))).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const from = Date.parse(last.date) - 30 * 86400000;
  const ref = pts.find((p) => Date.parse(p.date) >= from) ?? pts[0];
  if (Date.parse(last.date) - Date.parse(ref.date) < 10 * 86400000) return null; // too short to mean anything
  return (last.price - ref.price) / ref.price;
}

/** Chance of a PSA 10 the card would need for grading to beat selling it raw. */
export function breakEvenTen(raw: number, psa10: number, psa9: number | null, cost: number, feePct: number): number | null {
  const keep = 1 - Math.max(0, Math.min(100, feePct)) / 100;
  const base = psa9 ?? raw; // assume the other outcomes sell like a PSA 9, or like raw when there is no PSA 9 price
  if (psa10 <= base) return null;
  const p = ((raw - base) * keep + cost) / (keep * (psa10 - base));
  return Math.max(0, p);
}

export function advise(i: AdviceInput): Advice {
  const facts: Advice['facts'] = [];
  if (i.market == null) {
    return { verdict: 'none', headline: 'Not enough price data yet', reasons: ['This card has no market price, so there is nothing to judge.'], facts };
  }
  const reasons: string[] = [];
  facts.push({ label: 'Market price', value: money(i.market) });
  const trend = recentTrend(i.rawSeries);
  if (trend != null) facts.push({ label: 'Last ~30 days', value: pct(trend) });
  let gain: number | null = null;
  if (i.copies > 0 && i.avgCost != null && i.avgCost > 0) {
    gain = (i.market - i.avgCost) / i.avgCost;
    facts.push({ label: 'You paid (avg)', value: money(i.avgCost) });
    facts.push({ label: 'Gain vs cost', value: pct(gain) });
  }
  let p10: number | null = null;
  if (i.psa10 != null && i.psa10 > 0) {
    facts.push({ label: 'PSA 10 price', value: money(i.psa10) });
    p10 = breakEvenTen(i.market, i.psa10, i.psa9, i.gradingCost, i.sellFeePct);
  }

  if (gain != null && gain >= 0.3 && trend != null && trend <= -0.08) {
    reasons.push(`You are up ${(gain * 100).toFixed(0)}% on what you paid.`);
    reasons.push(`The price has fallen ${(Math.abs(trend) * 100).toFixed(0)}% over about a month, so profit may be shrinking.`);
    return { verdict: 'sell', headline: 'Consider selling', reasons, facts };
  }
  if (gain != null && gain >= 1) {
    reasons.push(`It is worth about ${(gain + 1).toFixed(1)}× what you paid.`);
    if (trend != null) reasons.push(`The last month moved ${pct(trend)}.`);
    reasons.push('Taking some profit is one way to reduce risk. Prices can also keep rising.');
    return { verdict: 'sell', headline: 'Consider taking some profit', reasons, facts };
  }
  if (p10 != null && i.market >= 15 && p10 <= 0.4) {
    if (p10 <= 0) reasons.push('Even a PSA 9 would sell for more than grading costs, using the prices we have.');
    else reasons.push(`Using about ${money(i.gradingCost)} to grade and a ${i.sellFeePct}% selling fee, grading beats selling raw only if the card has about a ${(p10 * 100).toFixed(0)}% chance of a PSA 10 or better.`);
    reasons.push('Only you can judge the card in hand. PokéGrade gives a rough photo estimate, and a real grade can come back lower.');
    return { verdict: 'grade', headline: 'Grading could pay off', reasons, facts };
  }
  if (trend != null && trend >= 0.05) reasons.push(`The price is up ${(trend * 100).toFixed(0)}% over about a month.`);
  else if (trend != null && trend <= -0.08) reasons.push(`The price is down ${(Math.abs(trend) * 100).toFixed(0)}% over about a month. Selling into a drop locks in a lower price.`);
  else if (trend != null) reasons.push('The price has been fairly steady lately.');
  else reasons.push('There is not enough price history yet to see a trend.');
  if (gain != null) reasons.push(gain >= 0 ? `You are up ${(gain * 100).toFixed(0)}% on what you paid.` : `You are down ${(Math.abs(gain) * 100).toFixed(0)}% on what you paid.`);
  if (p10 != null && p10 > 0.4) reasons.push(`Grading would need roughly a ${Math.min(100, p10 * 100).toFixed(0)}% chance of a PSA 10 to beat selling raw, which is a high bar.`);
  return { verdict: 'hold', headline: 'No strong reason to sell or grade', reasons, facts };
}
