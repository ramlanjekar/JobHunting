// Real posting date of a job, read from the employer's own hiring system. Used for sources whose
// own date can't be trusted (AIHawk: its date is often the day it first saw the job).
//
// Bulk, one request per company board (id -> date):
//   Greenhouse first_published, Lever createdAt, Ashby publishedAt, SmartRecruiters releasedDate,
//   Oracle recruiting cloud PostedDate (newest first).
// Per job, from the public page: schema.org JobPosting datePosted (itemprop meta or JSON-LD), as the
// page shows it to search engines.
// Never: Workday (every tenant answers with a Cloudflare bot challenge; we don't try to pass it).
// A host that answers 429/403 three times in a row is left for this run.
//
// Found dates are kept in data/realdate-cache.json (a URL's posting date never changes), so a daily
// scan only checks the day's new jobs. "Page read, no date in it" is remembered for 3 days.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './store.mjs';
import { UA } from './http.mjs';

const CACHE = path.join(DATA, 'realdate-cache.json');
const NODATE_TTL_DAYS = 3;
const SKIP_HOSTS = /(^|\.)myworkdayjobs\.com$|(^|\.)myworkdaysite\.com$/;

/** "2026-12-01", 1796898683 (s), 1796898683000 (ms), "Tue Dec 01 00:00:00 UTC 2026" -> "2026-12-01" or null. */
export function isoDate(v) {
  if (v == null || v === '') return null;
  let t;
  if (typeof v === 'number') t = v < 1e12 ? v * 1000 : v;
  else t = Date.parse(String(v).replace(/ UTC (\d{4})$/, ' $1 UTC'));
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  if (d.getUTCFullYear() < 2000 || t > Date.now() + 2 * 864e5) return null;
  return d.toISOString().slice(0, 10);
}

/** Which way to date a job URL: [family, board key]. family 'skip' = never fetched. */
export function familyOf(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return ['skip', ''];
  }
  const h = u.hostname;
  const p = u.pathname.split('/').filter(Boolean);
  let m;
  if (SKIP_HOSTS.test(h)) return ['skip', h];
  if (/(^|\.)greenhouse\.io$/.test(h)) return ['greenhouse', u.searchParams.get('for') || p[0]];
  if (h === 'jobs.lever.co') return ['lever', p[0]];
  if (h === 'jobs.ashbyhq.com') return ['ashby', p[0]];
  if (h === 'jobs.smartrecruiters.com') return ['smartrecruiters', p[0]];
  if (h.endsWith('oraclecloud.com') && (m = u.pathname.match(/sites\/([^/]+)\//))) return ['oracle', `${h}|${m[1]}`];
  return ['html', h];
}

const ID_OF = {
  greenhouse: (u) => u.match(/jobs\/(\d+)/)?.[1] || new URL(u).searchParams.get('token') || new URL(u).searchParams.get('gh_jid'),
  lever: (u) => u.match(/[0-9a-f]{8}-[0-9a-f-]{27}/)?.[0],
  ashby: (u) => u.match(/[0-9a-f]{8}-[0-9a-f-]{27}/)?.[0],
  smartrecruiters: (u) => u.match(/\/(\d{6,})/)?.[1],
  oracle: (u) => u.match(/(?:job|preview)\/(\d+)/)?.[1],
};

const DATE_KEYS = /"(datePosted|postedDate|posted_date|postingDate|publishedDate|datePublished|releasedDate|first_published|ExternalPostedStartDate)"\s*:\s*"([^"]{8,40})"/;

/** Posting date in a job page's HTML (schema.org itemprop meta, then JSON-LD / embedded JSON). */
export function dateFromHtml(html) {
  const b = String(html || '');
  const meta =
    b.match(/itemprop=["']datePosted["'][^>]*content=["']([^"']+)["']/i) ||
    b.match(/content=["']([^"']+)["'][^>]*itemprop=["']datePosted["']/i);
  if (meta) return { date: isoDate(meta[1]), method: 'html-itemprop' };
  const d = b.match(DATE_KEYS);
  return d ? { date: isoDate(d[2]), method: `html-${d[1]}` } : { date: null, method: 'html-none' };
}

function makeGetter(stats, timeoutMs) {
  return async (url, { json = false } = {}) => {
    stats.requests++;
    const r = await fetch(url, {
      headers: { 'user-agent': UA, accept: json ? 'application/json' : 'text/html,*/*' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.status === 429) stats.r429++;
    if (r.status === 403) stats.r403++;
    const body = await r.text();
    let j = null;
    if (json) try { j = JSON.parse(body); } catch { /* not JSON */ }
    return { status: r.status, body, j };
  };
}

function bulkReaders(get) {
  return {
    async greenhouse(k) {
      const r = await get(`https://boards-api.greenhouse.io/v1/boards/${k}/jobs`, { json: true });
      return new Map((r.j?.jobs || []).map((j) => [String(j.id), j.first_published || j.updated_at]));
    },
    async lever(k) {
      const r = await get(`https://api.lever.co/v0/postings/${k}?mode=json`, { json: true });
      return new Map((Array.isArray(r.j) ? r.j : []).map((j) => [j.id, j.createdAt]));
    },
    async ashby(k) {
      const r = await get(`https://api.ashbyhq.com/posting-api/job-board/${k}`, { json: true });
      return new Map((r.j?.jobs || []).map((j) => [j.id, j.publishedAt]));
    },
    async smartrecruiters(k) {
      const m = new Map();
      for (let off = 0; off < 5000; off += 100) {
        const r = await get(`https://api.smartrecruiters.com/v1/companies/${k}/postings?limit=100&offset=${off}`, { json: true });
        for (const j of r.j?.content || []) m.set(String(j.id), j.releasedDate);
        if (!r.j || off + 100 >= (r.j.totalFound || 0)) break;
      }
      return m;
    },
    async oracle(k) {
      const [h, site] = k.split('|');
      const m = new Map();
      for (let off = 0; off < 2000; off += 200) {
        const r = await get(
          `https://${h}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=${site},limit=200,offset=${off},sortBy=POSTING_DATES_DESC`,
          { json: true },
        );
        const list = r.j?.items?.[0]?.requisitionList || [];
        for (const j of list) m.set(String(j.Id), j.PostedDate);
        if (list.length < 200 || Date.now() - Date.parse(list.at(-1).PostedDate) > 45 * 864e5) break;
      }
      return m;
    },
  };
}

async function perJob(get, url) {
  const u = new URL(url);
  const m = u.hostname.endsWith('oraclecloud.com') && u.pathname.match(/sites\/([^/]+)\/(?:job|requisitions\/preview)\/(\d+)/);
  if (m) {
    const r = await get(
      `https://${u.hostname}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${m[2]}%22,siteNumber=${m[1]}`,
      { json: true },
    );
    return { date: isoDate(r.j?.items?.[0]?.ExternalPostedStartDate), method: 'oracle-detail', status: r.status };
  }
  const r = await get(url);
  return { ...(r.status === 200 ? dateFromHtml(r.body) : { date: null, method: 'html-error' }), status: r.status };
}

function readCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Real posting dates for many job URLs.
 * opts: seconds (time budget, default 900), perHost (in flight per website, 2), workers (48), timeoutMs.
 * Returns { dates: Map(url -> { date, method }), stats }. URLs without a found date are absent.
 */
export async function realDates(urls, { seconds = 900, perHost = 2, workers = 48, timeoutMs = 20000 } = {}) {
  const stats = { checked: 0, cached: 0, found: 0, skipped: 0, requests: 0, r429: 0, r403: 0, blockedHosts: {}, timedOut: false };
  const cache = readCache();
  const dates = new Map();
  const now = Date.now();
  const todo = [];
  for (const url of new Set(urls)) {
    const c = cache[url];
    if (c?.date) { dates.set(url, c); stats.cached++; continue; }
    if (c?.none && now - Date.parse(c.none) < NODATE_TTL_DAYS * 864e5) { stats.cached++; continue; }
    todo.push(url);
  }
  const get = makeGetter(stats, timeoutMs);
  const bulk = bulkReaders(get);
  const found = (url, date, method) => {
    if (!date) return;
    const v = { date, method };
    dates.set(url, v);
    cache[url] = v;
    stats.found++;
  };

  const groups = new Map();
  const jobQ = [];
  for (const url of todo) {
    const [f, k] = familyOf(url);
    if (f === 'skip') { stats.skipped++; continue; }
    if (f === 'html') { jobQ.push(url); continue; }
    const key = `${f}:${k}`;
    if (!groups.has(key)) groups.set(key, { f, k, urls: [] });
    groups.get(key).urls.push(url);
  }
  stats.checked = todo.length - stats.skipped;
  const bulkQ = [...groups.values()];
  const busy = {};
  const bad = {};
  let stop = false;

  const bulkWorker = async () => {
    while (bulkQ.length && !stop) {
      const g = bulkQ.shift();
      let map = new Map();
      try { map = await bulk[g.f](g.k); } catch { /* board unreadable: per-job fallback */ }
      for (const u of g.urls) {
        const d = isoDate(map.get(ID_OF[g.f](u)));
        if (d) found(u, d, `${g.f}-bulk`);
        else jobQ.push(u); // closed, or the board key was wrong: try the page itself
      }
    }
  };
  const jobWorker = async () => {
    while ((jobQ.length || bulkQ.length) && !stop) {
      const i = jobQ.findIndex((u) => (busy[new URL(u).hostname] || 0) < perHost);
      if (i < 0) { await new Promise((r) => setTimeout(r, 50)); continue; }
      const url = jobQ.splice(i, 1)[0];
      const h = new URL(url).hostname;
      if ((bad[h] || 0) >= 3) { stats.blockedHosts[h] = (stats.blockedHosts[h] || 0) + 1; continue; }
      busy[h] = (busy[h] || 0) + 1;
      try {
        const r = await perJob(get, url);
        bad[h] = r.status === 429 || r.status === 403 ? (bad[h] || 0) + 1 : 0;
        if (r.date) found(url, r.date, r.method);
        else if (r.status === 200) cache[url] = { none: new Date().toISOString() };
      } catch { /* timeout or network error: not cached, tried again next run */ }
      finally { busy[h]--; }
    }
  };
  let timer;
  await Promise.race([
    Promise.all([...Array.from({ length: 8 }, bulkWorker), ...Array.from({ length: workers }, jobWorker)]),
    new Promise((r) => (timer = setTimeout(() => { stats.timedOut = true; stop = true; r(); }, seconds * 1000))),
  ]);
  clearTimeout(timer);
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  return { dates, stats };
}
