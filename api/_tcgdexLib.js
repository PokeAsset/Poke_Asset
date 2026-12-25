// Pure helpers for the TCGdex lookup (no network here, so they can be tested).
const LANGS = { japanese: 'ja', korean: 'ko', french: 'fr', german: 'de', spanish: 'es', italian: 'it', portuguese: 'pt', chinese: 'zh-tw', dutch: 'nl' };
const ALLOWED = new Set(['en', ...Object.values(LANGS)]);

function langCode(language) {
  const k = String(language || '').trim().toLowerCase();
  if (ALLOWED.has(k)) return k;
  return LANGS[k] || null;
}

const stripZeros = (s) => String(s || '').trim().toLowerCase().replace(/^0+(?=\d)/, '');

/** TCGdex gives an image base address; the file is base + /<quality>.<extension>. */
const imageUrl = (base, quality = 'low', ext = 'webp') => (typeof base === 'string' && /^https:\/\//.test(base) ? `${base}/${quality}.${ext}` : null);

/** From a brief list, keep cards whose collector number matches (or the first few if no number was read). */
function filterBrief(list, number, max = 6) {
  const arr = Array.isArray(list) ? list.filter((c) => c && typeof c.id === 'string') : [];
  const n = stripZeros(number);
  const hit = n ? arr.filter((c) => stripZeros(c.localId) === n) : arr;
  return hit.slice(0, max);
}

/** Score a detailed card against what was read: same number and same printed set total rank first. */
function score(detail, number, total) {
  let s = 0;
  if (number && stripZeros(detail.localId) === stripZeros(number)) s += 2;
  const cc = detail.set && detail.set.cardCount;
  const t = String(total || '').replace(/\D/g, '');
  if (t && cc && (String(cc.official) === t || String(cc.total) === t)) s += 2;
  return s;
}

function normalizeCard(d, lang) {
  return {
    id: d.id,
    name: d.name || null,
    localId: d.localId != null ? String(d.localId) : null,
    image: imageUrl(d.image),
    setName: (d.set && d.set.name) || null,
    setId: (d.set && d.set.id) || null,
    setTotal: (d.set && d.set.cardCount && (d.set.cardCount.official || d.set.cardCount.total)) || null,
    rarity: d.rarity || null,
    variants: d.variants && typeof d.variants === 'object' ? d.variants : null,
    language: lang,
  };
}

function rank(details, number, total, lang) {
  return details
    .filter((d) => d && d.id)
    .map((d) => ({ d, s: score(d, number, total) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => normalizeCard(x.d, lang));
}

module.exports = { langCode, imageUrl, filterBrief, rank, normalizeCard, stripZeros };
