// Workday public jobs endpoint (CXS), no login.
// Adapted from career-ops providers/workday.mjs (MIT, see NOTICE.md).
//
// careers_url: https://<tenant>.<wdN>.myworkdayjobs.com[/<locale>]/<site>
//   -> POST https://<tenant>.<wdN>.myworkdayjobs.com/wday/cxs/<tenant>/<site>/jobs
//      { limit: 20, offset, searchText, appliedFacets: {} }
//
// Big employers list thousands of jobs, so a companies.yml entry can narrow it:
//   - name: Deutsche Bank
//     careers_url: https://db.wd3.myworkdayjobs.com/en-US/DBWebsite
//     search: AI            # Workday's own keyword search (optional)
//     max_pages: 10         # 20 jobs per page (default 10)
//
// Workday sits behind a firewall that can answer 429 with a "Security Check" page.
// That is reported as an error and never worked around.
import { fetchJson, sleep, BROWSER_UA } from '../lib/http.mjs';

const PAGE = 20;

export function endpoint(careersUrl) {
  const u = new URL(careersUrl);
  const m = u.hostname.match(/^([\w-]+)\.(wd[\w-]*)\.myworkdayjobs\.com$/);
  if (!m) throw new Error(`workday: not a myworkdayjobs.com URL: ${careersUrl}`);
  const segs = u.pathname.split('/').filter(Boolean).filter((s) => !/^[a-z]{2}-[A-Z]{2}$/.test(s));
  const site = segs[0];
  if (!site) throw new Error(`workday: careers_url needs the site name, e.g. .../en-US/<site>`);
  return {
    api: `${u.origin}/wday/cxs/${m[1]}/${site}/jobs`,
    jobBase: `${u.origin}/en-US/${site}`,
    origin: u.origin,
  };
}

/** "Posted Today" / "Posted Yesterday" / "Posted 5 Days Ago" -> ISO; "30+ Days Ago" -> null. */
export function postedOn(label, now = Date.now()) {
  const t = String(label || '').toLowerCase();
  if (t.includes('today')) return new Date(now).toISOString();
  if (t.includes('yesterday')) return new Date(now - 86400000).toISOString();
  const m = t.match(/(\d+)\s*days?\s*ago/);
  if (!m || t.includes('+')) return null;
  return new Date(now - Number(m[1]) * 86400000).toISOString();
}

export async function fetchJobs(entry) {
  const ep = endpoint(entry.careers_url);
  const maxPages = Math.min(Number(entry.max_pages) || 10, 100);
  const headers = {
    'content-type': 'application/json',
    'user-agent': BROWSER_UA,
    'accept-language': 'en-US,en;q=0.9',
    origin: ep.origin,
    referer: `${ep.jobBase}/`,
  };
  const jobs = [];
  for (let page = 0; page < maxPages; page++) {
    let json;
    try {
      json = await fetchJson(ep.api, {
        method: 'POST',
        headers,
        gapMs: 1000,
        body: JSON.stringify({ limit: PAGE, offset: page * PAGE, searchText: entry.search || '', appliedFacets: {} }),
      });
    } catch (e) {
      if (e.status === 429 || /Unexpected token '<'|is not valid JSON/.test(e.message))
        throw new Error(`Workday security check / rate limit (429); not bypassed. Try again later.`);
      throw e;
    }
    const posts = json.jobPostings || [];
    for (const j of posts) {
      if (!j.title || !j.externalPath) continue;
      jobs.push({
        company: entry.name,
        title: j.title.trim(),
        url: `${ep.jobBase}${j.externalPath}`,
        location: j.locationsText || '',
        workplace: /remote/i.test(`${j.locationsText} ${j.remoteType || ''}`) ? 'remote' : null,
        salary: null,
        postedAt: postedOn(j.postedOn),
        source: 'workday',
      });
    }
    if (posts.length < PAGE || (json.total && (page + 1) * PAGE >= json.total)) break;
    await sleep(500);
  }
  return jobs;
}
