// Saves feedback from the Send feedback screen into Supabase (table feedback). Read it in Supabase -> Table Editor.
const { limited, send, readBody, fetchTimeout } = require('./_util');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited(req, 5)) return send(res, 429, { error: 'Too many messages. Try again in a minute.' });
  const b = await readBody(req);
  const message = String(b.message || '').trim().slice(0, 2000);
  if (message.length < 3) return send(res, 400, { error: 'Please write a little more.' });
  const kind = ['bug', 'idea', 'praise', 'other'].includes(b.kind) ? b.kind : 'other';
  const contact = b.contact ? String(b.contact).trim().slice(0, 200) : null;
  const page = b.page ? String(b.page).slice(0, 60) : null;
  let base = '';
  try {
    base = new URL(process.env.SUPABASE_URL || '').origin;
  } catch {}
  const key = process.env.SUPABASE_SERVICE_KEY || '';
  if (!base || !key) return send(res, 503, { error: 'Feedback is not set up yet (the server needs SUPABASE_URL and SUPABASE_SERVICE_KEY).', notConfigured: true });
  try {
    const headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
    const r = await fetchTimeout(`${base}/rest/v1/feedback`, { method: 'POST', headers, body: JSON.stringify({ kind, message, contact, page }) }, 8000);
    if (!r.ok) return send(res, 502, { error: 'Could not save your feedback. Run supabase/app.sql in Supabase first.' });
  } catch {
    return send(res, 502, { error: 'Could not save your feedback. Try again.' });
  }
  return send(res, 200, { ok: true });
};
