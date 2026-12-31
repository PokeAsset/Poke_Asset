const { limited, send, readBody, gemini } = require('./_util');
const quota = require('./_quota');

// Strict answer shape for the quick read. The model can only return these three fields.
const FAST_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cardName: { type: 'STRING', nullable: true },
    cardNumber: { type: 'STRING', nullable: true },
    rarity: { type: 'STRING', nullable: true },
    printedTotal: { type: 'STRING', nullable: true },
    setName: { type: 'STRING', nullable: true },
    special: { type: 'STRING', nullable: true, enum: ['gold_star', 'promo', 'celebrations', 'none'] },
  },
  required: ['cardName', 'cardNumber', 'rarity', 'printedTotal', 'setName', 'special'],
  propertyOrdering: ['cardName', 'cardNumber', 'printedTotal', 'setName', 'special', 'rarity'],
};
const cleanFast = (o) => {
  const f = (v, n) => (typeof v === 'string' && v.trim() && !/^(null|n\/a|unknown|none)$/i.test(v.trim()) ? v.trim().slice(0, n) : null);
  const sp = o && typeof o.special === 'string' ? o.special.trim().toLowerCase() : '';
  return {
    cardName: f(o && o.cardName, 60),
    cardNumber: f(o && o.cardNumber, 12),
    rarity: f(o && o.rarity, 40),
    printedTotal: f(o && o.printedTotal, 8),
    setName: f(o && o.setName, 60),
    special: ['gold_star', 'promo', 'celebrations'].includes(sp) ? sp : null,
  };
};

const PROMPTS = {
  cardFast:
    'Read this Pokémon card photo. Return JSON with exactly these fields. ' +
    'cardName: the card name as printed in English (include ex, V, VMAX, VSTAR if printed; leave off a gold star symbol, it goes in special), else null. ' +
    'cardNumber: the collector number before the slash, like "25" for 025/165 and "17" for 17/17 (keep letters like TG05 or SWSH123), else null. ' +
    'printedTotal: the number AFTER the slash, like "165" for 025/165 and "17" for 17/17, else null. Read both numbers carefully: the number and the total together tell the set. ' +
    'setName: only if the set name or logo is readable (for example a POP Series logo, Celebrations logo, or a Black Star Promo mark), else null. ' +
    'special: "gold_star" if a gold star symbol is printed after the Pokémon name; "promo" if it says PROMO or has a Black Star Promo mark or a promo-style number like SWSH123, SM100 or XY01; "celebrations" if it has the Celebrations 25th anniversary logo; otherwise "none". ' +
    'rarity: the printed rarity word or symbol meaning (Common, Uncommon, Rare, Holo Rare, Ultra Rare...) else null. ' +
    'Use only what is printed and clearly readable. Never guess: null is better than a wrong answer.',
  card: [
    'You are a data-extraction tool for Pokémon trading card photos. You do not chat. You output ONE JSON object and nothing else.',
    'READ ONLY WHAT IS PRINTED. Never fill a field from memory, from what the artwork "looks like", or from what a card "should" be. If a field is not clearly readable, use null. A null is always better than a guess.',
    'The photo may be upright, sideways or upside down: turn the card in your mind before reading.',
    'Fields: ',
    '"name": the card name as printed. For a card that is not in English, put the ENGLISH name only if you are certain of it (リザードン is Charizard), otherwise the printed name; write the printed name in notes.',
    '"setName": the set name ONLY if the set name or a set logo is readable. Do not infer it from the collector number or the art. Otherwise null.',
    '"number": the collector number before the slash (for 025/165 that is "25"; keep letters like TG05 or SWSH123). Null if not clearly legible.',
    '"printedTotal": the number after the slash, or null.',
    '"special": "gold_star" if a gold star symbol is printed after the Pokémon name (leave the star off "name"); "promo" if it says PROMO, shows a Black Star Promo mark or has a promo-style number like SWSH123, SM100 or XY01; "celebrations" if it has the Celebrations 25th anniversary logo; otherwise "none".',
    '"rarity": the rarity ONLY if it is printed as a word or clearly shown by the rarity symbol (circle, diamond, star); else null.',
    '"holo": true if the artwork area has a visible holographic or foil pattern, false if it is plainly flat, null if the glare or photo makes it impossible to tell.',
    '"reverseHolo": true only if the card body is foil but the artwork window is flat; otherwise false or null.',
    '"firstEdition": true only if you can see the 1st Edition stamp (left of the art window, above the attacks); false if that spot is clearly empty; null if not visible.',
    '"shadowless": true only for early Base Set style cards showing no drop shadow on the right edge of the art window AND a thin-font "Wizards of the Coast" layout; otherwise null. Never guess this.',
    '"language": the language printed on the card, in English (English, Japanese, Korean, Chinese, French, German, Spanish, Italian, Portuguese).',
    '"printedName": the card name exactly as printed, in its own language and script (for example リザードン), or null if it is already English or unreadable.',
    '"confidence": 0 to 1, how sure you are of name and number together. Use under 0.6 if either was partly hidden, blurry or covered by glare.',
    '"notes": one short sentence: what limited you (glare, sleeve, angle) or the printed non-English name.',
    '"suspectFake": true ONLY when you are certain the card is counterfeit or fan-made because of a clear CONTENT error: the printed name belongs to a different Pokémon than the artwork (a Charizard picture named Caterpie), the type or attacks are impossible for that Pokémon, HP is above 380, or the text has invented words or misspellings you can read clearly. A real card must NEVER be flagged. These are NOT reasons: glare, blur, sleeves, angle, poor lighting, worn or damaged cards, an unusual or full-art or alternate-art picture, holo patterns, a non-English card, a Pokémon name you do not recognise (new Pokémon and new card types like ex, V, VMAX, Tera, Mega, Radiant and Trainer cards are real), a number or set you do not remember, or anything you are unsure about. When in doubt use false. "fakeReasons": plain-words list of the specific errors, else []. If suspectFake is true the list must not be empty. For a fake, still return the printed name and the other fields.',
    'If the image is not a Pokémon card or nothing is readable, return {"name": null, "setName": null, "number": null, "printedTotal": null, "rarity": null, "holo": null, "reverseHolo": null, "firstEdition": null, "shadowless": null, "language": null, "confidence": 0, "notes": "why", "suspectFake": false, "fakeReasons": []}.',
    'Return valid JSON only: no markdown, no code fence, no text before or after.',
  ].join(' '),
  card2:
    'Second look at a Pokémon trading card photo. Ignore the artwork and read ONLY the small print along the bottom and top of the card: ' +
    'the collector number (like 025/165), the set total, any set code or symbol, the copyright year, the HP and stage, and the card name. ' +
    'The photo may be upright, sideways or upside down: turn the card in your mind. ' +
    'Return JSON: {"name": string|null, "setName": string|null, "number": string|null (collector number before the slash), ' +
    '"printedTotal": string|null, "special": "gold_star"|"promo"|"celebrations"|"none", "rarity": string|null, "confidence": number 0-1, "notes": string, "suspectFake": boolean, "fakeReasons": [string], ' +
    '"language": string (the language printed on the card, in English, like English or Japanese)}. ' +
    'Never guess a number you cannot read: use null. If it is not a Pokémon card, return {"name": null, "confidence": 0, "notes": "why", "suspectFake": false}.',
  authenticity:
    'You screen photos of Pokémon cards for signs of a counterfeit. You are NOT an authenticator: one phone photo cannot prove a card is real or fake, ' +
    'so be conservative and never say a card is definitely real. Most cards people photograph are REAL, so the default is "no_flags". Only raise a flag for something you can clearly see and point to. ' +
    'A clear CONTENT error IS decisive: (1) the name printed on the card is a different Pokémon than the artwork (e.g. Caterpie on a picture of Charizard); (2) the type symbol, evolution stage or attacks are impossible for that Pokémon, or HP is above 380; (3) invented card names, made-up mechanics, or wrong words you can read clearly (e.g. Pocket Monster in place of Pokémon); (4) a collector number or set total that cannot exist. Do these first. ' +
    'PHOTO-QUALITY CUES ARE WEAK: font weight, holo pattern, color saturation, print sharpness, borders and centering all change with phone cameras, lighting, glare, sleeves, angle and low resolution. Never use them alone to say likely_fake. Mention them as flags only if they are extreme AND you can see the card clearly, and then use "some_flags" at most. Put limits of the photo in cannotJudge, not in flags. ' +
    'Real cards often look unusual. Do NOT flag: full-art, alternate-art, textured, gold, rainbow, promo, Japanese or other-language cards, new card types (ex, V, VMAX, VSTAR, Tera, Mega, Radiant, Trainer, Energy), cards with wear, whitening, scratches or ink marks, or Pokémon you do not recognise. A card you do not recognise is not a fake. ' +
    'If the BACK is visible, check the blue color and border, but only flag a clearly wrong back. ' +
    'Return JSON: {"verdict": "no_flags" | "some_flags" | "likely_fake" | "cannot_tell", "confidence": number 0-1 (how sure you are of the verdict), ' +
    '"flags": [string] (specific things that look wrong, in plain words), "looksGood": [string] (things that look normal), ' +
    '"cannotJudge": [string], "summary": string (two plain sentences)}. ' +
    'Use "likely_fake" only for a clear content error (or several clear problems at once) and a clear photo, and name it first in flags. Use "some_flags" for minor or uncertain concerns. Use "cannot_tell" when the photo is too poor. Use "no_flags" when you saw nothing clearly wrong.',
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
  grade: [
    'You are a strict, conservative trading-card condition inspector working from PSA\'s published grading standards. The photos are the FRONT, then the BACK, then optional close-ups.',
    'You DO NOT assign a grade. You only report what you can SEE, in the fixed fields below. A separate program turns your observations into a grade range. Over-calling quality inflates the grade and hurts the user, so when in doubt, report the worse reading or "unclear".',
    'RULES OF EVIDENCE: Report a defect only if you can see it. Report a surface, corner or edge as perfect ONLY if you can clearly see it is perfect. Glare, a sleeve, low resolution, blur or a steep angle mean you cannot judge: use "unclear" or list it in cannotJudge. Never reward a card for what the photo hides.',
    'WHITENING is the most missed flaw. Check every one of the 4 edges and 4 corners, front AND back, especially along dark or colored borders where a thin white line or a few white dots show. Any visible whitening means the corner or edge is NOT perfect.',
    'CORNERS (use the worse of front and back for each of the 4 corners). sharp = perfectly sharp, no white at all. touch = a very slight touch of white or wear, visible only when you look closely (PSA 9 level). fray = visible fraying or whitening (PSA 8 level or lower). round = clearly rounded (PSA 5 level or lower). heavy = heavily worn, bent or damaged. unclear = cannot tell. The six counts must add up to 4.',
    'EDGES (the 4 sides, front and back). clean = no white at all. speck = one tiny white speck. whitening = visible whitening along part of a side. chip = chipped paint or cardboard. rough = rough, torn or damaged. unclear = cannot tell. The six counts must add up to 4.',
    'CENTERING. Measure the width of the printed border on each side of the FRONT (left, right, top, bottom) and the same for the BACK, in any one consistent unit such as pixels. Measure the border you can see, not the card edge against the background. The program computes the ratio. PSA uses about 55/45 front and 75/25 back for a 10, 60/40 front for a 9, 65/35 for a 9 to 8, 70/30 for an 8, 75/25 for a 7, 80/20 for a 6. If a face is missing or the card is shot at a steep angle, use null for that face.',
    'SURFACE. scratches: none, hairline (only visible at an angle), light, several, heavy. printLines: none, faint, clear. dents: none, minor, clear. creases: none, light, heavy (any crease with color break counts). stains: none, minor, clear. gloss: full, slight_loss, noticeable_loss, mostly_gone. backWhitening: none, minor, clear (white dots or wear on the back border). Holo cards hide scratches in glare: say so in cannotJudge instead of answering "none".',
    'Return ONE JSON object only, no markdown, no text around it: ',
    '{"centering": {"front": {"left": number, "right": number, "top": number, "bottom": number} or null, "back": {"left": number, "right": number, "top": number, "bottom": number} or null, "note": string}, ',
    '"corners": {"sharp": number, "touch": number, "fray": number, "round": number, "heavy": number, "unclear": number, "note": string}, ',
    '"edges": {"clean": number, "speck": number, "whitening": number, "chip": number, "rough": number, "unclear": number, "note": string}, ',
    '"surface": {"scratches": string, "printLines": string, "dents": string, "creases": string, "stains": string, "gloss": string, "backWhitening": string, "note": string}, ',
    '"confidence": number 0 to 1 (how clearly the photos show the card; use under 0.5 for blurry, glary, sleeved or small photos), ',
    '"cannotJudge": [any of "centering", "corners", "edges", "surface" that you could not judge], ',
    '"summary": two plain sentences for a non-collector: the biggest flaw you saw, and what would need to be better for a higher grade}.',
  ].join(' '),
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
const CACHEABLE = new Set(['card', 'card2', 'cardFast', 'authenticity']);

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
    const isFast = task === 'cardFast';
    const text = await gemini({ parts, json: true, ...(isFast ? { fast: true, schema: FAST_SCHEMA } : {}) });
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return send(res, 502, { error: 'The vision service returned something unreadable. Try again.' });
    }
    if (isFast) parsed = cleanFast(parsed);
    if (mk) memoSet(mk, parsed);
    return send(res, 200, { ok: true, result: parsed });
  } catch (e) {
    if (e.code === 'not_configured') return send(res, 503, { error: e.message, notConfigured: true });
    return send(res, 502, { error: e.message || 'Vision request failed.' });
  }
};
