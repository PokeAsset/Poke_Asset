// Anonymous usage events (no names, emails or card data). Stored in Supabase analytics_events.
const { limited, send, readBody, fetchTimeout } = require('./_util');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (limited(req, 60)) return send(res, 429, { error: 'Slow down.' });
  const b = await readBody(req);
  const name = String(b.name || '').slice(0, 60);
  const anon = String(b.anon || '').slice(0, 40);
  const screen = b.screen ? String(b.screen).slice(0, 60) : null;
  if (!name || !anon) return send(res, 400, { error: 'Missing fields.' });
  let base = '';
  try {
    base = new URL(process.env.SUPABASE_URL || '').origin;
  } catch {}
  const key = process.env.SUPABASE_SERVICE_KEY || '';
  if (!base || !key) return send(res, 200, { ok: false });
  try {
    const headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
    await fetchTimeout(`${base}/rest/v1/analytics_events`, { method: 'POST', headers, body: JSON.stringify({ anon_id: anon, name, screen }) }, 5000);
  } catch {}
  return send(res, 200, { ok: true });
};
