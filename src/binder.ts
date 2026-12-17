import { Binder, OwnedEntry, Place } from './types';

export const BINDER_COLORS = ['#b3261e', '#1e5fb3', '#2e7d32', '#6a1b9a', '#c98a00', '#37474f'];
export const LAYOUTS = [
  { label: '3 × 3 pockets', rows: 3, cols: 3 },
  { label: '2 × 2 pockets', rows: 2, cols: 2 },
  { label: '4 × 3 pockets', rows: 3, cols: 4 },
];

type Dim = Pick<Binder, 'rows' | 'cols'>;
type Sheets = Pick<Binder, 'sheets'>;

export const slotsPerPage = (b: Dim) => b.rows * b.cols;
/** every sheet has two sides */
export const pageCount = (b: Sheets) => b.sheets * 2;
/** spread 0 = the front cover opens onto page 0; the last spread ends on the back cover */
export const spreadCount = (b: Sheets) => b.sheets + 1;

/** Which pages you see when the binder is open at this spread. null = inside of a cover. */
export function spreadPages(b: Sheets, spread: number): { left: number | null; right: number | null } {
  return { left: spread <= 0 ? null : 2 * spread - 1, right: spread >= b.sheets ? null : 2 * spread };
}
export const pageToSpread = (page: number) => (page % 2 === 0 ? page / 2 : (page + 1) / 2);

export const slotKey = (page: number, slot: number) => `${page}:${slot}`;

/** The entries sitting in this binder, keyed by "page:slot". */
export function binderSlots(owned: OwnedEntry[], binderId: string): Map<string, OwnedEntry> {
  const m = new Map<string, OwnedEntry>();
  for (const e of owned) if (e.place && e.place.binderId === binderId) m.set(slotKey(e.place.page, e.place.slot), e);
  return m;
}
export const filledCount = (owned: OwnedEntry[], binderId: string) => binderSlots(owned, binderId).size;

/** Puts an entry in a pocket (or takes it out when place is null). Whatever was in that pocket is taken out. */
export function withPlacement(owned: OwnedEntry[], entryKey: string, place: Place | null): OwnedEntry[] {
  return owned.map((e) => {
    if (e.key === entryKey) return { ...e, place: place ?? undefined };
    if (place && e.place && e.place.binderId === place.binderId && e.place.page === place.page && e.place.slot === place.slot) {
      return { ...e, place: undefined };
    }
    return e;
  });
}

export function withoutBinder(owned: OwnedEntry[], binderId: string): OwnedEntry[] {
  return owned.map((e) => (e.place?.binderId === binderId ? { ...e, place: undefined } : e));
}

const num = (n: string) => {
  const v = parseInt(String(n ?? '').split('/')[0], 10);
  return isNaN(v) ? Infinity : v;
};
/** Collector order: set release date, then set name, then card number. */
export function collectorOrder(a: OwnedEntry, b: OwnedEntry): number {
  const da = (a.card.set as any).releaseDate ?? '';
  const db = (b.card.set as any).releaseDate ?? '';
  if (da !== db) return da < db ? -1 : 1;
  if (a.card.set.name !== b.card.set.name) return a.card.set.name.localeCompare(b.card.set.name);
  const na = num(a.card.number);
  const nb = num(b.card.number);
  if (na !== nb) return na - nb;
  return String(a.card.number).localeCompare(String(b.card.number)) || a.card.name.localeCompare(b.card.name);
}

/** Fills the empty pockets of a binder, in order, with cards that are not in a binder yet. */
export function autoArrange(owned: OwnedEntry[], binder: Binder): { owned: OwnedEntry[]; placed: number; left: number } {
  const taken = binderSlots(owned, binder.id);
  const waiting = owned.filter((e) => !e.place).sort(collectorOrder);
  const next = new Map<string, Place>();
  let i = 0;
  const per = slotsPerPage(binder);
  for (let page = 0; page < pageCount(binder) && i < waiting.length; page++) {
    for (let slot = 0; slot < per && i < waiting.length; slot++) {
      if (taken.has(slotKey(page, slot))) continue;
      next.set(waiting[i].key, { binderId: binder.id, page, slot });
      i++;
    }
  }
  return {
    owned: owned.map((e) => (next.has(e.key) ? { ...e, place: next.get(e.key) } : e)),
    placed: next.size,
    left: waiting.length - next.size,
  };
}

export const placeLabel = (b: Binder | undefined, p: Place | undefined) =>
  b && p ? `${b.name} · page ${p.page + 1}` : '';
