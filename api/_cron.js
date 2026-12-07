// Shared check for scheduled jobs. Vercel's cron sends "Authorization: Bearer <CRON_SECRET>" by itself;
// by hand you can add ?key=<CRON_SECRET> to the address.
const { send } = require('./_util');

function authorized(req, res) {
  const secret = String(process.env.CRON_SECRET || '').trim();
  if (!secret) {
    send(res, 503, { error: 'Set CRON_SECRET in Vercel first.' });
    return false;
  }
  let q = req.query || {};
  if (!q.key && req.url && req.url.includes('?')) q = Object.fromEntries(new URLSearchParams(req.url.split('?')[1]));
  const given = (String(req.headers.authorization || '').replace(/^Bearer\s+/i, '') || String(q.key || '')).trim();
  if (!given) {
    send(res, 401, { error: 'No key was sent. Add ?key=YOURSECRET to the end of the address.' });
    return false;
  }
  if (given !== secret) {
    send(res, 401, { error: `Not allowed. The key you sent has ${given.length} characters; the secret stored in Vercel has ${secret.length}. They must match exactly.` });
    return false;
  }
  return true;
}

module.exports = { authorized, query: (req) => {
  let q = req.query || {};
  if (req.url && req.url.includes('?') && !Object.keys(q).length) q = Object.fromEntries(new URLSearchParams(req.url.split('?')[1]));
  return q;
} };






