// POST /api/loginalert  (Authorization: Bearer <the person's own sign-in token>)
// Emails the signed-in person a "new sign-in" notice through Brevo. It only ever emails the address on the token,
// and only if they signed in within the last few minutes, so it cannot be used to mail anyone else or to spam.
// Needs two Vercel settings: BREVO_API_KEY and MAIL_FROM (a sender address you verified in Brevo).
const { limited, send, fetchTimeout } = require('./_util');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function device(ua) {
  const u = String(ua || '');
  const os = /iPhone|iPad/i.test(u) ? 'iPhone or iPad' : /Android/i.test(u) ? 'Android' : /Windows/i.test(u) ? 'Windows' : /Mac OS X|Macintosh/i.test(u) ? 'Mac' : /Linux/i.test(u) ? 'Linux' : 'an unknown device';
  const br = /Edg\//i.test(u) ? 'Edge' : /Chrome|CriOS/i.test(u) ? 'Chrome' : /Firefox|FxiOS/i.test(u) ? 'Firefox' : /Safari/i.test(u) ? 'Safari' : 'a browser';
  return `${br} on ${os}`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited(req, 4)) return send(res, 429, { error: 'Too many requests.' });
  const key = String(process.env.BREVO_API_KEY || '').trim();
  const from = String(process.env.MAIL_FROM || '').trim();
  if (!key || !from) return send(res, 503, { error: 'Sign-in emails are not set up on the server.', notConfigured: true });
  let base = '';
  try {
    base = new URL(process.env.SUPABASE_URL || '').origin;
  } catch {
    /* handled below */
  }
  const anon = String(process.env.SUPABASE_ANON_KEY || '').trim();
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!base || !anon || !token) return send(res, 401, { error: 'Not signed in.' });

  try {
    const who = await fetchTimeout(`${base}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } }, 10000);
    const user = await who.json().catch(() => ({}));
    if (!who.ok || !user.email) return send(res, 401, { error: 'Not signed in.' });
    const last = Date.parse(user.last_sign_in_at || '');
    if (!isFinite(last) || Date.now() - last > 5 * 60 * 1000) return send(res, 200, { ok: true, skipped: true });

    const when = new Date().toUTCString();
    const where = device(req.headers['user-agent']);
    const text = `Someone signed in to your PokéAsset account.\n\nWhen: ${when}\nDevice: ${where}\n\nIf this was you, no action is needed.\nIf it was not you, open PokéAsset, choose Account, then "Forgot password?" to reset your password.\n`;
    const html = `<div style="font-family:system-ui,sans-serif;max-width:480px"><h2>New sign-in to PokéAsset</h2><p><b>When:</b> ${esc(when)}<br><b>Device:</b> ${esc(where)}</p><p>If this was you, no action is needed.</p><p>If it was not you, open PokéAsset, choose Account, then <b>Forgot password?</b> to reset your password.</p></div>`;
    const r = await fetchTimeout('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'PokéAsset', email: from }, to: [{ email: user.email }], subject: 'New sign-in to your PokéAsset account', textContent: text, htmlContent: html }),
    }, 15000);
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      return send(res, 502, { error: 'The email service refused the message.', detail: String(j.message || r.status).slice(0, 200) });
    }
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 502, { error: 'Could not send the sign-in email.', detail: String((e && e.message) || e).slice(0, 200) });
  }
};
