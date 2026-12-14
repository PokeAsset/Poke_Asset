// Feedback as a spreadsheet-ready table, so Excel can read it live: Data -> Get Data -> From Web -> paste the address.
// Address: https://YOURDOMAIN/api/feedback-export?key=YOUR_FEEDBACK_EXPORT_KEY   (add &format=json for JSON)
// The key is the FEEDBACK_EXPORT_KEY value in Vercel. Treat the address like a password.
const { send, fetchTimeout } = require('./_util');

// Excel runs a cell that starts with = + - @ as a formula. Messages come from strangers, so neutralise those.
const cell = (v) => {
  let t = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t]/.test(t)) t = `'${t}`;
  return /[",]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

module.exports = async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const secret = String(process.env.FEEDBACK_EXPORT_KEY || '').trim();
  if (!secret) return send(res, 503, { error: 'Set FEEDBACK_EXPORT_KEY in Vercel first (any long password you make up), then Redeploy.' });
  let q = req.query || {};
  if (req.url && req.url.includes('?')) q = { ...Object.fromEntries(new URLSearchParams(req.url.split('?')[1])), ...q };
  const given = (String(req.headers.authorization || '').replace(/^Bearer\s+/i, '') || String(q.key || '')).trim();
  if (!given) return send(res, 401, { error: 'No key was sent. Add ?key=YOURKEY to the end of the address.' });
  if (given !== secret) return send(res, 401, { error: `Not allowed. The key you sent has ${given.length} characters; the one stored in Vercel has ${secret.length}. They must match exactly.` });

  let base = '';
  try {
    base = new URL(process.env.SUPABASE_URL || '').origin;
  } catch {}
  const key = process.env.SUPABASE_SERVICE_KEY || '';
  if (!base || !key) return send(res, 503, { error: 'The server needs SUPABASE_URL and SUPABASE_SERVICE_KEY.' });
  let rows = [];
  try {
    const headers = { apikey: key };
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
    const r = await fetchTimeout(`${base}/rest/v1/feedback?select=created_at,kind,message,contact,page&order=created_at.desc&limit=5000`, { headers }, 10000);
    if (!r.ok) return send(res, 502, { error: 'Could not read the feedback table. Run supabase/app.sql, then the permission lines for service_role.' });
    rows = await r.json();
  } catch {
    return send(res, 502, { error: 'Could not reach Supabase. Try again.' });
  }
  if (String(q.format || '').toLowerCase() === 'json') return send(res, 200, { count: rows.length, rows });
  const head = ['Received (UTC)', 'Type', 'Message', 'Contact', 'Screen'];
  const lines = [head.join(',')].concat(rows.map((x) => [String(x.created_at || '').replace('T', ' ').slice(0, 19), x.kind, x.message, x.contact, x.page].map(cell).join(',')));
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end('﻿' + lines.join('\r\n') + '\r\n');
};
