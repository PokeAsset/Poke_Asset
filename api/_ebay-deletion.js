// eBay "marketplace account deletion/closure" notification endpoint (required to enable Production keys).
// PokéAsset stores no eBay user data, so notifications are acknowledged and nothing else is needed.
// Env: EBAY_VERIFICATION_TOKEN (32-80 chars: letters, numbers, _ or -) and EBAY_DELETION_ENDPOINT (this URL, exactly as entered at eBay).
const crypto = require('crypto');
const { send } = require('./_util');

module.exports = async (req, res) => {
  const token = process.env.EBAY_VERIFICATION_TOKEN || '';
  const endpoint = process.env.EBAY_DELETION_ENDPOINT || '';
  if (req.method === 'GET') {
    const code = String((req.query && req.query.challenge_code) || '');
    if (!code || !token || !endpoint) return send(res, 400, { error: 'Not set up: add EBAY_VERIFICATION_TOKEN and EBAY_DELETION_ENDPOINT in Vercel and redeploy.' });
    const hash = crypto.createHash('sha256').update(code).update(token).update(endpoint).digest('hex');
    res.setHeader('Cache-Control', 'no-store');
    return send(res, 200, { challengeResponse: hash });
  }
  if (req.method === 'POST') return send(res, 200, { ok: true });
  return send(res, 405, { error: 'GET or POST only' });
};
