// /api/tcgdex?lang=ja&name=リザードン&number=6&total=102 : finds a non-English card in the free TCGdex catalog (no key needed).
// It returns what the card is (name, set, picture). It does NOT return prices: those can be wrong for other languages.
const { send } = require('./_util');
const { langCode, filterBrief, rank } = require('./_tcgdexLib');

const BASE = 'https://api.tcgdex.net/v2';

async function getJson(url, ms = 8000) {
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

module.exports = async (req, res) => {
  const q = req.query || {};
  const lang = langCode(q.lang);
  const name = String(q.name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 60);
  const number = String(q.number || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 10);
  const total = String(q.total || '').replace(/\D/g, '').slice(0, 4);
  if (!lang || name.length < 1) return send(res, 400, { error: 'Needs a supported language and a card name.' });
  try {
    const brief = await getJson(`${BASE}/${lang}/cards?name=${encodeURIComponent(name)}`);
    const picks = filterBrief(brief, number, 6);
    const details = [];
    for (const c of picks) {
      try {
        details.push(await getJson(`${BASE}/${lang}/cards/${encodeURIComponent(c.id)}`));
      } catch {
        // skip one that fails; the rest may still answer
      }
    }
    const cards = rank(details, number, total, lang).slice(0, 3);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return send(res, 200, { ok: true, lang, cards });
  } catch (e) {
    return send(res, 502, { error: 'The card catalog is not answering right now. Try again in a minute.', detail: String((e && e.message) || e).slice(0, 200) });
  }
};
