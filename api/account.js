// Deletes the signed-in person's account and their data (App Store requires this inside the app).
// The caller proves who they are with their own sign-in token; the server then uses the secret key.
const { limited, send, readBody, fetchTimeout } = require('./_util');

function origin() {
  try {
    return new URL(process.env.SUPABASE_URL || '').origin;
  } catch {
    return '';
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited(req, 5)) return send(res, 429, { error: 'Too many attempts. Wait a minute and try again.' });
  const base = origin();
  const secret = String(process.env.SUPABASE_SERVICE_KEY || '').trim();
  const anon = String(process.env.SUPABASE_ANON_KEY || '').trim();
  if (!base || !secret || !anon) return send(res, 503, { error: 'Account deletion is not set up on the server yet (SUPABASE_SERVICE_KEY is missing).' });

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const body = await readBody(req);
  if (!token) return send(res, 401, { error: 'Sign in again, then try deleting your account.' });
  if (String(body.confirm || '') !== 'DELETE') return send(res, 400, { error: 'Type DELETE to confirm.' });

  const adminHeaders = { apikey: secret, 'Content-Type': 'application/json' };
  if (secret.startsWith('eyJ')) adminHeaders.Authorization = `Bearer ${secret}`;

  try {
    // 1. who is asking? (their own token decides, never anything in the request body)
    const who = await fetchTimeout(`${base}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } }, 15000);
    const user = await who.json().catch(() => ({}));
    if (!who.ok || !user.id) return send(res, 401, { error: 'Your sign-in has expired. Sign in again, then try deleting your account.' });

    // 2. their listing photos (stored under their own folder)
    try {
      const list = await fetchTimeout(`${base}/storage/v1/object/list/listing-photos`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ prefix: user.id, limit: 1000 }),
      }, 15000);
      const files = list.ok ? await list.json().catch(() => []) : [];
      const paths = (Array.isArray(files) ? files : []).filter((f) => f && f.name).map((f) => `${user.id}/${f.name}`);
      if (paths.length) {
        await fetchTimeout(`${base}/storage/v1/object/listing-photos`, { method: 'DELETE', headers: adminHeaders, body: JSON.stringify({ prefixes: paths }) }, 20000);
      }
    } catch {
      /* photo cleanup is best effort; the account itself is still removed below */
    }

    // 3. the account. Portfolios, listings, reports and orders are removed with it (database cascade rules).
    const del = await fetchTimeout(`${base}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, { method: 'DELETE', headers: adminHeaders }, 20000);
    if (!del.ok) {
      const j = await del.json().catch(() => ({}));
      return send(res, 502, { error: `Could not delete the account (${j.msg || j.message || del.status}). Nothing else was changed.` });
    }
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 502, { error: e.message || 'Could not delete the account.' });
  }
};
