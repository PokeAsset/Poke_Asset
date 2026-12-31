import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Card } from './types';

const DIRECT = 'https://api.pokemontcg.io/v2';
const SITE = (process.env.EXPO_PUBLIC_API_BASE ?? (Platform.OS === 'web' ? '' : 'https://pokeasset-nine.vercel.app')).replace(/\/$/, '');

async function fetchTimeout(url: string, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

/**
 * Reads the card catalog. Goes through the site's own /api/catalog first (it has a timeout, a retry and caching),
 * then falls back to pokemontcg.io directly. Failures come back as plain sentences, not "Load failed".
 */
async function catalog(kind: 'cards' | 'sets', params: Record<string, string>): Promise<any> {
  const qs = new URLSearchParams(params).toString();
  let reason = '';
  try {
    const r = await fetchTimeout(`${SITE}/api/catalog?kind=${kind}&${qs}`, 30000);
    if (r.ok) {
      const j = await r.json().catch(() => null);
      if (j && Array.isArray(j.data)) return j;
    }
    reason = `site catalog ${r.status}`;
  } catch {
    reason = 'site catalog unreachable';
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetchTimeout(`${DIRECT}/${kind}?${qs}`, 25000);
      if (r.ok) return await r.json();
      reason = `catalog ${r.status}`;
      if (r.status < 500 && r.status !== 429) break;
    } catch {
      reason = 'catalog timed out';
    }
  }
  throw new Error(`The card catalog is not answering right now (${reason}). Check your connection and try again in a moment.`);
}

const PRICE_KEYS = [
  'holofoil',
  'normal',
  'reverseHolofoil',
  '1stEditionHolofoil',
  '1stEditionNormal',
  'unlimitedHolofoil',
];

export const VARIANT_LABELS: Record<string, string> = {
  unlimitedNormal: 'Unlimited normal',
  holofoil: 'Holofoil',
  normal: 'Normal',
  reverseHolofoil: 'Reverse holofoil',
  '1stEditionHolofoil': '1st edition holofoil',
  '1stEditionNormal': '1st edition normal',
  unlimitedHolofoil: 'Unlimited holofoil',
};

export type PriceDetail = {
  market: number | null;
  low: number | null;
  high: number | null;
  variant: string | null;
  updatedAt?: string;
};

export type VariantPrice = { key: string; label: string; market: number | null; low: number | null; high: number | null };

const prettyKey = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

/** Every printing of a card that has a stored price (Normal, Holofoil, Reverse holofoil, 1st edition...). */
export function variantList(card: Card): VariantPrice[] {
  const prices = card.tcgplayer?.prices ?? {};
  return Object.keys(prices).map((k) => {
    const p = prices[k];
    return {
      key: k,
      label: VARIANT_LABELS[k] ?? prettyKey(k),
      market: typeof p.market === 'number' ? p.market : null,
      low: typeof p.low === 'number' ? p.low : null,
      high: typeof p.high === 'number' ? p.high : null,
    };
  });
}

/** Stored TCGplayer reading for a card (never rounded, never blended). Pass a variant key to read one printing. */
export function priceDetail(card: Card, variant?: string): PriceDetail {
  const prices = card.tcgplayer?.prices;
  const updatedAt = card.tcgplayer?.updatedAt;
  if (prices && variant && prices[variant] && typeof prices[variant].market === 'number') {
    const p = prices[variant];
    return {
      market: p.market as number,
      low: typeof p.low === 'number' ? p.low : null,
      high: typeof p.high === 'number' ? p.high : null,
      variant: VARIANT_LABELS[variant] ?? prettyKey(variant),
      updatedAt,
    };
  }
  if (prices) {
    for (const k of PRICE_KEYS) {
      const p = prices[k];
      if (p && typeof p.market === 'number') {
        return {
          market: p.market,
          low: typeof p.low === 'number' ? p.low : null,
          high: typeof p.high === 'number' ? p.high : null,
          variant: VARIANT_LABELS[k] ?? k,
          updatedAt,
        };
      }
    }
  }
  return { market: null, low: null, high: null, variant: null, updatedAt };
}

export type PriceAge = { days: number | null; label: string; stale: boolean };

/** How old a stored price is. Prices older than a week are flagged, since TCGplayer data normally refreshes daily. */
export function priceAge(updatedAt?: string | null, now: number = Date.now()): PriceAge {
  if (!updatedAt) return { days: null, label: 'no price date', stale: false };
  const t = new Date(String(updatedAt).replace(/\//g, '-')).getTime();
  if (isNaN(t)) return { days: null, label: 'no price date', stale: false };
  const days = Math.max(0, Math.floor((now - t) / 86400000));
  const label = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return { days, label, stale: days > 7 };
}

export function marketPrice(card: Card, variant?: string): number | null {
  return priceDetail(card, variant).market;
}

export function formatMoney(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '—';
  return `$${n.toFixed(2)}`;
}

export function formatSigned(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '—';
  return `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;
}

export function formatPct(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;
}

export function formatDate(s?: string | null): string {
  if (!s) return 'no date';
  const d = new Date(s.replace(/\//g, '-'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

async function query(q: string, pageSize = 24, orderBy?: string): Promise<Card[]> {
  const params: Record<string, string> = { q, pageSize: String(pageSize), select: 'id,name,number,rarity,set,images,tcgplayer' };
  if (orderBy) params.orderBy = orderBy;
  const json = await catalog('cards', params);
  return json.data as Card[];
}

/** Cards with this collector number in a set whose printed total matches (for example 13 of 108). Used to read a card without AI. */
export async function lookupByNumber(number: string, total: string): Promise<Card[]> {
  const n = number.replace(/"/g, '').trim();
  const t = total.replace(/\D/g, '');
  if (!n || !t) return [];
  return query(`number:"${n}" set.printedTotal:${t}`, 20).catch(() => [] as Card[]);
}

export async function searchCards(text: string): Promise<Card[]> {
  const t = text.trim();
  if (!t) return [];
  const safe = t.replace(/"/g, '');
  const numeric = /^\d+$/.test(safe);
  const q = numeric ? `number:${safe}` : `name:"${safe}*" OR set.name:"${safe}*"`;
  return query(q, 24);
}

/**
 * Fetch the latest copy of specific cards by their catalog ids. Uses the copies the server refreshes every day
 * (/api/cardprices) when they are fresh, and reads only the remaining cards live from the catalog.
 */
export async function fetchCardsByIds(ids: string[]): Promise<Card[]> {
  const unique = Array.from(new Set(ids));
  const out: Card[] = [];
  const got = new Set<string>();
  for (let i = 0; i < unique.length; i += 50) {
    try {
      const r = await fetchTimeout(`${SITE}/api/cardprices?ids=${encodeURIComponent(unique.slice(i, i + 50).join(','))}`, 10000);
      if (!r.ok) continue;
      const j = await r.json().catch(() => null);
      for (const c of (j && Array.isArray(j.data) ? j.data : []) as Card[]) {
        if (c && c.id && !got.has(c.id)) {
          got.add(c.id);
          out.push(c);
        }
      }
    } catch {
      // no saved copies: read live below
    }
  }
  const rest = unique.filter((id) => !got.has(id));
  for (let i = 0; i < rest.length; i += 20) {
    const chunk = rest.slice(i, i + 20);
    const q = chunk.map((id) => `id:"${id}"`).join(' OR ');
    const part = await query(q, 250);
    out.push(...part);
  }
  return out;
}

export type RankedCard = { card: Card; price: number; variant: string; updatedAt: string | null };

/**
 * Cards ranked by raw TCGplayer market estimate (via pokemontcg.io). Cards without a verified market price are
 * left out. Looks at every printing (holofoil, normal, reverse holo, 1st edition), not only holofoil.
 */
export async function rankedCards(seriesList?: string[], rarity?: string, size = 60): Promise<RankedCard[]> {
  const extra: string[] = [];
  if (seriesList && seriesList.length) extra.push(`(${seriesList.map((x) => `set.series:"${x}"`).join(' OR ')})`);
  if (rarity) extra.push(`rarity:"${rarity}"`);

  const rank = (cards: Card[]): RankedCard[] => {
    const out: RankedCard[] = [];
    cards.forEach((c) => {
      const best = variantList(c)
        .filter((v) => v.market != null && v.market > 0)
        .sort((x, y) => (y.market ?? 0) - (x.market ?? 0))[0];
      if (best && best.market != null) out.push({ card: c, price: best.market, variant: best.label, updatedAt: c.tcgplayer?.updatedAt ?? null });
    });
    return out.sort((x, y) => y.price - x.price);
  };

  // The catalog cannot sort by price, so one page of 250 is just the first 250 cards it happens to return (old sets first).
  // Instead, fetch EVERY card above a price floor, across pages, starting with a high floor and lowering it only
  // until at least `size` cards are found. Every card above the floor is included, so the top `size` are the real top.
  const PAGE = 250;
  const MAX_PAGES = 4;
  let last: RankedCard[] = [];
  for (const floor of [1500, 600, 300, 100, 40]) {
    const price = PRICE_KEYS.map((k) => `tcgplayer.prices.${k}.market:[${floor} TO *]`).join(' OR ');
    const q = [`(${price})`, ...extra].join(' ');
    const params = (page: number) => ({ q, pageSize: String(PAGE), page: String(page), select: 'id,name,number,rarity,set,images,tcgplayer' });
    const first = await catalog('cards', params(1));
    let cards = (first.data ?? []) as Card[];
    const total = Number(first.totalCount ?? cards.length);
    const pages = Math.min(MAX_PAGES, Math.ceil(total / PAGE));
    if (pages > 1) {
      const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => catalog('cards', params(i + 2)).catch(() => ({ data: [] }))));
      for (const r of rest) cards = cards.concat((r.data ?? []) as Card[]);
    }
    last = rank(cards);
    if (last.length >= size) return last.slice(0, size);
  }
  return last.slice(0, size);
}

/** Cards with the highest stored raw market estimates. */
export async function topCards(era?: string, rarity?: string, size = 24): Promise<Card[]> {
  return (await rankedCards(era ? [era] : undefined, rarity, size)).map((r) => r.card);
}

const SEED: { name: string; number: string }[] = [
  { name: 'Latias & Latios-GX', number: '170' },
  { name: 'Umbreon VMAX', number: '215' },
  { name: 'Gengar & Mimikyu-GX', number: '165' },
  { name: 'Lucky Stadium', number: '' },
  { name: 'Lugia-EX', number: '' },
  { name: 'Rayquaza VMAX', number: '218' },
];

/** Home screen "Most valuable in the catalog" grid. */
export async function featuredCards(): Promise<Card[]> {
  const out = await Promise.all(
    SEED.map(async (s) => {
      const q = s.number ? `name:"${s.name}" number:${s.number}` : `name:"${s.name}"`;
      const r = await query(q, 20).catch(() => [] as Card[]);
      return r.sort((a, b) => (marketPrice(b) ?? 0) - (marketPrice(a) ?? 0))[0];
    }),
  );
  return out.filter(Boolean) as Card[];
}

/** Finds catalog cards for a name read from a photo, best match first. */
const matchMemo = new Map<string, { t: number; v: Card[] }>();
/** Same lookup asked again within an hour is answered from memory (instant, no network). */
const MATCH_TTL = 24 * 3600_000; // a looked-up card is reused for 24 hours
const MATCH_KEY = 'pokeasset.matchcache.v1';
type StoredMatches = Record<string, { t: number; v: Card[] }>;
let stored: StoredMatches | null = null;
async function loadStored(): Promise<StoredMatches> {
  if (stored) return stored;
  try {
    const raw = await AsyncStorage.getItem(MATCH_KEY);
    stored = raw ? (JSON.parse(raw) as StoredMatches) : {};
  } catch {
    stored = {};
  }
  return stored as StoredMatches;
}
async function saveStored(k: string, v: Card[]): Promise<void> {
  try {
    const all = await loadStored();
    all[k] = { t: Date.now(), v: v.slice(0, 5) }; // the best few matches are enough
    const keys = Object.keys(all);
    if (keys.length > 120) {
      keys.sort((a, b) => all[a].t - all[b].t).slice(0, keys.length - 120).forEach((x) => delete all[x]);
    }
    await AsyncStorage.setItem(MATCH_KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: the lookup still works, it just is not saved
  }
}

/** Finds the catalog card(s) for a name + number. Repeat lookups within 24 hours are answered from the device, with no network call. */
/** Extra clues read from the card: the number after the slash (identifies the set) and gold star / promo / celebrations looks. */
export type MatchHints = { total?: string | null; special?: string | null };

export async function matchCards(name: string, number?: string | null, setName?: string | null, rarity?: string | null, hints: MatchHints = {}): Promise<Card[]> {
  const k = `${name}|${number ?? ''}|${setName ?? ''}|${rarity ?? ''}|${hints.total ?? ''}|${hints.special ?? ''}`.toLowerCase();
  const hit = matchMemo.get(k);
  if (hit && Date.now() - hit.t < MATCH_TTL) return hit.v;
  const disk = (await loadStored())[k];
  if (disk && Date.now() - disk.t < MATCH_TTL && disk.v.length) {
    matchMemo.set(k, { t: disk.t, v: disk.v });
    return disk.v;
  }
  const v = await matchCardsLive(name, number, setName, rarity, hints);
  if (v.length) {
    if (matchMemo.size > 200) matchMemo.delete(matchMemo.keys().next().value as string);
    matchMemo.set(k, { t: Date.now(), v });
    saveStored(k, v);
  }
  return v;
}

/** Ranks catalog cards for a read: number, set total, set name, special look (gold star, promo, celebrations), then rarity. */
export function scoreMatch(c: Card, o: { num?: string; want?: string; rar?: string; total?: string; special?: string | null }): number {
  const setName = c.set.name.toLowerCase();
  const total = String(c.set.printedTotal ?? '').replace(/^0+/, '');
  let sc = 0;
  if (o.num && c.number.toLowerCase() === o.num.toLowerCase()) sc += 4;
  if (o.total && total === o.total.replace(/^0+/, '')) sc += 4;
  if (o.want && setName.includes(o.want)) sc += 3;
  if (o.special === 'gold_star') sc += c.name.includes('★') ? 5 : -2;
  if (o.special === 'promo') sc += /promo/.test(setName) ? 4 : /^[a-z]/i.test(c.number) ? 1 : -1;
  if (o.special === 'celebrations') sc += /celebrations/.test(setName) ? 5 : -1;
  if (o.rar && (c.rarity ?? '').toLowerCase().includes(o.rar)) sc += 1;
  return sc;
}

async function matchCardsLive(name: string, number?: string | null, setName?: string | null, rarity?: string | null, hints: MatchHints = {}): Promise<Card[]> {
  const n = name.replace(/"/g, '').replace(/\s*[★*]\s*$/, '').trim();
  if (!n) return [];
  const num = (number ?? '').split('/')[0].replace(/^0+/, '').replace(/[^A-Za-z0-9]/g, '');
  const total = String(hints.total ?? (number ?? '').split('/')[1] ?? '').replace(/\D/g, '');
  const special = hints.special ?? null;
  const tries: string[] = [];
  if (special === 'gold_star') tries.push(`name:"${n} ★"`);
  if (num && total) tries.push(`name:"${n}" number:"${num}" set.printedTotal:${total}`);
  if (num) tries.push(`name:"${n}" number:"${num}"`);
  tries.push(`name:"${n}*"`);
  for (const q of tries) {
    const found = await query(q, 30).catch(() => [] as Card[]);
    if (found.length) {
      const o = { num, want: (setName ?? '').toLowerCase(), rar: (rarity ?? '').toLowerCase().trim(), total, special };
      return found.sort((a, b) => scoreMatch(b, o) - scoreMatch(a, o));
    }
  }
  return [];
}

export type SetInfo = {
  id: string;
  name: string;
  ptcgoCode?: string;
  series: string;
  printedTotal: number;
  total: number;
  releaseDate: string;
  images?: { symbol?: string; logo?: string };
};

/** Every set the catalog has ever released, newest first. */
export async function fetchSets(): Promise<SetInfo[]> {
  const json = await catalog('sets', {
    orderBy: '-releaseDate',
    pageSize: '250',
    select: 'id,name,ptcgoCode,series,printedTotal,total,releaseDate,images',
  });
  return json.data as SetInfo[];
}

/** All cards in one set, every page. */
export async function fetchSetCards(setId: string): Promise<Card[]> {
  const out: Card[] = [];
  for (let page = 1; page <= 8; page++) {
    const json = await catalog('cards', {
      q: `set.id:"${setId}"`,
      pageSize: '250',
      page: String(page),
      select: 'id,name,number,rarity,set,images,tcgplayer',
    });
    out.push(...(json.data as Card[]));
    if ((json.data as Card[]).length < 250) break;
  }
  const n = (c: Card) => parseInt(c.number, 10);
  return out.sort((a, b) => (isNaN(n(a)) || isNaN(n(b)) ? a.number.localeCompare(b.number) : n(a) - n(b)));
}

export type SetArt = { small: string; large: string; price: number };

const artCache = new Map<string, Promise<Record<string, SetArt>>>();
let artChain: Promise<unknown> = Promise.resolve();

/**
 * One representative card image per set (the most valuable card with a price), used as the set's picture.
 * One era per call, calls are queued one after another so the catalog is not flooded.
 */
export function fetchEraArt(series: string[]): Promise<Record<string, SetArt>> {
  const key = series.join('|');
  const cached = artCache.get(key);
  if (cached) return cached;
  const job = artChain.then(async () => {
    const s = series.map((x) => `set.series:"${x}"`).join(' OR ');
    const price = ['holofoil', 'normal', 'reverseHolofoil', '1stEditionHolofoil']
      .map((k) => `tcgplayer.prices.${k}.market:[15 TO *]`)
      .join(' OR ');
    const out: Record<string, SetArt> = {};
    for (let page = 1; page <= 3; page++) {
      const json = await catalog('cards', { q: `(${s}) (${price})`, pageSize: '250', page: String(page), select: 'id,images,set,tcgplayer' });
      const data = (json.data ?? []) as Card[];
      data.forEach((c) => {
        const p = marketPrice(c) ?? 0;
        const have = out[c.set.id];
        if (!have || p > have.price) out[c.set.id] = { small: c.images.small, large: c.images.large, price: p };
      });
      if (data.length < 250) break;
    }
    return out;
  });
  artChain = job.catch(() => undefined);
  const result = job.catch(() => {
    artCache.delete(key);
    return {} as Record<string, SetArt>;
  });
  artCache.set(key, result);
  return result;
}

/** Opens the card on TCGplayer (their own page, so the live price can be checked there). */
export const cardTcgplayerUrl = (card: Card): string =>
  card.tcgplayer?.url ||
  `https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&view=grid&q=${encodeURIComponent(`${card.name} ${(card.number ?? '').split('/')[0]}`.trim())}`;
