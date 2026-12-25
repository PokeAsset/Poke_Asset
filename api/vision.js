const { limited, send, readBody, gemini } = require('./_util');
const quota = require('./_quota');

const PROMPTS = {
  card:
    'You identify Pokémon trading cards from a photo. Read the printed text on the card. ' +
    'Return JSON: {"name": string, "setName": string|null, "number": string|null (collector number before the slash), ' +
    '"printedTotal": string|null, "rarity": string|null, "confidence": number 0-1, "notes": string, ' +
    '"language": string (the language printed on the card, in English, like English, Japanese, Korean, Chinese, French, German, Spanish, Italian or Portuguese)}. ' +
    'For a card that is not in English, put the ENGLISH card name in "name" when you know it (for example Charizard for リザードン) so it can be matched, and write the printed name in "notes". ' +
    'The photo may be taken upright, sideways or upside down, or with the phone held either way: turn the card in your mind and read it. ' +
    'Also add "suspectFake": boolean and "fakeReasons": [string]. Set suspectFake true when the card is clearly a counterfeit or fan-made card: ' +
    'the printed name does not match the artwork (a Charizard picture named Caterpie), the HP/type/attacks are impossible for that Pokémon, HP is above 380, or the text is misspelled or invented. ' +
    'For a fake, STILL return the name exactly as printed and the other fields, and put the plain-words reasons in fakeReasons. ' +
    'If it is not a Pokémon card or unreadable, return {"name": null, "confidence": 0, "notes": "why", "suspectFake": false}. Never invent a card.',
  card2:
    'Second look at a Pokémon trading card photo. Ignore the artwork and read ONLY the small print along the bottom and top of the card: ' +
    'the collector number (like 025/165), the set total, any set code or symbol, the copyright year, the HP and stage, and the card name. ' +
    'The photo may be upright, sideways or upside down: turn the card in your mind. ' +
    'Return JSON: {"name": string|null, "setName": string|null, "number": string|null (collector number before the slash), ' +
    '"printedTotal": string|null, "rarity": string|null, "confidence": number 0-1, "notes": string, "suspectFake": boolean, "fakeReasons": [string], ' +
    '"language": string (the language printed on the card, in English, like English or Japanese)}. ' +
    'Never guess a number you cannot read: use null. If it is not a Pokémon card, return {"name": null, "confidence": 0, "notes": "why", "suspectFake": false}.',
  authenticity:
    'You screen photos of Pokémon cards for signs of a counterfeit. You are NOT an authenticator: one phone photo cannot prove a card is real or fake, ' +
    'so be conservative and never say a card is definitely real. But a clear content error (see the content checks) IS decisive: then use "likely_fake" and name it first in flags. ' +
    'CONTENT CHECKS (these alone can prove a card is fake, so do them first): (1) the name printed on the card must match the Pokémon in the artwork (e.g. the name Caterpie on a picture of Charizard is a fake); (2) the HP, type symbol and attacks must make sense for that Pokémon (a Pokémon whose type symbol, evolution stage or HP is impossible for it, or HP above 380, is fake); (3) invented card names, made-up mechanics or rules, or a stage or BASIC label that does not fit; (4) misspellings or wrong words in the name, attacks or rules text (e.g. Pocket Monster in place of Pokémon); (5) a collector number or set total that cannot exist. ' +
    'Look at: font weight, spacing and spelling of the printed text; ' +
    'holo pattern and foil (is the sheen the right pattern for that card type, or a flat rainbow glaze); color saturation and print sharpness (blurry, pixelated or washed-out printing); ' +
    'borders and centering; the set symbol, collector number format and copyright line matching the set; energy symbols and attack icons; ' +
    'and any typos or odd wording. If the BACK is visible, check the blue color and border. Glare, sleeves, angle and low resolution limit what you can judge, so list those in cannotJudge. ' +
    'Return JSON: {"verdict": "no_flags" | "some_flags" | "likely_fake" | "cannot_tell", "confidence": number 0-1, ' +
    '"flags": [string] (specific things that look wrong, in plain words), "looksGood": [string] (things that look normal), ' +
    '"cannotJudge": [string], "summary": string (two plain sentences)}. ' +
    'Use "likely_fake" only when you can point to clear problems. Use "cannot_tell" when the photo is too poor. Use "no_flags" only when you saw nothing wrong in a clear photo.',
  binder:
    'The photo shows one binder page (usually 3 by 3 pockets, sometimes fewer) of Pokémon cards, possibly in sleeves and at an angle. ' +
    'The photo may be turned sideways. List each card you can identify, in reading order (left to right, top to bottom). ' +
    'Return JSON: {"cards": [{"slot": number (1 = top left), "name": string, "setName": string|null, "number": string|null (collector number before the slash), ' +
    '"printedTotal": string|null, "confidence": number 0-1}], "emptySlots": number, "notes": string}. ' +
    'Skip a pocket you cannot read instead of guessing, and never invent a card. Use a low confidence when only part of the text is visible. Return at most 12 cards.',
  sealed:
    'You identify sealed Pokémon TCG products from a photo of the packaging (booster box, Elite Trainer Box, bundle, tin, blister, collection box). ' +
    'Return JSON: {"productName": string, "setName": string|null, "productType": string|null, "language": string|null, ' +
    '"confidence": number 0-1, "notes": string}. If unreadable or not a Pokémon product, return {"productName": null, "confidence": 0, "notes": "why"}. Never invent a product.',
  grade:
    'You are a careful trading-card condition inspector. The photos are the front, then the back, then optional close-ups. ' +
    'Do NOT guess a grade. Only report what you can SEE, in the fixed categories below. Be conservative: if you cannot see something clearly, ' +
    'WHITENING IS THE MOST COMMONLY MISSED FLAW: look hard along every edge and at every corner, front and back, especially on dark or colored borders where even a thin white line or a few white dots shows. ' +
    'Never call an edge clean or a corner sharp unless you can clearly see there is NO white at all; if the photo is too small, blurry or glary to be sure, use unclear. ' +
    'do not call it perfect; put it in "unclear" or in cannotJudge. ' +
    'Corners: classify each of the 4 corners (use the worse of front and back) as sharp (perfect), touch (a very slight touch of white or wear), ' +
    'fray (visible fraying or whitening), round (visibly rounded), heavy (heavily worn or bent), or unclear (cannot see). The five counts must add up to 4. ' +
    'Edges: classify each of the 4 edges as clean, speck (one tiny white speck), whitening (visible whitening along part of it), chip (chipped paint or cardboard), rough (rough or damaged), or unclear. The counts must add up to 4. ' +
    'Centering: estimate the width of the printed border on each side of the FRONT (left, right, top, bottom) in any one consistent unit (for example pixels in the photo), and the same for the BACK. ' +
    'If a face is not visible or the card is photographed at a steep angle, use null for it. ' +
    'Surface: scratches none|hairline|light|several|heavy; printLines none|faint|clear; dents none|minor|clear; creases none|light|heavy; ' +
    'stains none|minor|clear; gloss full|slight_loss|noticeable_loss|mostly_gone; backWhitening none|minor|clear. ' +
    'Return JSON only: {"centering": {"front": {"left": number, "right": number, "top": number, "bottom": number}|null, ' +
    '"back": {"left": number, "right": number, "top": number, "bottom": number}|null, "note": string}, ' +
    '"corners": {"sharp": number, "touch": number, "fray": number, "round": number, "heavy": number, "unclear": number, "note": string}, ' +
    '"edges": {"clean": number, "speck": number, "whitening": number, "chip": number, "rough": number, "unclear": number, "note": string}, ' +
    '"surface": {"scratches": string, "printLines": string, "dents": string, "creases": string, "stains": string, "gloss": string, "backWhitening": string, "note": string}, ' +
    '"confidence": number 0-1 (how clearly the photos show the card), "cannotJudge": [string naming any of centering, corners, edges, surface you could not judge], "summary": string (two sentences, plain words)}.',
};

// Remembers answers for the exact same photo for a few hours (per server instance, so it is a bonus, not a promise).
const crypto = require('crypto');
const memo = new Map();
const MEMO_MS = 6 * 3600 * 1000;
const memoKey = (task, hint, images) => crypto.createHash('sha256').update(task + '|' + hint + '|' + images.map((i) => i.data).join('|')).digest('hex');
const memoGet = (k) => {
  const e = memo.get(k);
  if (!e) return null;
  if (Date.now() - e.t > MEMO_MS) {
    memo.delete(k);
    return null;
  }
  return e.v;
};
const memoSet = (k, v) => {
  if (memo.size > 300) memo.delete(memo.keys().next().value);
  memo.set(k, { t: Date.now(), v });
};
const CACHEABLE = new Set(['card', 'card2', 'authenticity']);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited(req, 12)) return send(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  const body = await readBody(req);
  const task = body.task;
  const images = Array.isArray(body.images) ? body.images.slice(0, 5) : [];
  const hint = typeof body.hint === 'string' ? body.hint.replace(/[\r\n]+/g, ' ').slice(0, 200) : '';
  if (!PROMPTS[task]) return send(res, 400, { error: 'Unknown task.' });
  if (images.length === 0) return send(res, 400, { error: 'Add at least one photo.' });
  for (const im of images) {
    if (!im || typeof im.data !== 'string' || im.data.length > 3_500_000) {
      return send(res, 400, { error: 'A photo is missing or too large. Try a smaller photo.' });
    }
  }
  // Same photo asked again: answer from memory and do not use up one of the day's scans.
  const mk = CACHEABLE.has(task) ? memoKey(task, hint, images) : null;
  const hit = mk ? memoGet(mk) : null;
  if (hit) return send(res, 200, { ok: true, result: hit, cached: true });
  const q = await quota.bump(req, 'vision', 20);
  if (!q.ok) return send(res, 429, { error: `You have used today's ${q.limit} photo scans. They reset tomorrow.` });
  try {
    const parts = [{ text: PROMPTS[task] + (hint && task === 'authenticity' ? ` The seller says this card is: ${hint}. Check that what you see matches it.` : '') }];
    images.forEach((im) => parts.push({ inline_data: { mime_type: im.mime || 'image/jpeg', data: im.data } }));
    const text = await gemini({ parts, json: true });
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return send(res, 502, { error: 'The vision service returned something unreadable. Try again.' });
    }
    if (mk) memoSet(mk, parsed);
    return send(res, 200, { ok: true, result: parsed });
  } catch (e) {
    if (e.code === 'not_configured') return send(res, 503, { error: e.message, notConfigured: true });
    return send(res, 502, { error: e.message || 'Vision request failed.' });
  }
};
