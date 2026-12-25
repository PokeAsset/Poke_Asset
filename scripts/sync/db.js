// Tiny Supabase REST helper (no packages). Uses the SECRET service key: it must only ever live in GitHub Secrets or Vercel settings.
'use strict';

function makeDb(url, key, fetchImpl = fetch) {
  const base = String(url).replace(/\/+$/, '') + '/rest/v1';
  const headers = (extra) => ({ apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...extra });
  async function req(method, path, body, prefer) {
    const r = await fetchImpl(base + path, { method, headers: headers(prefer ? { Prefer: prefer } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) {
      let detail = '';
      try {
        detail = (await r.text()).slice(0, 300);
      } catch {
        // ignore
      }
      throw new Error(`Supabase ${method} ${path.split('?')[0]} failed: HTTP ${r.status} ${detail}`);
    }
    if (method === 'GET') return r.json();
    return null;
  }
  return {
    select: (table, query) => req('GET', `/${table}?${query}`),
    upsert: (table, rows, onConflict) => (rows.length ? req('POST', `/${table}?on_conflict=${onConflict}`, rows, 'resolution=merge-duplicates,return=minimal') : null),
    insert: (table, rows) => (rows.length ? req('POST', `/${table}`, rows, 'return=minimal') : null),
    patch: (table, filter, body) => req('PATCH', `/${table}?${filter}`, body, 'return=minimal'),
  };
}

module.exports = { makeDb };
