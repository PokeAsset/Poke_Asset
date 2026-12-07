// Serves the saved daily copies of cards (see refresh-cards.js). Only copies younger than 30 hours are returned;
// the app fetches any others live.
const { limited, send } = require('./_util');
const cache = require('./_cache');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  if (limited(req, 60)) return send(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  const ids = String((req.query || {}).ids || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100);
  if (!ids.length) return send(res, 400, { error: 'No ids.' });
  if (!cache.configured()) return send(res, 200, { data: [] });
  try {
    const rows = await cache.readCards(ids);
    const fresh = rows.filter((r) => Date.now() - Date.parse(r.fetched_at) < 30 * 3600 * 1000);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    return send(res, 200, { data: fresh.map((r) => r.data), at: fresh.length ? fresh[0].fetched_at : null });
  } catch {
    return send(res, 200, { data: [] }); // the app falls back to a live read
  }
};




