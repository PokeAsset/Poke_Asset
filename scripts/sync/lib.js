// Pure helpers for the overnight price sync (no network, so they are easy to test).
'use strict';

const TZ = 'America/Detroit';
const WINDOW_START_HOUR = 0; // 12:00 AM
const WINDOW_END_HOUR = 5; // stop at 5:00 AM sharp

/** Date parts in the given time zone (the server clock is UTC, so we convert). */
function zonedParts(date = new Date(), tz = TZ) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23', minute: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute };
}

/** True from 12:00 AM up to (not including) 5:00 AM local time. */
function inWindow(date = new Date(), tz = TZ) {
  const h = zonedParts(date, tz).hour;
  return h >= WINDOW_START_HOUR && h < WINDOW_END_HOUR;
}

/** Even day of the month = modern era (2010 to 2026); odd day = vintage (1999 to 2010). */
function eraFor(date = new Date(), tz = TZ) {
  const d = zonedParts(date, tz).day;
  return d % 2 === 0 ? { name: 'modern', from: 2010, to: 2026 } : { name: 'vintage', from: 1999, to: 2010 };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** About one request a second: 750 to 1000 ms, a little random so it never runs in lockstep. */
const politeDelay = () => 750 + Math.floor(Math.random() * 251);

/** Backoff for retry n (1, 2, 3...): 2s, 4s, 8s, 16s, 32s, capped at 60s. A server's Retry-After wins if it is longer. */
function backoffMs(attempt, retryAfterHeader) {
  const base = Math.min(60000, 2000 * 2 ** (attempt - 1));
  const ra = Number(retryAfterHeader);
  return isFinite(ra) && ra > 0 ? Math.max(base, Math.min(120000, ra * 1000)) : base;
}

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

/** Pulls the TCGplayer (USD, per finish) and Cardmarket (EUR trend averages) numbers out of a TCGdex card. Missing data becomes null. */
function extractPricing(card) {
  const pricing = (card && card.pricing) || {};
  const tp = pricing.tcgplayer && typeof pricing.tcgplayer === 'object' ? pricing.tcgplayer : {};
  const tcgplayer = {};
  let best = null;
  for (const [finish, v] of Object.entries(tp)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue; // skips fields like "updated" and "unit"
    const row = { marketPrice: num(v.marketPrice), lowPrice: num(v.lowPrice), midPrice: num(v.midPrice), highPrice: num(v.highPrice), directLowPrice: num(v.directLowPrice) };
    if (Object.values(row).every((x) => x == null)) continue;
    tcgplayer[finish] = row;
    if (row.marketPrice != null && (best == null || row.marketPrice > best)) best = row.marketPrice;
  }
  const cm = pricing.cardmarket && typeof pricing.cardmarket === 'object' ? pricing.cardmarket : {};
  const cardmarket = {};
  for (const [k, v] of Object.entries(cm)) if (num(v) != null) cardmarket[k] = v;
  return {
    tcgplayer: Object.keys(tcgplayer).length ? tcgplayer : null,
    cardmarket: Object.keys(cardmarket).length ? cardmarket : null,
    tcgplayer_market: best,
    cm_avg1: num(cm.avg1),
    cm_avg7: num(cm.avg7),
    cm_avg30: num(cm.avg30),
    cm_avg1_holo: num(cm['avg1-holo']),
    cm_avg7_holo: num(cm['avg7-holo']),
    cm_avg30_holo: num(cm['avg30-holo']),
    cm_trend: num(cm.trend),
    source_updated: (pricing.tcgplayer && pricing.tcgplayer.updated) || (pricing.cardmarket && pricing.cardmarket.updated) || null,
  };
}

const yearOf = (d) => {
  const m = /^(\d{4})/.exec(String(d || ''));
  return m ? Number(m[1]) : null;
};

module.exports = { TZ, zonedParts, inWindow, eraFor, sleep, politeDelay, backoffMs, extractPricing, yearOf, WINDOW_END_HOUR };
