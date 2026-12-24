// GET /api/shops?zip=48104 -> card and hobby shops near a US ZIP code, from OpenStreetMap.
// The ZIP is turned into a point with zippopotam.us, then OpenStreetMap's Overpass service lists nearby shops.
// OpenStreetMap is volunteer-made, so the list can be incomplete. The app says so.
const { limited, send } = require('./_util');
const { buildQuery, parseOverpass, parseGoogle } = require('./_shopsLib');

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

// Google Places is faster and much more complete than OpenStreetMap. It needs GOOGLE_PLACES_KEY (server-only, set in Vercel).
async function google(key, zip, lat, lon) {
  const r = await timedFetch(
    'https://places.googleapis.com/v1/places:searchText',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.businessStatus',
      },
      body: JSON.stringify({
        textQuery: `Pokemon trading card shop near ${zip}`,
        locationBias: { circle: { center: { latitude: lat, longitude: lon }, radius: 32000 } },
        maxResultCount: 20,
        regionCode: 'US',
      }),
    },
    8000,
  );
  if (!r.ok) throw new Error(`Google HTTP ${r.status}`);
  return r.json();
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
    const place = p['place name'] ? `${p['place name']}, ${p['state abbreviation'] || ''}`.trim() : zip;
    const key = process.env.GOOGLE_PLACES_KEY;
    if (key) {
      try {
        const shops = parseGoogle(await google(key, zip, lat, lon), lat, lon, 15);
        if (shops.length) {
          res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
          return send(res, 200, { ok: true, zip, place, shops, source: 'Google Maps', radiusMiles: 20 });
        }
      } catch (e) {
        // fall through to the free OpenStreetMap lookup
      }
    }
    const json = await overpass(buildQuery(lat, lon, 32000));
    const shops = parseOverpass(json, lat, lon, 15);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return send(res, 200, { ok: true, zip, place: p['place name'] ? `${p['place name']}, ${p['state abbreviation'] || ''}`.trim() : zip, shops, source: 'OpenStreetMap', radiusMiles: 20 });
  } catch (e) {
    return send(res, 502, { error: 'Could not look up shops right now. Try again in a minute.', detail: String((e && e.message) || e).slice(0, 200) });
  }
};
