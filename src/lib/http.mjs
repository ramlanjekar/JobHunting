// Small fetch helper: timeout, retries with backoff, polite per-host pacing.
// Public ATS APIs only. No cookies, no logins, no CAPTCHA handling.

export const UA = 'Mozilla/5.0 (compatible; JobHuntingNew/1.0; personal job search)';
const lastHit = new Map();

// Defaults for every request; the scan sets them from config/scan-settings.yml (http:).
const DEFAULTS = { timeoutMs: 20000, retries: 2, gapMs: 250 };
export function setHttpDefaults({ timeout_ms, retries, gap_ms } = {}) {
  if (Number(timeout_ms) > 0) DEFAULTS.timeoutMs = Number(timeout_ms);
  if (Number(retries) >= 0 && retries !== '' && retries != null) DEFAULTS.retries = Number(retries);
  if (Number(gap_ms) >= 0 && gap_ms !== '' && gap_ms != null) DEFAULTS.gapMs = Number(gap_ms);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function pace(url, gapMs) {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) || 0) + gapMs - Date.now();
  lastHit.set(host, Math.max(Date.now(), (lastHit.get(host) || 0) + gapMs));
  if (wait > 0) await sleep(wait);
}

/** Like fetchJson but returns the body as text (HTML pages). */
export const fetchText = (url, opts = {}) => fetchJson(url, { ...opts, as: 'text' });

/** Browser-like User-Agent for sites that refuse the default (Wellfound, Workday). */
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export async function fetchJson(
  url,
  { timeoutMs = DEFAULTS.timeoutMs, retries = DEFAULTS.retries, gapMs = DEFAULTS.gapMs, headers = {}, method = 'GET', body, as = 'json' } = {},
) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await pace(url, gapMs);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        method,
        body,
        headers: { 'user-agent': UA, accept: as === 'json' ? 'application/json' : 'text/html,*/*', ...headers },
      });
      if (res.status === 404) {
        const e = new Error(`404 Not Found: ${url}`);
        e.status = 404;
        throw e;
      }
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status}: ${url}`);
        lastErr.status = res.status;
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) {
        const e = new Error(`HTTP ${res.status}: ${url}`);
        e.status = res.status;
        throw e;
      }
      return as === 'text' ? await res.text() : await res.json();
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 429) throw err;
      lastErr = err.name === 'AbortError' ? new Error(`timeout: ${url}`) : err;
      if (attempt < retries) await sleep(1000 * 2 ** attempt);
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

/** Run async fn over items with at most `limit` in flight. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}
