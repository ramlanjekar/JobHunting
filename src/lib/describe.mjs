// The scan's last step, once the jobs are found: read the description of every job that has none yet, and find the
// postings that have closed (src/lib/closed.mjs). Scoring and the filters only read what this saved: they open no page.
//
// Most sources hand the description over with the job, so a normal scan has few pages left to read. Sites are read
// side by side, each at its own pace (config/scan-settings.yml `descriptions`). A site that refuses (429, 403) is left
// alone for the rest of the scan and tried again by the next one; nothing is worked around.
import { mapLimit } from './http.mjs';
import { getJd, readJd, scanOnly } from './jd.mjs';
import { checkClosed, closedMap } from './closed.mjs';

const DEFAULTS = { sites_at_once: 12, per_site: 4, max_minutes: 20, gap_ms: {} };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const hasText = (r) => !!readJd(r.url)?.text;

/**
 * Read and save the missing descriptions. rows: pipeline rows, the most wanted first.
 * Returns { total, saved, failed, left, refused: [site], scanOnly }: left = not tried (site refused, or out of time).
 */
export async function fetchDescriptions(rows, { settings = {}, log = () => {}, deps = {} } = {}) {
  const cfg = { ...DEFAULTS, ...settings };
  const closed = deps.closed || closedMap();
  const missing = [...new Map(rows.filter((r) => r.url && r.status !== 'skipped' && !closed[r.url] && !hasText(r)).map((r) => [r.url, r])).values()];
  const todo = missing.filter((r) => !scanOnly(r));
  const st = { total: todo.length, saved: 0, failed: 0, left: 0, refused: [], scanOnly: missing.length - todo.length };
  const sites = new Map();
  for (const r of todo) { const h = hostOf(r.url); if (!sites.has(h)) sites.set(h, []); sites.get(h).push(r); }
  const end = Date.now() + cfg.max_minutes * 60000;
  let done = 0;
  await mapLimit([...sites], cfg.sites_at_once, async ([site, list]) => {
    let no = 0; // refusals in a row
    await mapLimit(list, cfg.per_site, async (r) => {
      if (no >= 3 || Date.now() > end) { st.left++; return; }
      const d = await getJd(r, { gapMs: cfg.gap_ms?.[site], ...deps });
      if (d.text) { st.saved++; no = 0; } else {
        st.failed++;
        if (/\b(429|403)\b/.test(String(d.why).split(':')[0])) { if (++no === 3) st.refused.push(site); } else no = 0;
      }
      if (++done % 100 === 0) log(`  descriptions: ${done} of ${st.total} pages read`);
    });
  });
  return st;
}

/** Everything after the jobs are found. rows: the jobs still worth it. live: the company boards the scan read. */
export async function finishJobs(rows, { companies = [], live, settings = {}, log = () => {}, deps = {} } = {}) {
  const newest = [...rows].sort((a, b) => String(b.found).localeCompare(String(a.found)));
  const jd = await fetchDescriptions(newest, { settings, log, deps });
  // Each step on its own: a failure in one never costs the other.
  const closed = await checkClosed(rows, { companies, live, suspects: (r) => /^(HTTP )?410\b/.test(readJd(r.url)?.error || ''), deps })
    .catch((e) => { log(`  closed-posting check failed: ${e.message}`); return { closed: 0, newly: 0, reopened: 0 }; });
  return { jd, closed };
}
