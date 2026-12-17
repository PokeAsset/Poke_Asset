export const OFFER_PCTS = [50, 60, 70, 80, 90, 100];

/** What to pay (or ask): market price × condition factor × your percentage. Null when there is no price. */
export function offerFor(market: number | null | undefined, factor: number, pct: number): number | null {
  if (market == null || !(market > 0) || !(pct > 0)) return null;
  return Math.round(market * factor * (pct / 100) * 100) / 100;
}

export type LedgerEntry = { id: string; kind: 'buy' | 'sell'; name: string; amount: number; at: string };

export function ledgerTotals(l: LedgerEntry[]): { bought: number; sold: number; net: number; count: number } {
  let bought = 0;
  let sold = 0;
  for (const x of l) {
    if (x.kind === 'buy') bought += x.amount;
    else sold += x.amount;
  }
  return { bought, sold, net: sold - bought, count: l.length };
}
