// /api/trends?name=Charizard&number=4&set=Base : price trends (1 day, 7 day, 30 day) from the overnight sync table.
// Needs SUPABASE_URL and SUPABASE_SERVICE_KEY in Vercel. Without them it answers { available:false } and the app hides the panel.
const { send } = require('./_util');
const { extractPricing } = require('../scripts/sync/lib');
const { filterBrief, rank } = require('./_tcgdexLib');

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const stripZeros = (s) => String(s || '').replace(/^0+(?=\d)/, '');

/** Pick the best row for a set name: exact normalized match, then one name containing the other. */
function pickBySet(rows, setName) {
  const want = norm(setName);
  if (!rows.length) return null;
  if (!want) return rows.length === 1 ? rows[0] : null;
  return rows.find((r) => norm(r.set_name) === want) || rows.find((r) => norm(r.set_name).includes(want) || want.includes(norm(r.set_name))) || null;
}

function pct(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number' || !b) return null;
  return Math.round(((a - b) / b) * 1000) / 10;
}

/** True when the 1-day average sits more than 30% away from the 7-day average. */
const thin = (d1, d7) => typeof d1 === 'number' && typeof d7 === 'number' && d7 > 0 && Math.abs(d1 - d7) / d7 > 0.3;
const r2 = (n) => (typeof n === 'number' ? Math.round(n * 100) / 100 : null);

/**
 * Turns a stored price row into the answer. Cardmarket averages are in euros; when a rate is given they are
 * converted to US dollars (TCGplayer's own market price is already dollars).
 */
function shape(p, rate = null) {
  const k = rate && rate > 0 ? rate : 1;
  const c = (v) => (typeof v === 'number' ? r2(v * k) : null);
  const holo = p.cm_avg1_holo != null || p.cm_avg30_holo != null;
  const d1 = c(holo && p.cm_avg1 == null ? p.cm_avg1_holo : p.cm_avg1);
  const d7 = c(holo && p.cm_avg7 == null ? p.cm_avg7_holo : p.cm_avg7);
  const d30 = c(holo && p.cm_avg30 == null ? p.cm_avg30_holo : p.cm_avg30);
  return {
    available: d1 != null || d7 != null || d30 != null || p.tcgplayer_market != null,
    day1: d1,
    day7: d7,
    day30: d30,
    trend: c(p.cm_trend),
    usdMarket: p.tcgplayer_market ?? null,
    // 7-day against 30-day: the 1-day average rests on very few sales for rare cards and swings wildly
    changePct: pct(d7 ?? d1, d30),
    // the 1-day average is flagged when it is far from the 7-day one: that means very few sales, not a real move
    day1Thin: thin(d1, d7),
    currency: rate ? 'USD' : 'EUR',
    rate: rate || null,
    source: rate ? 'Cardmarket averages, converted from euros to US dollars' : 'Cardmarket (Europe, euros)',
    updated: p.synced_at || null,
    history: [],
  };
}

/**
 * Puts every number on one footing. Cardmarket averages are European prices and sit away from the US TCGplayer price,
 * so they are rescaled: today's level is the TCGplayer market price (the one the app shows) and the 1, 7 and 30 day
 * levels keep Cardmarket's movement relative to its own current price. Without a US price they stay as converted.
 */
function align(out, anchor) {
  if (!out || out.currency !== 'USD' || !(anchor > 0)) return out;
  const ref = out.trend ?? (out.day1Thin ? null : out.day1) ?? out.day7;
  if (!(ref > 0)) return { ...out, usdMarket: anchor };
  const k = anchor / ref;
  const sc = (v) => (typeof v === 'number' ? r2(v * k) : null);
  const o = { ...out, day1: sc(out.day1), day7: sc(out.day7), day30: sc(out.day30), trend: sc(out.trend), usdMarket: r2(anchor), scaled: true, source: 'Cardmarket movement applied to the TCGplayer price' };
  o.changePct = pct(o.day7 ?? o.day1, o.day30);
  return o;
}

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Points for the line chart. Real nightly readings (TCGplayer dollars) when at least two different days are stored.
 * Otherwise the three averages, placed at the middle of their windows (30 days: 15 days ago, 7 days: 4 days ago, 1 day: today).
 */
function buildHistory(shaped, rows, now = Date.now()) {
  const byDay = new Map();
  for (const r of rows || []) {
    if (r && typeof r.tcgplayer_market === 'number' && r.captured_at) byDay.set(String(r.captured_at).slice(0, 10), r.tcgplayer_market);
  }
  if (byDay.size >= 2) return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, price]) => ({ date, price: r2(price) }));
  if (shaped.currency !== 'USD') return [];
  const DAY = 86400000;
  return [
    { date: iso(now - 15 * DAY), price: shaped.day30 },
    { date: iso(now - 4 * DAY), price: shaped.day7 },
    { date: iso(now), price: shaped.usdMarket ?? (shaped.day1Thin ? null : shaped.day1) },
  ].filter((x) => typeof x.price === 'number');
}

let rateCache = null; // { rate, t }
const RATE_SOURCES = [
  (j) => j && j.rates && j.rates.USD, // both sources below answer with { rates: { USD } }
];
async function usdPerEur(getJson = tcgdexJson, now = Date.now()) {
  if (rateCache && now - rateCache.t < 12 * 3600_000) return rateCache.rate;
  const urls = ['https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD', 'https://open.er-api.com/v6/latest/EUR'];
  for (const u of urls) {
    try {
      const j = await getJson(u, 5000);
      const v = Number(RATE_SOURCES[0](j));
      if (isFinite(v) && v > 0.5 && v < 3) {
        rateCache = { rate: v, t: now };
        return v;
      }
    } catch {
      // try the next source
    }
  }
  return rateCache ? rateCache.rate : null; // an older rate beats none
}

async function tcgdexJson(url, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`TCGdex HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/** Reads the trend straight from TCGdex when the overnight sync has not stored this card yet. */
async function liveFromTcgdex(name, number, setName, total, getJson = tcgdexJson, rate = null) {
  const base = 'https://api.tcgdex.net/v2/en';
  const brief = await getJson(`${base}/cards?name=${encodeURIComponent(name)}`);
  const picks = filterBrief(brief, number, 5);
  const details = [];
  for (const c of picks) {
    try {
      details.push(await getJson(`${base}/cards/${encodeURIComponent(c.id)}`));
    } catch {
      // skip one that fails
    }
  }
  const ordered = rank(details, number, total, 'en').map((n) => details.find((d) => d.id === n.id));
  const want = norm(setName);
  const bySet = want ? ordered.find((d) => d && d.set && (norm(d.set.name) === want || norm(d.set.name).includes(want) || want.includes(norm(d.set.name)))) : null;
  for (const d of [bySet, ...ordered]) {
    if (!d) continue;
    const out = shape({ ...extractPricing(d), synced_at: new Date().toISOString() }, rate);
    if (out.available) return { ...out, history: buildHistory(out, []), live: true };
  }
  return null;
}

module.exports = async (req, res) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  const q = req.query || {};
  const name = String(q.name || '').replace(/[%*,()\r\n]/g, ' ').trim().slice(0, 60);
  const number = stripZeros(String(q.number || '').split('/')[0].replace(/[^A-Za-z0-9-]/g, '').slice(0, 10));
  const setName = String(q.set || '').slice(0, 80);
  const total = String(q.total || '').replace(/\D/g, '').slice(0, 4);
  if (!name || !number) return send(res, 400, { error: 'Needs name and number.' });
  const cache = () => res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  const rate = await usdPerEur();
  const askPrice = Number(String(q.price || '').replace(/[^0-9.]/g, ''));
  const anchorOf = (o) => (askPrice > 0 && askPrice < 1e7 ? askPrice : o.usdMarket);
  const finish = (o, hist) => {
    const a = align(o, anchorOf(o));
    const real = new Set((hist || []).filter((r) => r && typeof r.tcgplayer_market === 'number').map((r) => String(r.captured_at).slice(0, 10))).size >= 2;
    return { ...a, rawUsdMarket: o.usdMarket ?? null, realHistory: real, history: buildHistory(a, hist) };
  };

  // 1) the stored copy from the overnight sync (fast)
  if (url && key) {
    const headers = String(key).startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
    const get = async (path) => {
      const r = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${path}`, { headers });
      if (!r.ok) throw new Error(`db ${r.status}`);
      return r.json();
    };
    try {
      const cards = await get(`sync_cards?select=id,set_name,local_id&name=ilike.${encodeURIComponent(name)}&local_id=in.(${encodeURIComponent(number)},${encodeURIComponent(number.padStart(3, '0'))})&limit=20`);
      const row = pickBySet(cards, setName);
      if (row) {
        const prices = await get(`card_prices?select=*&card_id=eq.${encodeURIComponent(row.id)}&limit=1`);
        if (prices.length) {
          const out = shape(prices[0], rate);
          if (out.available) {
            const hist = await get(`price_history?select=captured_at,tcgplayer_market&card_id=eq.${encodeURIComponent(row.id)}&order=captured_at.asc&limit=400`).catch(() => []);
            cache();
            return send(res, 200, finish(out, hist));
          }
        }
      }
    } catch {
      // fall through to the live lookup
    }
  }

  // 2) not stored yet: ask TCGdex directly
  try {
    const live = await liveFromTcgdex(name, number, setName, total, tcgdexJson, rate);
    if (live) {
      cache();
      return send(res, 200, finish(live, []));
    }
  } catch {
    // TCGdex is down or slow
  }
  return send(res, 200, { available: false, reason: 'noData' });
};
module.exports.pickBySet = pickBySet;
module.exports.liveFromTcgdex = liveFromTcgdex;
module.exports.buildHistory = buildHistory;
module.exports.usdPerEur = usdPerEur;
module.exports.shape = shape;
module.exports.align = align;
