// One serverless function for the small endpoints (Vercel's free plan allows only 12 functions per project).
// vercel.json rewrites /api/track, /api/feedback, /api/feedback-export, /api/cardprices, /api/ebay-deletion and /api/shops to here.
// Each route is loaded with a plain require() inside a function so Vercel packs the file into this function, and so a
// problem in one route comes back as a readable JSON message instead of an empty "500".
const { send } = require('./_util');

const ROUTES = {
  track: () => require('./_track'),
  feedback: () => require('./_feedback'),
  'feedback-export': () => require('./_feedback-export'),
  cardprices: () => require('./_cardprices'),
  'ebay-deletion': () => require('./_ebay-deletion'),
  shops: () => require('./_shops'),
  loginalert: () => require('./_loginalert'),
  tcgdex: () => require('./_tcgdex'),
  trends: () => require('./_trends'),
};

module.exports = async (req, res) => {
  const path = String(req.url || '').split('?')[0].replace(/\/+$/, '');
  const name = path.split('/').pop();
  const load = ROUTES[(req.query && req.query.fn) || name];
  if (!load) return send(res, 404, { error: 'Unknown endpoint.' });
  try {
    return await load()(req, res);
  } catch (e) {
    if (!res.headersSent) return send(res, 500, { error: 'This part of the server failed to run.', detail: String((e && e.message) || e).slice(0, 300) });
  }
};
