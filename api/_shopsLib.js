// Helpers for /api/shops: build the OpenStreetMap (Overpass) query and turn the answer into a short shop list.

const CARD_NAME = /pok[eé]mon|tcg|trading card|cards?\b|collect|hobby|comic|vault|game|gaming/i;
const SKIP_NAME = /walmart|target|walgreens|cvs|dollar|best buy|costco|kroger|meijer/i;

function haversineMi(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function buildQuery(lat, lon, meters) {
  const around = `(around:${Math.round(meters)},${lat},${lon})`;
  return (
    '[out:json][timeout:20];(' +
    `nw["shop"~"^(games|collector|hobby|toys|comic|video_games)$"]${around};` +
    `nw["shop"]["name"~"pok[eé]mon|tcg|trading card|cards|collectible",i]${around};` +
    ');out center 120;'
  );
}

const clean = (s) => (typeof s === 'string' ? s.trim() : '');

function addressOf(t) {
  const street = [clean(t['addr:housenumber']), clean(t['addr:street'])].filter(Boolean).join(' ');
  return [street, clean(t['addr:city'])].filter(Boolean).join(', ');
}

function safeUrl(u) {
  const v = clean(u);
  if (!v || /\s/.test(v)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)) return null; // javascript:, mailto:, ...
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.')) return null;
    url.protocol = 'https:';
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

function parseOverpass(json, lat, lon, limit = 15) {
  const els = Array.isArray(json && json.elements) ? json.elements : [];
  const seen = new Set();
  const out = [];
  for (const e of els) {
    const t = e.tags || {};
    const name = clean(t.name);
    if (!name || SKIP_NAME.test(name)) continue;
    const la = typeof e.lat === 'number' ? e.lat : e.center && e.center.lat;
    const lo = typeof e.lon === 'number' ? e.lon : e.center && e.center.lon;
    if (typeof la !== 'number' || typeof lo !== 'number') continue;
    const key = `${name.toLowerCase()}|${la.toFixed(3)}|${lo.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      address: addressOf(t),
      phone: clean(t.phone) || clean(t['contact:phone']) || null,
      website: safeUrl(t.website || t['contact:website']),
      lat: la,
      lon: lo,
      miles: Math.round(haversineMi(lat, lon, la, lo) * 10) / 10,
      cardLikely: CARD_NAME.test(name) || t.shop === 'collector' || t.shop === 'hobby',
    });
  }
  out.sort((a, b) => Number(b.cardLikely) - Number(a.cardLikely) || a.miles - b.miles);
  return out.slice(0, limit);
}

/** Turns a Google Places (New) searchText answer into the same short shop list. */
function parseGoogle(json, lat, lon, limit = 15) {
  const places = Array.isArray(json && json.places) ? json.places : [];
  const seen = new Set();
  const out = [];
  for (const p of places) {
    const name = clean(p && p.displayName && p.displayName.text);
    const la = p && p.location && p.location.latitude;
    const lo = p && p.location && p.location.longitude;
    if (!name || SKIP_NAME.test(name) || typeof la !== 'number' || typeof lo !== 'number') continue;
    if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
    const key = `${name.toLowerCase()}|${la.toFixed(3)}|${lo.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      address: clean(p.formattedAddress).replace(/, USA$/, ''),
      phone: clean(p.nationalPhoneNumber) || null,
      website: safeUrl(p.websiteUri),
      lat: la,
      lon: lo,
      miles: Math.round(haversineMi(lat, lon, la, lo) * 10) / 10,
      cardLikely: CARD_NAME.test(name),
    });
  }
  out.sort((a, b) => Number(b.cardLikely) - Number(a.cardLikely) || a.miles - b.miles);
  return out.slice(0, limit);
}

module.exports = { haversineMi, buildQuery, parseOverpass, parseGoogle };
