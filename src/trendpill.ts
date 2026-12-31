export type TrendPill = { label: string; tone: 'up' | 'down' | 'flat'; pct: number };

/**
 * One plain-words line for the month: today's price against the 30-day average.
 * Within 3% either way counts as stable, so small wiggles are not called a trend.
 */
export function trendPill(now: number | null | undefined, day30: number | null | undefined): TrendPill | null {
  if (!(typeof now === 'number' && now > 0) || !(typeof day30 === 'number' && day30 > 0)) return null;
  const pct = Math.round(((now - day30) / day30) * 1000) / 10;
  if (Math.abs(pct) < 3) return { label: 'Stable this month', tone: 'flat', pct };
  const n = Math.abs(Math.round(pct));
  return pct > 0 ? { label: `Trending up +${n}% this month`, tone: 'up', pct } : { label: `Trending down -${n}% this month`, tone: 'down', pct };
}
