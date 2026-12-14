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
  const hook = String(process.env.EXCEL_WEBHOOK_URL || '').trim();
  const haveDb = !!(base && key);
  if (!haveDb && !hook) return send(res, 503, { error: 'Feedback is not set up yet (the server needs SUPABASE_URL and SUPABASE_SERVICE_KEY).', notConfigured: true });
  let saved = false;
  if (haveDb) {
    try {
      const headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
      if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
      const r = await fetchTimeout(`${base}/rest/v1/feedback`, { method: 'POST', headers, body: JSON.stringify({ kind, message, contact, page }) }, 8000);
      saved = r.ok;
    } catch {
      saved = false;
    }
  }
  // Optional: also push each message to a flow you built in Excel/Power Automate (or Zapier, Make). Never blocks or fails the user's message.
  if (hook && /^https:\/\//i.test(hook)) {
    try {
      const r = await fetchTimeout(
        hook,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ received: new Date().toISOString(), type: kind, message, contact: contact || '', screen: page || '' }) },
        6000,
      );
      if (r.ok) saved = true;
    } catch {
      // the message is still in Supabase; nothing else to do
    }
  }
  if (!saved) return send(res, 502, { error: haveDb ? 'Could not save your feedback. Run supabase/app.sql in Supabase first.' : 'Could not send your feedback. Try again.' });
  return send(res, 200, { ok: true });
};
