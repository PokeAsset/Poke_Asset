// GET /api/shops?zip=48104 -> card and hobby shops near a US ZIP code, from OpenStreetMap.
// The ZIP is turned into a point with zippopotam.us, then OpenStreetMap's Overpass service lists nearby shops.
// OpenStreetMap is volunteer-made, so the list can be incomplete. The app says so.
const { limited, send } = require('./_util');
const { buildQuery, parseOverpass } = require('./_shopsLib');

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
async function timedFetch(url, opts = {}, ms = 13000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const UA = 'PokeAsset/1.0 (card shop finder; contact via the app feedback page)';

async function overpass(query) {
  let last;
  for (const url of OVERPASS) {
    try {
      const r = await timedFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
        body: 'data=' + encodeURIComponent(query),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j && typeof j.remark === 'string' && /runtime error|timed out|out of memory/i.test(j.remark) && !(j.elements || []).length) throw new Error('busy');
      return j;
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('Overpass failed');
}

module.exports = async (req, res) => {
  if (limited(req, 20)) return send(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  const zip = String((req.query && req.query.zip) || '').trim();
  if (!/^\d{5}$/.test(zip)) return send(res, 400, { error: 'Enter a 5-digit US ZIP code.' });
  try {
    const g = await timedFetch(`https://api.zippopotam.us/us/${zip}`, { headers: { 'User-Agent': UA } }, 8000);
    if (g.status === 404) return send(res, 404, { error: 'That ZIP code was not found.' });
    if (!g.ok) return send(res, 502, { error: 'Could not look up that ZIP code right now.' });
    const gj = await g.json();
    const p = gj.places && gj.places[0];
    const lat = p && parseFloat(p.latitude);
    const lon = p && parseFloat(p.longitude);
    if (!isFinite(lat) || !isFinite(lon)) return send(res, 404, { error: 'That ZIP code was not found.' });
    const json = await overpass(buildQuery(lat, lon, 32000));
    const shops = parseOverpass(json, lat, lon, 15);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return send(res, 200, { ok: true, zip, place: p['place name'] ? `${p['place name']}, ${p['state abbreviation'] || ''}`.trim() : zip, shops, source: 'OpenStreetMap', radiusMiles: 20 });
  } catch (e) {
    return send(res, 502, { error: 'Could not look up shops right now. Try again in a minute.', detail: String((e && e.message) || e).slice(0, 200) });
  }
};
