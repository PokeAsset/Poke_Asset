// Daily per-visitor limits for the costly endpoints (assistant, vision). Fails open if Supabase is not set up.
const crypto = require('crypto');
const { fetchTimeout } = require('./_util');

function origin() {
  try {
    return new URL(process.env.SUPABASE_URL || '').origin;
  } catch {
    return '';
  }
}

function who(req) {
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || 'unknown').trim();
  return crypto.createHash('sha256').update(`${ip}|${process.env.CRON_SECRET || 'pokeasset'}`).digest('hex').slice(0, 24);
}

/** Returns { ok, used, limit }. ok=false means the daily limit is used up. */
async function bump(req, kind, defaultLimit) {
  const limit = Number(process.env[`${kind.toUpperCase()}_DAILY_LIMIT`]) || defaultLimit;
  const base = origin();
  const key = process.env.SUPABASE_SERVICE_KEY || '';
  if (!base || !key) return { ok: true, used: 0, limit };
  try {
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
    const r = await fetchTimeout(
      `${base}/rest/v1/rpc/bump_usage`,
      { method: 'POST', headers, body: JSON.stringify({ p_who: who(req), p_kind: kind }) },
      4000,
    );
    if (!r.ok) return { ok: true, used: 0, limit };
    const used = Number(await r.json());
    return { ok: !(used > limit), used, limit };
  } catch {
    return { ok: true, used: 0, limit };
  }
}

module.exports = { bump };
