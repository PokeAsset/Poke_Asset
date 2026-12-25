#!/usr/bin/env node
// PokéAsset overnight price sync.
//   Runs only between 12:00 AM and 5:00 AM (America/Detroit). Even days of the month sync the modern era (2010 to 2026),
//   odd days the vintage era (1999 to 2010). Oldest last_synced_at goes first, so a run cut off at 5:00 AM loses nothing.
//   One TCGdex request at a time, about one per second. Needs SUPABASE_URL and SUPABASE_SERVICE_KEY in the environment.
//   Test run (5 cards, ignores the time window):  node scripts/sync-prices.js --test
'use strict';
const lib = require('./sync/lib');
const { makeDb } = require('./sync/db');
const tcg = require('./sync/tcgdex');
const sealed = require('./sync/sealed');

const BATCH = 50;
const MAX_FAILS = 5; // a card that errors this many nights in a row is skipped until you reset it
const CONSECUTIVE_ERROR_LIMIT = 5; // this many errors in a row means TCGdex is down: stop for tonight

async function run({ db, getJson = tcg, now = () => new Date(), wait = lib.sleep, delay = lib.politeDelay, test = false, log = console.log, maxCards = Infinity } = {}) {
  const stats = { seededSets: 0, synced: 0, notFound: 0, errors: 0, stoppedBy: 'done', era: null };
  const timeUp = () => !test && !lib.inWindow(now());
  if (timeUp()) {
    stats.stoppedBy = 'outside-window';
    log('Outside the 12:00 AM to 5:00 AM window. Nothing to do.');
    return stats;
  }
  const era = lib.eraFor(now());
  stats.era = era.name;
  log(`Era tonight: ${era.name} (${era.from} to ${era.to}).${test ? ' TEST MODE.' : ''}`);
  const opts = { log, wait };

  // 1) Copy in any set we have not seen yet (also gives each set's release date and its card list).
  const setList = await getJson.listSets(opts);
  if (setList.notFound || !Array.isArray(setList.data)) throw new Error('Could not read the TCGdex sets list.');
  const seeded = new Set((await db.select('sync_sets', 'select=id&seeded_at=not.is.null&limit=5000')).map((r) => r.id));
  let seedBudget = test ? 2 : Infinity;
  for (const s of setList.data) {
    if (seeded.has(s.id)) continue;
    if (timeUp()) {
      stats.stoppedBy = 'window-closed';
      log('5:00 AM reached while copying sets. Progress is saved.');
      return stats;
    }
    if (seedBudget-- <= 0) break;
    await wait(delay());
    const d = await getJson.getSet(s.id, opts).catch((e) => {
      log(`  skipping set ${s.id}: ${e.message}`);
      return null;
    });
    if (!d || d.notFound || !d.data) continue;
    const year = lib.yearOf(d.data.releaseDate);
    await db.upsert('sync_sets', [{ id: s.id, name: d.data.name || s.name || null, release_date: d.data.releaseDate || null, release_year: year, card_count: (d.data.cardCount && d.data.cardCount.total) || null, seeded_at: new Date().toISOString() }], 'id');
    const cards = (d.data.cards || []).filter((c) => c && c.id).map((c) => ({ id: c.id, set_id: s.id, local_id: c.localId != null ? String(c.localId) : null, name: c.name || null, set_name: d.data.name || null, release_year: year }));
    for (let i = 0; i < cards.length; i += 200) await db.upsert('sync_cards', cards.slice(i, i + 200), 'id');
    stats.seededSets++;
  }

  // 2) Prices, oldest first, one card at a time.
  const runStart = new Date().toISOString(); // a card already done tonight is never picked again tonight
  let consecutive = 0;
  let total = 0;
  const cap = test ? 5 : maxCards;
  for (;;) {
    const q = `select=id,name&release_year=gte.${era.from}&release_year=lte.${era.to}&fail_count=lt.${MAX_FAILS}&or=(last_synced_at.is.null,last_synced_at.lt.${runStart})&order=last_synced_at.asc.nullsfirst&limit=${BATCH}`;
    const batch = await db.select('sync_cards', q);
    if (!batch.length) {
      stats.stoppedBy = 'era-complete';
      log('Every card in this era is up to date for now.');
      break;
    }
    for (const c of batch) {
      if (timeUp()) {
        stats.stoppedBy = 'window-closed';
        log('5:00 AM reached. Progress is saved; the next run continues from the oldest card.');
        return finish();
      }
      if (total >= cap) {
        stats.stoppedBy = 'limit';
        return finish();
      }
      await wait(delay());
      total++;
      try {
        const r = await getJson.getCard(c.id, opts);
        const at = new Date().toISOString();
        if (r.notFound) {
          await db.patch('sync_cards', `id=eq.${encodeURIComponent(c.id)}`, { last_synced_at: at, last_status: 'not_found' });
          stats.notFound++;
        } else {
          const p = lib.extractPricing(r.data);
          const { source_updated, ...cols } = p;
          await db.upsert('card_prices', [{ card_id: c.id, ...cols, source_updated, synced_at: at }], 'card_id');
          await db.insert('price_history', [{ card_id: c.id, captured_at: at, tcgplayer_market: p.tcgplayer_market, tcgplayer: p.tcgplayer, cm_avg1: p.cm_avg1, cm_avg7: p.cm_avg7, cm_avg30: p.cm_avg30, cm_trend: p.cm_trend, cm_avg1_holo: p.cm_avg1_holo, cm_avg7_holo: p.cm_avg7_holo, cm_avg30_holo: p.cm_avg30_holo }]);
          await db.patch('sync_cards', `id=eq.${encodeURIComponent(c.id)}`, { last_synced_at: at, last_status: 'ok', fail_count: 0 });
          stats.synced++;
        }
        consecutive = 0;
      } catch (e) {
        stats.errors++;
        consecutive++;
        log(`  ${c.id}: ${e.message}`);
        // move it to the back of the line and count the failure
        const cur = await db.select('sync_cards', `select=fail_count&id=eq.${encodeURIComponent(c.id)}`).catch(() => [{ fail_count: 0 }]);
        await db.patch('sync_cards', `id=eq.${encodeURIComponent(c.id)}`, { last_synced_at: new Date().toISOString(), last_status: 'error', fail_count: ((cur[0] && cur[0].fail_count) || 0) + 1 }).catch(() => {});
        if (consecutive >= CONSECUTIVE_ERROR_LIMIT) {
          stats.stoppedBy = 'service-down';
          log('Too many errors in a row. TCGdex looks down, so stopping for tonight.');
          return finish();
        }
      }
    }
  }
  return finish();

  async function finish() {
    try {
      const s = await sealed.syncSealed({ db, log });
      if (s && s.skipped) log(`Sealed products: skipped (${s.reason}).`);
    } catch (e) {
      log(`Sealed sync error: ${e.message}`);
    }
    log(`Done (${stats.stoppedBy}). Sets copied: ${stats.seededSets}. Cards synced: ${stats.synced}. Not found: ${stats.notFound}. Errors: ${stats.errors}.`);
    return stats;
  }
}

module.exports = { run };

if (require.main === module) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY.');
    process.exit(1);
  }
  const test = process.argv.includes('--test');
  run({ db: makeDb(url, key), test })
    .then((s) => process.exit(s.stoppedBy === 'service-down' ? 1 : 0))
    .catch((e) => {
      console.error('Sync failed:', e.message);
      process.exit(1);
    });
}
