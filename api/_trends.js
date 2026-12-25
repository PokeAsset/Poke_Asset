// /api/trends?name=Charizard&number=4&set=Base : price trends (1 day, 7 day, 30 day) from the overnight sync table.
// Needs SUPABASE_URL and SUPABASE_SERVICE_KEY in Vercel. Without them it answers { available:false } and the app hides the panel.
const { send } = require('./_util');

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

function shape(p) {
  const holo = p.cm_avg1_holo != null || p.cm_avg30_holo != null;
  const d1 = holo && p.cm_avg1 == null ? p.cm_avg1_holo : p.cm_avg1;
  const d7 = holo && p.cm_avg7 == null ? p.cm_avg7_holo : p.cm_avg7;
  const d30 = holo && p.cm_avg30 == null ? p.cm_avg30_holo : p.cm_avg30;
  return {
    available: d1 != null || d7 != null || d30 != null || p.tcgplayer_market != null,
    day1: d1 ?? null,
    day7: d7 ?? null,
    day30: d30 ?? null,
    holoDay1: p.cm_avg1_holo ?? null,
    holoDay7: p.cm_avg7_holo ?? null,
    holoDay30: p.cm_avg30_holo ?? null,
    trend: p.cm_trend ?? null,
    usdMarket: p.tcgplayer_market ?? null,
    changePct: pct(d1, d30),
    currency: 'EUR',
    source: 'Cardmarket (Europe, euros)',
    updated: p.synced_at || null,
  };
}

module.exports = async (req, res) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return send(res, 200, { available: false, reason: 'notConfigured' });
  const q = req.query || {};
  const name = String(q.name || '').replace(/[%*,()\r\n]/g, ' ').trim().slice(0, 60);
  const number = stripZeros(String(q.number || '').split('/')[0].replace(/[^A-Za-z0-9-]/g, '').slice(0, 10));
  const setName = String(q.set || '').slice(0, 80);
  if (!name || !number) return send(res, 400, { error: 'Needs name and number.' });
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const get = async (path) => {
    const r = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${path}`, { headers });
    if (!r.ok) throw new Error(`db ${r.status}`);
    return r.json();
  };
  try {
    const cards = await get(`sync_cards?select=id,set_name,local_id&name=ilike.${encodeURIComponent(name)}&local_id=in.(${encodeURIComponent(number)},${encodeURIComponent(number.padStart(3, '0'))})&limit=20`);
    const row = pickBySet(cards, setName);
    if (!row) return send(res, 200, { available: false, reason: 'noMatch' });
    const prices = await get(`card_prices?select=*&card_id=eq.${encodeURIComponent(row.id)}&limit=1`);
    if (!prices.length) return send(res, 200, { available: false, reason: 'noPrices' });
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return send(res, 200, shape(prices[0]));
  } catch (e) {
    return send(res, 200, { available: false, reason: 'error' });
  }
};
module.exports.pickBySet = pickBySet;
module.exports.shape = shape;
