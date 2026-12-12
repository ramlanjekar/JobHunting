// Wellfound (formerly AngelList Talent) search pages, read without a login.
// Adapted from career-ops providers/wellfound.mjs (MIT, see NOTICE.md).
//
// Pages are Next.js, server-rendered; jobs sit in an Apollo cache inside __NEXT_DATA__:
//   ROOT_QUERY.talent['seoLandingPageJobSearchResults({...})'] { pageCount, startups[] }
//   StartupResult { name, slug, highlightedJobListings[] -> JobListingSearchResult }
// Objects point at each other with { __ref: "Type:id" }.
//
// Config (profiles/<name>/search/boards.yml):
//   wellfound:
//     roles: [ai-engineer, machine-learning-engineer]   # slugs from wellfound.com/role/<slug>
//     locations: [india, pune]                           # slugs from wellfound.com/location/<slug>
//     remote: true                                       # also read /role/r/<role>
//     max_pages: 3                                       # 20 companies per page
//
// The board shows only a few jobs per company (the "highlighted" ones); career-ops can
// expand each company's page too, this port doesn't, to keep request counts low.
import { fetchText, sleep, BROWSER_UA } from '../lib/http.mjs';
import { normWorkplace } from '../providers/index.mjs';
import { activeProfile } from '../lib/store.mjs';

const ORIGIN = 'https://wellfound.com';
const DEFAULT_PAGE_DELAY_MS = 1500; // config/scan-settings.yml boards.wellfound.page_delay_ms

/** Board URLs for every role x location, plus remote pages. */
export function boardPaths(cfg = {}) {
  const roles = cfg.roles || [];
  const locs = cfg.locations || [];
  const out = [];
  if (roles.length && locs.length) for (const r of roles) for (const l of locs) out.push(`/role/l/${r}/${l}`);
  else if (roles.length) for (const r of roles) out.push(`/role/${r}`);
  else for (const l of locs) out.push(`/location/${l}`);
  if (cfg.remote) for (const r of roles) out.push(`/role/r/${r}`);
  return [...new Set(out)];
}

/** "₹15L – ₹40L • No equity", "$120k – $180k • 0.1%" -> annual salary or null. */
export function parseCompensation(text) {
  const t = String(text ?? '').split('•')[0];
  const cur = /₹/.test(t) ? 'INR' : /€/.test(t) ? 'EUR' : /£/.test(t) ? 'GBP' : /\$/.test(t) ? 'USD' : null;
  if (!cur) return null;
  const nums = [...t.matchAll(/(\d+(?:\.\d+)?)\s*([kKLM]|Cr)?/g)].map(([, n, u]) => {
    const mult = { k: 1e3, K: 1e3, L: 1e5, M: 1e6, Cr: 1e7 }[u] || 1;
    return Number(n) * mult;
  });
  if (!nums.length || nums.some((n) => n < 1000)) return null;
  return { min: Math.min(...nums), max: Math.max(...nums), currency: cur, period: 'year' };
}

export function apolloData(html) {
  const m = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) {
    if (/captcha|datadome|access denied|security check/i.test(html)) throw new Error('wellfound: blocked by a bot check (not bypassed)');
    throw new Error('wellfound: no __NEXT_DATA__ (page layout changed?)');
  }
  const data = JSON.parse(m[1])?.props?.pageProps?.apolloState?.data;
  if (!data) throw new Error('wellfound: no apolloState in __NEXT_DATA__');
  return data;
}

/** One search page's Apollo cache -> { jobs, pageCount }. */
export function parseBoard(data) {
  const deref = (x) => (x && x.__ref ? data[x.__ref] : x);
  const talent = data.ROOT_QUERY?.talent || {};
  const key = Object.keys(talent).find((k) => k.startsWith('seoLandingPageJobSearchResults('));
  const results = key ? deref(talent[key]) : null;
  if (!results) return { jobs: [], pageCount: 0 };
  const jobs = [];
  for (const sref of results.startups || []) {
    const s = deref(sref);
    if (!s) continue;
    for (const jref of s.highlightedJobListings || []) {
      const j = deref(jref);
      if (!j?.id || !j.title) continue;
      const kind = j.remoteConfig?.kind || (j.remote ? 'REMOTE' : '');
      const workplace = normWorkplace(kind) || (j.remote ? 'remote' : null);
      const locs = [...(j.locationNames || [])];
      if (workplace === 'remote') locs.push('Remote', ...(j.acceptedRemoteLocationNames || []));
      jobs.push({
        company: s.name || s.slug || '(unknown)',
        title: j.title.trim(),
        url: `${ORIGIN}/jobs/${j.id}-${j.slug || ''}`,
        location: locs.join(' · '),
        workplace,
        salary: parseCompensation(j.compensation),
        postedAt: j.liveStartAt ? new Date(j.liveStartAt * 1000).toISOString() : null,
        source: 'wellfound',
      });
    }
  }
  return { jobs, pageCount: results.pageCount || 1 };
}

/** track(unit, ms, jobs): called once per page read, for the scan's time-per-source report. */
export async function fetchJobs(cfg = {}, track = () => {}) {
  const PAGE_DELAY_MS = Number(cfg.page_delay_ms) || DEFAULT_PAGE_DELAY_MS;
  const paths = boardPaths(cfg);
  if (!paths.length) throw new Error(`wellfound: set roles and/or locations in profiles/${activeProfile() || '<name>'}/search/boards.yml`);
  const maxPages = Math.min(Number(cfg.max_pages) || 3, 20);
  const headers = { 'user-agent': BROWSER_UA, 'accept-language': 'en-US,en;q=0.9' };
  const jobs = [];
  for (const path of paths) {
    let pageCount = 1;
    for (let page = 1; page <= Math.min(pageCount, maxPages); page++) {
      const t0 = Date.now();
      const html = await fetchText(`${ORIGIN}${path}${page > 1 ? `?page=${page}` : ''}`, { headers, gapMs: PAGE_DELAY_MS });
      const res = parseBoard(apolloData(html));
      track('page', Date.now() - t0, res.jobs.length);
      pageCount = res.pageCount;
      jobs.push(...res.jobs);
      await sleep(PAGE_DELAY_MS);
    }
  }
  return jobs;
}
