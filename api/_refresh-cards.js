// Daily card-price refresh (Vercel cron). Collects every card id that is in a saved collection, wishlist or alert,
// re-reads those cards from pokemontcg.io (TCGplayer market prices) and saves the fresh copies in Supabase (card_prices).
// The app reads these saved copies first, so prices are the same for everyone and the catalog is not hit per visitor.
const { send, fetchTimeout } = require('./_util');
const { authorized, query } = require('./_cron');
const cache = require('./_cache');

const SELECT = 'id,name,number,rarity,set,images,tcgplayer';
const MAX_MS = 45000;

async function portfolioIds() {
  const ids = new Set();
  let users = 0;
  for (let from = 0; from < 20000; from += 200) {
    const rows = await cache.sb(`portfolios?select=data&order=user_id&limit=200&offset=${from}`);
    if (!rows || !rows.length) break;
    for (const r of rows) {
      users++;
      const d = (r && r.data) || {};
      for (const k of ['owned', 'wishlist', 'alerts']) for (const e of Array.isArray(d[k]) ? d[k] : []) if (e && e.card && e.card.id) ids.add(String(e.card.id));
    }
    if (rows.length < 200) break;
  }
  return { ids: [...ids], users };
}

module.exports = async (req, res) => {
  if (!authorized(req, res)) return;
  if (!cache.configured()) return send(res, 503, { error: 'Set SUPABASE_URL and SUPABASE_SERVICE_KEY in Vercel first.' });
  const started = Date.now();
  const q = query(req);
  try {
    const { ids, users } = await portfolioIds();
    const extra = String(q.ids || '').split(',').map((s) => s.trim()).filter(Boolean); // optional: ?ids=sv3-125,base1-4 to add cards by hand
    const wanted = [...new Set([...ids, ...extra])];
    if (!wanted.length) return send(res, 200, { ok: true, message: 'No saved collections yet, so there is nothing to refresh.', users });

    // oldest first, so every card is covered even when a run has to stop early
    const have = await cache.sb('card_prices?select=id,fetched_at&limit=50000').catch(() => []);
    const age = new Map((have || []).map((r) => [r.id, Date.parse(r.fetched_at) || 0]));
    wanted.sort((a, b) => (age.get(a) || 0) - (age.get(b) || 0));

    const headers = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};
    let saved = 0;
    let stopped = '';
    for (let i = 0; i < wanted.length; i += 10) {
      if (Date.now() - started > MAX_MS) { stopped = 'time limit for one run; the rest are refreshed next time'; break; }
      const chunk = wanted.slice(i, i + 10).filter((id) => /^[A-Za-z0-9._-]+$/.test(id));
      if (!chunk.length) continue;
      const params = new URLSearchParams({ q: chunk.map((id) => `id:"${id}"`).join(' OR '), pageSize: '250', select: SELECT });
      let done = false;
      for (let attempt = 0; attempt < 3 && !done; attempt++) {
        if (Date.now() - started > MAX_MS) break;
        try {
          const r = await fetchTimeout(`https://api.pokemontcg.io/v2/cards?${params}`, { headers }, 15000);
          if (r.ok) {
            const j = await r.json();
            saved += await cache.saveCards(j.data || []);
            done = true;
            stopped = '';
          } else {
            stopped = `pokemontcg.io answered ${r.status}`;
            if (r.status === 429 || r.status === 401 || r.status === 403) break;
            await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1))); // 5xx: wait and try again
          }
        } catch (e) {
          stopped = e.code === 'timeout' ? 'pokemontcg.io was too slow' : e.message || 'catalog error';
          await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1)));
        }
      }
      if (!done && /\b(429|401|403)\b/.test(stopped)) break;
    }
    const result = { ok: true, users, cardsWanted: wanted.length, cardsSaved: saved, stopped, at: new Date().toISOString() };
    await cache.setMeta('cards_refresh', result).catch(() => {});
    return send(res, 200, result);
  } catch (e) {
    return send(res, 500, { error: `${e.message || 'Refresh failed.'} (Did you run supabase/daily.sql?)` });
  }
};
