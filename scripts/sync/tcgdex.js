// TCGdex v2 adapter (English). Free, no key. One request at a time; the caller adds the polite delay.
'use strict';
const { sleep, backoffMs } = require('./lib');

const BASE = 'https://api.tcgdex.net/v2/en';
const MAX_ATTEMPTS = 5;

/**
 * GET a TCGdex address. Waits and retries on HTTP 429, HTTP 5xx and network errors (exponential backoff).
 * A 404 returns { notFound: true }. Any other 4xx throws. After MAX_ATTEMPTS it throws, and the caller moves on.
 */
async function getJson(path, { fetchImpl = fetch, log = () => {}, wait = sleep } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      let r;
      try {
        r = await fetchImpl(BASE + path, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      } finally {
        clearTimeout(timer);
      }
      if (r.status === 404) return { notFound: true };
      if (r.status === 429 || r.status >= 500) {
        lastErr = new Error(`HTTP ${r.status}`);
        if (attempt < MAX_ATTEMPTS) {
          const ms = backoffMs(attempt, r.headers && r.headers.get && r.headers.get('retry-after'));
          log(`  ${path}: HTTP ${r.status}, waiting ${Math.round(ms / 1000)}s (try ${attempt}/${MAX_ATTEMPTS})`);
          await wait(ms);
          continue;
        }
        break;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
      return { data: await r.json() };
    } catch (e) {
      if (/^HTTP 4/.test(String(e.message))) throw e;
      lastErr = e;
      if (attempt < MAX_ATTEMPTS) {
        await wait(backoffMs(attempt));
        continue;
      }
    }
  }
  throw new Error(`TCGdex ${path} failed after ${MAX_ATTEMPTS} tries: ${lastErr && lastErr.message}`);
}

module.exports = {
  getJson,
  listSets: (o) => getJson('/sets', o),
  getSet: (id, o) => getJson(`/sets/${encodeURIComponent(id)}`, o),
  getCard: (id, o) => getJson(`/cards/${encodeURIComponent(id)}`, o),
};
