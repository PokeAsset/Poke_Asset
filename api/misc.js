// One serverless function for the small endpoints (Vercel's free plan allows only 12 functions per project).
// vercel.json rewrites /api/track, /api/feedback, /api/feedback-export, /api/cardprices and /api/ebay-deletion to here.
const { send } = require('./_util');

const ROUTES = {
  track: './_track',
  feedback: './_feedback',
  'feedback-export': './_feedback-export',
  cardprices: './_cardprices',
  'ebay-deletion': './_ebay-deletion',
  shops: './_shops',
};

module.exports = async (req, res) => {
  const path = String(req.url || '').split('?')[0].replace(/\/+$/, '');
  const name = path.split('/').pop();
  const fn = ROUTES[(req.query && req.query.fn) || name];
  if (!fn) return send(res, 404, { error: 'Unknown endpoint.' });
  return require(fn)(req, res);
};
