const { limited, send, readBody, gemini } = require('./_util');
const quota = require('./_quota');

const PROMPTS = {
  card:
    'You identify Pokémon trading cards from a photo. Read the printed text on the card. ' +
    'Return JSON: {"name": string, "setName": string|null, "number": string|null (collector number before the slash), ' +
    '"printedTotal": string|null, "rarity": string|null, "confidence": number 0-1, "notes": string}. ' +
    'The photo may be taken upright, sideways or upside down, or with the phone held either way: turn the card in your mind and read it. ' +
    'If it is not a Pokémon card or unreadable, return {"name": null, "confidence": 0, "notes": "why"}. Never invent a card.',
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

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited(req, 12)) return send(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  const q = await quota.bump(req, 'vision', 20);
  if (!q.ok) return send(res, 429, { error: `You have used today's ${q.limit} photo scans. They reset tomorrow.` });
  const body = await readBody(req);
  const task = body.task;
  const images = Array.isArray(body.images) ? body.images.slice(0, 5) : [];
  if (!PROMPTS[task]) return send(res, 400, { error: 'Unknown task.' });
  if (images.length === 0) return send(res, 400, { error: 'Add at least one photo.' });
  for (const im of images) {
    if (!im || typeof im.data !== 'string' || im.data.length > 3_500_000) {
      return send(res, 400, { error: 'A photo is missing or too large. Try a smaller photo.' });
    }
  }
  try {
    const parts = [{ text: PROMPTS[task] }];
    images.forEach((im) => parts.push({ inline_data: { mime_type: im.mime || 'image/jpeg', data: im.data } }));
    const text = await gemini({ parts, json: true });
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return send(res, 502, { error: 'The vision service returned something unreadable. Try again.' });
    }
    return send(res, 200, { ok: true, result: parsed });
  } catch (e) {
    if (e.code === 'not_configured') return send(res, 503, { error: e.message, notConfigured: true });
    return send(res, 502, { error: e.message || 'Vision request failed.' });
  }
};
