/** Groups of rarities and a rough guess of how many cards of each you pull in a 36-pack box. The guesses are editable in the app. */
export type TierKey = 'rare' | 'double' | 'ultra' | 'illus' | 'chase';
export const TIERS: { key: TierKey; label: string; pulls: number }[] = [
  { key: 'rare', label: 'Rare / Holo Rare', pulls: 24 },
  { key: 'double', label: 'Double Rare / ex / V', pulls: 5 },
  { key: 'ultra', label: 'Ultra Rare / VMAX / Full Art', pulls: 2.5 },
  { key: 'illus', label: 'Illustration Rare', pulls: 3.5 },
  { key: 'chase', label: 'Special Illustration / Secret / Hyper', pulls: 0.8 },
];
export const PACKS_DEFAULT = 36;
export const BULK_PER_PACK_DEFAULT = 0.15;

/** Which tier a rarity belongs to. Commons, uncommons and promos return null. */
export function classify(rarity?: string | null): TierKey | null {
  const r = (rarity ?? '').trim();
  if (!r) return null;
  if (/(special illustration|secret|hyper|rainbow|rare shiny|shiny ultra|rare gold|black white rare)/i.test(r)) return 'chase';
  if (/^illustration rare$/i.test(r)) return 'illus';
  if (/(ultra rare|rare ultra|vmax|vstar|v-union|full art|rare prime|rare break|legend|amazing|radiant)/i.test(r)) return 'ultra';
  if (/(double rare|rare holo (ex|gx|v|star)|ace spec|shiny rare)/i.test(r)) return 'double';
  if (/^(rare|rare holo|holo rare)$/i.test(r)) return 'rare';
  return null;
}

export type TierStat = { key: TierKey; label: string; count: number; priced: number; avg: number | null };

export function tierStats(cards: { rarity?: string | null; price: number | null }[]): TierStat[] {
  return TIERS.map((t) => {
    const inTier = cards.filter((c) => classify(c.rarity) === t.key);
    const priced = inTier.filter((c) => c.price != null && c.price >= 0) as { price: number }[];
    const avg = priced.length ? priced.reduce((n, c) => n + c.price, 0) / priced.length : null;
    return { key: t.key, label: t.label, count: inTier.length, priced: priced.length, avg };
  });
}

/** Expected value of cards in one box: pulls × average price per tier, plus a small bulk value per pack. */
export function boxEv(stats: { avg: number | null; pulls: number }[], packs: number, bulkPerPack: number): number {
  const hits = stats.reduce((n, s) => n + (s.avg != null ? s.avg * s.pulls : 0), 0);
  return hits + Math.max(0, packs) * Math.max(0, bulkPerPack);
}

export function ripVerdict(evNet: number, boxPrice: number): 'rip' | 'close' | 'hold' {
  if (!(boxPrice > 0)) return 'close';
  if (evNet >= boxPrice * 1.1) return 'rip';
  if (evNet <= boxPrice * 0.8) return 'hold';
  return 'close';
}

/** Change of a sealed price over its recorded history (percent), or null when there is too little. */
export function priceChange(history: { date: string; price: number }[] | null | undefined, days = 90, now = Date.now()): { pct: number; days: number } | null {
  if (!history || history.length < 2) return null;
  const pts = history
    .map((p) => ({ t: new Date(String(p.date).replace(/\//g, '-')).getTime(), price: p.price }))
    .filter((p) => !isNaN(p.t) && p.price > 0)
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const from = pts.find((p) => p.t >= now - days * 86400000) ?? pts[0];
  if (from === last || from.price <= 0) return null;
  return { pct: ((last.price - from.price) / from.price) * 100, days: Math.max(1, Math.round((last.t - from.t) / 86400000)) };
}
