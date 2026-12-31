import { Platform } from 'react-native';
import { Card, GradedInfo, SeriesPoint } from './types';
import { shrinkPhoto, shrinkToWidth } from './shrink';
import type { PhotoData } from './ui';

/**
 * Address of the PokéAsset server functions (the /api folder on Vercel).
 * In the browser the app calls its own site. In a native iOS build, set
 * EXPO_PUBLIC_API_BASE to your website address (for example https://pokeasset.com).
 */
const NATIVE_DEFAULT = 'https://pokeasset-nine.vercel.app';
const BASE =
  (process.env.EXPO_PUBLIC_API_BASE ?? (Platform.OS === 'web' ? '' : NATIVE_DEFAULT)).replace(/\/$/, '');

export class ServerError extends Error {
  notConfigured: boolean;
  constructor(message: string, notConfigured = false) {
    super(message);
    this.notConfigured = notConfigured;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ServerError('Could not reach the PokéAsset server. Check your connection.');
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // not JSON (for example the site returned a web page because the function is not deployed)
  }
  if (!res.ok || !json) {
    throw new ServerError(
      (json?.error ? `${json.error}${json.detail ? ` (${json.detail})` : ''}` : null) ??
        (res.status === 404
          ? 'The server functions are not deployed yet (the /api folder is missing on Vercel).'
          : `Server error (${res.status}).`),
      !!json?.notConfigured,
    );
  }
  return json as T;
}

const post = <T,>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/* ---------------- Gemini: assistant ---------------- */

export async function askAssistant(messages: { role: string; text: string }[], context: string): Promise<string> {
  const r = await post<{ text: string; lookups?: string[] }>('/api/assistant', { messages, context });
  const text = r.text || 'I did not get an answer. Try asking again.';
  return r.lookups && r.lookups.length ? `${text}\n\nLive lookups used: ${r.lookups.join('; ')}` : text;
}

export type StreamHandlers = { onText: (delta: string) => void; onStatus?: (s: string) => void };

/**
 * Asks the assistant and shows the answer as it is written. Gives up after 75 seconds in total or 35 seconds
 * of silence. Where the platform cannot stream (some native builds) it falls back to one waiting request.
 */
export async function askAssistantStream(
  messages: { role: string; text: string }[],
  context: string,
  h: StreamHandlers,
  signal?: AbortSignal,
): Promise<string[]> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  let silence: ReturnType<typeof setTimeout> | undefined;
  const bump = () => {
    if (silence) clearTimeout(silence);
    silence = setTimeout(() => ctl.abort(), 35000);
  };
  const overall = setTimeout(() => ctl.abort(), 75000);
  const tooSlow = () => new ServerError('The assistant took too long to answer. Try again, or ask a shorter question.');
  try {
    bump();
    let res: Response;
    try {
      res = await fetch(`${BASE}/api/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, context, stream: true }),
        signal: ctl.signal,
      });
    } catch {
      if (signal?.aborted) throw new ServerError('Stopped.');
      throw ctl.signal.aborted ? tooSlow() : new ServerError('Could not reach the PokéAsset server. Check your connection.');
    }
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.includes('ndjson')) {
      let j: any = null;
      try {
        j = await res.json();
      } catch {
        // not JSON
      }
      if (res.ok && j?.text) {
        h.onText(j.text);
        return j.lookups ?? [];
      }
      throw new ServerError(
        j?.error ?? (res.status === 404 ? 'The server functions are not deployed yet (the /api folder is missing on Vercel).' : res.status === 504 ? 'The server took too long to answer. Try again.' : `Server error (${res.status}).`),
        !!j?.notConfigured,
      );
    }
    const reader = (res as any).body?.getReader?.();
    if (!reader) {
      // no streaming here: use the one-shot endpoint
      const text = await askAssistant(messages, context);
      h.onText(text);
      return [];
    }
    const dec = new TextDecoder();
    let buf = '';
    let lookups: string[] = [];
    let got = false;
    const handle = (line: string) => {
      if (!line.trim()) return;
      let ev: any;
      try {
        ev = JSON.parse(line);
      } catch {
        return;
      }
      if (ev.t === 'text') {
        got = true;
        h.onStatus?.('');
        h.onText(ev.v);
      } else if (ev.t === 'status') h.onStatus?.(ev.v);
      else if (ev.t === 'done') lookups = ev.lookups ?? [];
      else if (ev.t === 'error') throw new ServerError(ev.v || 'The assistant had a problem.', !!ev.notConfigured);
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bump();
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          handle(buf.slice(0, i));
          buf = buf.slice(i + 1);
        }
      }
      handle(buf);
    } catch (e) {
      if (e instanceof ServerError) throw e;
      if (signal?.aborted) throw new ServerError('Stopped.');
      throw tooSlow();
    }
    if (!got) throw new ServerError('The assistant returned nothing. Try again.');
    return lookups;
  } finally {
    clearTimeout(overall);
    if (silence) clearTimeout(silence);
    signal?.removeEventListener('abort', onAbort);
  }
}

export type TestResult = { ok: boolean; ms: number; message: string };
export type Diagnostics = KeyStatus & { tests: { gemini: TestResult; prices: TestResult; catalog: TestResult; accounts: TestResult } };

export type ModelTime = { model: string; ok: boolean; ms: number; message: string };
export type ModelCompare = { current?: string; models: ModelTime[]; error?: string };

/** Times a tiny request on each Gemini model this key can use. */
export async function compareModels(): Promise<ModelCompare> {
  return call<ModelCompare>('/api/status?test=models');
}

/** Makes one small live call to each service and reports what each one said (no keys are returned). */
export async function runDiagnostics(): Promise<Diagnostics> {
  return call<Diagnostics>('/api/status?test=1');
}

export type KeyStatus = { gemini: boolean; prices: boolean; accounts?: boolean; model: string };

/** Which server keys are connected (true/false only, never the keys themselves). */
export async function getStatus(): Promise<KeyStatus> {
  return call<KeyStatus>('/api/status');
}

/* ---------------- Gemini: vision ---------------- */

const img = (p: PhotoData) => ({ mime: p.mime, data: p.base64 });

export type CardGuess = {
  name: string | null;
  setName?: string | null;
  number?: string | null;
  printedTotal?: string | null;
  /** gold_star, promo or celebrations when the card shows it */
  special?: string | null;
  rarity?: string | null;
  confidence?: number;
  notes?: string;
  /** The reader saw something clearly counterfeit (e.g. the name does not match the artwork). */
  suspectFake?: boolean;
  fakeReasons?: string[];
  /** language printed on the card, in English (null/English means an English card) */
  language?: string | null;
  printedName?: string | null;
  holo?: boolean | null;
  reverseHolo?: boolean | null;
  firstEdition?: boolean | null;
  shadowless?: boolean | null;
};
export type FastRead = { cardName: string | null; cardNumber: string | null; rarity: string | null; printedTotal?: string | null; setName?: string | null; special?: string | null };
/** The quick read: a 600 px-wide photo, and the AI answers with only the name, number and rarity. */
export async function identifyCardFast(photo: PhotoData): Promise<FastRead> {
  const small = await shrinkToWidth(photo, 600, 0.75);
  const r = (await post<{ result: FastRead }>('/api/vision', { task: 'cardFast', images: [img(small)] })).result;
  const f = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
  const sp = typeof r?.special === 'string' ? r.special.trim().toLowerCase() : '';
  return { cardName: f(r?.cardName, 60), cardNumber: f(r?.cardNumber, 12), rarity: f(r?.rarity, 40), printedTotal: f(r?.printedTotal, 8), setName: f(r?.setName, 60), special: ['gold_star', 'promo', 'celebrations'].includes(sp) ? sp : null };
}

/** pass 1 reads the whole card; pass 2 re-reads only the small print (number, set, name) as a second opinion. */
export async function identifyCard(photo: PhotoData, pass: 1 | 2 = 1): Promise<CardGuess> {
  const small = await shrinkPhoto(photo, pass === 2 ? 1400 : 1000);
  const g = (await post<{ result: CardGuess }>('/api/vision', { task: pass === 2 ? 'card2' : 'card', images: [img(small)] })).result;
  const sp = typeof g?.special === 'string' ? g.special.trim().toLowerCase() : '';
  return { ...g, special: ['gold_star', 'promo', 'celebrations'].includes(sp) ? sp : null, suspectFake: g?.suspectFake === true && Array.isArray(g?.fakeReasons) && g.fakeReasons.some((x: unknown) => typeof x === 'string' && x.trim().length > 0), fakeReasons: Array.isArray(g?.fakeReasons) ? g.fakeReasons.filter((x) => typeof x === 'string').slice(0, 5) : [], language: typeof g?.language === 'string' ? g.language.trim().slice(0, 30) : null, printedName: typeof g?.printedName === 'string' ? g.printedName.trim().slice(0, 60) : null, holo: g?.holo === true ? true : g?.holo === false ? false : null, reverseHolo: g?.reverseHolo === true ? true : null, firstEdition: g?.firstEdition === true ? true : g?.firstEdition === false ? false : null, shadowless: g?.shadowless === true ? true : null };
}

export type AuthVerdict = 'no_flags' | 'some_flags' | 'likely_fake' | 'cannot_tell';
export type AuthRead = { verdict: AuthVerdict; confidence?: number; flags?: string[]; looksGood?: string[]; cannotJudge?: string[]; summary?: string };
/** AI screening of a card photo for counterfeit red flags. Not proof either way. */
export async function checkAuthenticity(photo: PhotoData, hint?: string): Promise<AuthRead> {
  const small = await shrinkPhoto(photo, 1400, 0.85);
  const r = (await post<{ result: AuthRead }>('/api/vision', { task: 'authenticity', images: [img(small)], hint })).result;
  const ok: AuthVerdict[] = ['no_flags', 'some_flags', 'likely_fake', 'cannot_tell'];
  const raw: AuthVerdict = ok.includes(r?.verdict) ? r.verdict : 'cannot_tell';
  const nFlags = Array.isArray(r?.flags) ? r.flags.length : 0;
  // Calling a card fake is serious: it needs a confident read and a named problem, otherwise it is shown as "some red flags".
  const verdict: AuthVerdict = raw === 'likely_fake' && ((r?.confidence ?? 0) < 0.75 || nFlags === 0) ? 'some_flags' : raw;
  return { ...r, verdict, flags: Array.isArray(r?.flags) ? r.flags.slice(0, 8) : [], looksGood: Array.isArray(r?.looksGood) ? r.looksGood.slice(0, 8) : [], cannotJudge: Array.isArray(r?.cannotJudge) ? r.cannotJudge.slice(0, 6) : [] };
}

export type BinderSlot = {
  slot: number;
  name: string;
  setName?: string | null;
  number?: string | null;
  printedTotal?: string | null;
  confidence?: number;
};
export type BinderGuess = { cards: BinderSlot[]; emptySlots?: number; notes?: string };
export async function identifyBinder(photo: PhotoData): Promise<BinderGuess> {
  const r = (await post<{ result: BinderGuess }>('/api/vision', { task: 'binder', images: [img(photo)] })).result;
  return { ...r, cards: Array.isArray(r?.cards) ? r.cards.filter((c) => c && typeof c.name === 'string' && c.name.trim()).slice(0, 12) : [] };
}

/** Asks the server to email the signed-in person a "new sign-in" notice. Best effort: it never blocks signing in. */
export async function sendLoginAlert(token: string): Promise<void> {
  try {
    await fetch(`${BASE}/api/loginalert`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
  } catch {
    // ignore
  }
}

export type LocalShop = {
  name: string;
  address: string;
  phone: string | null;
  website: string | null;
  lat: number;
  lon: number;
  miles: number;
  cardLikely: boolean;
};
export type LocalShops = { zip: string; place: string; shops: LocalShop[]; source: string; radiusMiles: number };
export async function fetchLocalShops(zip: string): Promise<LocalShops> {
  return call<LocalShops>(`/api/shops?zip=${encodeURIComponent(zip)}`);
}

export type ForeignCard = { id: string; name: string | null; localId: string | null; image: string | null; setName: string | null; setId: string | null; setTotal: number | null; rarity: string | null; language: string };
/** Finds a non-English card in the TCGdex catalog: name, set and picture only (no prices). */
export async function lookupForeignCard(g: CardGuess): Promise<ForeignCard[]> {
  const name = g.printedName || g.name || '';
  const q = `lang=${encodeURIComponent(g.language ?? '')}&name=${encodeURIComponent(name)}&number=${encodeURIComponent(g.number ?? '')}&total=${encodeURIComponent(g.printedTotal ?? '')}`;
  return (await call<{ cards: ForeignCard[] }>(`/api/tcgdex?${q}`)).cards ?? [];
}

export type Trends = { available: boolean; day1?: number | null; day7?: number | null; day30?: number | null; changePct?: number | null; day1Thin?: boolean; scaled?: boolean; rawUsdMarket?: number | null; realHistory?: boolean; usdMarket?: number | null; currency?: 'USD' | 'EUR'; rate?: number | null; history?: { date: string; price: number }[]; source?: string; updated?: string | null };
/** 1 / 7 / 30 day trend from the overnight sync. Never throws: no data just means the panel stays hidden. */
export async function fetchTrends(name: string, number: string, setName: string, total?: string | number | null, price?: number | null): Promise<Trends> {
  try {
    return await call<Trends>(`/api/trends?name=${encodeURIComponent(name)}&number=${encodeURIComponent(number)}&set=${encodeURIComponent(setName)}&total=${encodeURIComponent(String(total ?? ''))}${price ? `&price=${price}` : ''}`);
  } catch {
    return { available: false };
  }
}

export type SealedGuess = {
  productName: string | null;
  setName?: string | null;
  productType?: string | null;
  language?: string | null;
  confidence?: number;
  notes?: string;
};
export async function identifySealed(photo: PhotoData): Promise<SealedGuess> {
  return (await post<{ result: SealedGuess }>('/api/vision', { task: 'sealed', images: [img(photo)] })).result;
}

/** What the photo reader saw (observations only). The grade itself is worked out by src/psaModel.ts. */
export type GradeRead = {
  centering?: { front?: any; back?: any; note?: string };
  corners?: Record<string, any>;
  edges?: Record<string, any>;
  surface?: Record<string, any>;
  confidence?: number;
  cannotJudge?: string[];
  summary?: string;
};
export async function gradePhotos(photos: PhotoData[]): Promise<GradeRead> {
  return (await post<{ result: GradeRead }>('/api/vision', { task: 'grade', images: photos.map(img) })).result;
}

/* ---------------- price service: graded prices, history, sealed ---------------- */

type RawPriceCard = {
  name: string;
  setName: string | null;
  number: string | null;
  tcgPlayerId: string | number | null;
  market: number | null;
  graded: Record<string, { price: number; sales: number | null }>;
  history: { raw: SeriesPoint[] | null; graded: Record<string, SeriesPoint[]> };
  updatedAt: string | null;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const firstNumber = (s: string | null | undefined) => (s ?? '').split('/')[0].replace(/^0+/, '').toLowerCase();

/** Picks the service's record that is the same card as ours (name + collector number + set). */
export function pickSameCard(card: Card, list: RawPriceCard[]): RawPriceCard | null {
  const wantNum = firstNumber(card.number);
  const scored = list
    .map((c) => {
      let score = 0;
      if (norm(c.name ?? '').includes(norm(card.name))) score += 2;
      if (wantNum && firstNumber(c.number) === wantNum) score += 3;
      if (c.setName && norm(c.setName) === norm(card.set.name)) score += 3;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored.length && scored[0].score >= 5 ? scored[0].c : null;
}

/** Graded prices and price history for one card. Returns null when the service has no match. */
export async function fetchGraded(card: Card): Promise<GradedInfo | null> {
  const params = new URLSearchParams({
    action: 'card',
    name: card.name,
    number: firstNumber(card.number),
    set: card.set.name,
  });
  const r = await call<{ cards: RawPriceCard[] }>(`/api/prices?${params.toString()}`);
  const match = pickSameCard(card, r.cards ?? []);
  if (!match) return null;
  return {
    fetchedAt: new Date().toISOString(),
    values: match.graded ?? {},
    rawHistory: match.history?.raw ?? null,
    gradedHistory: match.history?.graded ?? {},
    tcgPlayerId: match.tcgPlayerId,
  };
}

export type SealedItem = {
  id: string | number | null;
  name: string;
  setName: string | null;
  type: string | null;
  market: number | null;
  low: number | null;
  updatedAt: string | null;
  history: SeriesPoint[] | null;
  /** edition / printing words found in the name, e.g. "1st Edition" */
  variant?: string | null;
  /** where the price came from, shown next to it */
  source?: string | null;
  /** photo of the product, when the price service or TCGplayer has one */
  imageUrl?: string | null;
};

export type SealedResult = { items: SealedItem[]; fetchedAt: string; warnings: string[] };

const sealedCache = new Map<string, { at: number; r: SealedResult }>();
const SEALED_TTL = 6 * 60 * 60 * 1000;

/**
 * Sealed products and their prices. Results are reused for 6 hours (prices from the service only change about
 * daily); pass force = true (the Refresh button) to ask again now.
 */
export async function loadSealed(q: string, set?: string, force = false): Promise<SealedResult> {
  const key = `${q}|${set ?? ''}`;
  const hit = sealedCache.get(key);
  if (!force && hit && Date.now() - hit.at < SEALED_TTL) return hit.r;
  const params = new URLSearchParams({ action: 'sealed', q });
  if (set) params.set('set', set);
  const r = await call<{ items: SealedItem[]; errors?: { provider: string; message: string }[]; fetchedAt?: string }>(`/api/prices?${params.toString()}`);
  const out: SealedResult = {
    items: (r.items ?? []).filter((p) => p && typeof p.name === 'string'),
    fetchedAt: r.fetchedAt ?? new Date().toISOString(),
    warnings: (r.errors ?? []).map((e) => `${e.provider}: ${e.message}`),
  };
  sealedCache.set(key, { at: Date.now(), r: out });
  return out;
}

export async function searchSealed(q: string, set?: string): Promise<SealedItem[]> {
  return (await loadSealed(q, set)).items;
}

/* ---------------- accounts ---------------- */

export type AuthConfig = { enabled: boolean; url?: string; anonKey?: string };

/** Whether accounts are set up on the server (Supabase address + public key). */
export async function getAuthConfig(): Promise<AuthConfig> {
  return call<AuthConfig>('/api/config');
}

/** TCGplayer search page for a product, so you can check its price there. */
export const tcgplayerUrl = (name: string) =>
  `https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&view=grid&q=${encodeURIComponent(name)}`;

/* ---------------- eBay listings (official Browse API through the server) ---------------- */

export type EbayItem = {
  id: string;
  title: string;
  price: number | null;
  currency: string | null;
  image: string | null;
  condition: string | null;
  seller: string | null;
  sellerFeedback: string | null;
  shipping: number | null;
  buyingOptions: string[];
  url: string;
  /** auctions: when it ends (ISO) and how many bids */
  endsAt?: string | null;
  bids?: number | null;
};

export async function searchEbay(
  q: string,
  sort: string,
  type: 'all' | 'cards',
  offset = 0,
  opts: { buy?: 'auction' | 'bin'; limit?: number } = {},
): Promise<{ items: EbayItem[]; total: number }> {
  const params = new URLSearchParams({ q, sort, type, offset: String(offset) });
  if (opts.buy) params.set('buy', opts.buy);
  if (opts.limit) params.set('limit', String(opts.limit));
  return call<{ items: EbayItem[]; total: number }>(`/api/ebay?${params.toString()}`);
}

/**
 * Adds your eBay Partner Network tracking to an eBay link. Set EXPO_PUBLIC_EPN_CAMPAIGN_ID in Vercel to your
 * campaign ID; without it the link is returned unchanged (a plain, untracked link).
 */
export function epnLink(url: string, customId?: string): string {
  const campid = (process.env.EXPO_PUBLIC_EPN_CAMPAIGN_ID ?? '').trim();
  if (!campid || !/^https:\/\/www\.ebay\.com\//.test(url) || /[?&]campid=/.test(url)) return url; // already tracked by eBay
  try {
    const u = new URL(url);
    u.searchParams.set('mkcid', '1');
    u.searchParams.set('mkrid', '711-53200-19255-0');
    u.searchParams.set('campid', campid);
    u.searchParams.set('toolid', '10001');
    u.searchParams.set('mkevt', '1');
    if (customId) u.searchParams.set('customid', customId.slice(0, 64));
    return u.toString();
  } catch {
    return url;
  }
}

/** Link to eBay's own search page (tracked with your Partner Network ID when it is set). */
export const ebaySearchUrl = (q: string): string =>
  epnLink(`https://www.ebay.com/sch/i.php?_nkw=${encodeURIComponent(`pokemon ${q}`.trim())}`, 'pokeasset-search');

/** Shown wherever eBay links appear. */
export const EBAY_DISCLOSURE = 'eBay links may be affiliate links: PokéAsset can earn a commission if you buy, at no extra cost to you.';

/** Permanently deletes the signed-in person's account and data (needs their access token). */
export async function deleteAccountOnServer(token: string): Promise<void> {
  await call<{ ok: boolean }>('/api/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ confirm: 'DELETE' }),
  });
}

/** Anonymous usage event (screen views etc.). Never throws; ignored if the server is not set up. */
export function sendEvent(anon: string, name: string, screen?: string) {
  try {
    fetch(`${BASE}/api/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anon, name, screen }),
    }).catch(() => {});
  } catch {
    // analytics must never break the app
  }
}

/** "This is wrong" button: saves what the scanner said and the right answer. Text only: no photo is stored. */
export async function sendScanCorrection(said: string, actual: string, how: string): Promise<void> {
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 200);
  await sendFeedback('bug', `SCAN CORRECTION | scanner said: ${clean(said)} | actually: ${clean(actual)} | ${clean(how)}`, '', 'scan');
}

export async function sendFeedback(kind: string, message: string, contact: string, page?: string): Promise<void> {
  await call<{ ok: boolean }>('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, message, contact, page }),
  });
}
