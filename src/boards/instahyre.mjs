// Instahyre (India job board), read from the public JSON feed its own job list uses. No login.
//   https://www.instahyre.com/api/v1/candidate_opportunities/job_search?limit=35&offset=N[&skills=php]
// (the old /api/v1/job_search answers 404 since Dec 2026).
// The feed has no posting date and no description (only skill keywords), and the job pages are
// behind a Cloudflare check, which we never try to pass. But job ids only go up: a job whose id is
// above the highest id seen by the previous scan was posted since then. The feed is ordered by
// relevance, not date, so new jobs can be on any page: each skill search is read to its end
// (PHP ~300 jobs = 9 pages), which is why searches by skill beat the unfiltered 115k-job feed. So the date is the day a scan first saw it (exact to a day from the second scan
// on; the first scan only records where ids stand and returns nothing).
//
// State (all profiles share it: an id's first-seen day is a fact about Instahyre, not a person):
//   data/instahyre-state.json  { maxId, firstSeen: { id: 'YYYY-MM-DD' } }
// Jobs first seen within max_age_days are returned on every scan (also by another profile's scan).
//
// Config (profiles/<name>/search/boards.yml):
//   instahyre: { enabled: true, max_age_days: 14, skills: [php, laravel] }   # no skills = whole feed
// Limits (config/scan-settings.yml boards.instahyre): max_pages (per search), page_delay_ms.
// About 25 quick requests trigger a 429 that clears within 30 s; 1.5-2 s between pages avoids it.
import fs from 'node:fs';
import path from 'node:path';
import { fetchJson, sleep } from '../lib/http.mjs';
import { DATA } from '../lib/store.mjs';

const API = 'https://www.instahyre.com/api/v1/candidate_opportunities/job_search';
const STATE = path.join(DATA, 'instahyre-state.json');

export function readState(file = STATE) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { maxId: 0, firstSeen: {} };
  }
}

/**
 * Pure step of the id trick. Given the state before this scan and the jobs read now, returns the
 * new state and the dated jobs (first seen within maxAgeDays). `today` is 'YYYY-MM-DD'.
 */
export function dateByNewIds(state, feed, today, maxAgeDays = 14) {
  const prevMax = Number(state.maxId) || 0;
  const firstSeen = { ...(state.firstSeen || {}) };
  let maxId = prevMax;
  for (const o of feed) {
    if (prevMax && o.id > prevMax && !firstSeen[o.id]) firstSeen[o.id] = today;
    if (o.id > maxId) maxId = o.id;
  }
  const cutoff = new Date(Date.parse(today) - maxAgeDays * 864e5).toISOString().slice(0, 10);
  for (const [id, d] of Object.entries(firstSeen)) if (d < cutoff) delete firstSeen[id];
  const jobs = feed.filter((o) => firstSeen[o.id]).map((o) => ({ ...o, postedAt: firstSeen[o.id] }));
  return { state: { maxId, firstSeen }, jobs, firstRun: !prevMax };
}

export function normalize(o) {
  const loc = Array.isArray(o.locations) ? o.locations.join(', ') : String(o.locations || '');
  const skills = (o.keywords || []).join(', ');
  const about = o.employer?.instahyre_note || '';
  return {
    company: o.employer?.company_name || '',
    title: o.title || o.candidate_title || '',
    url: o.public_url,
    location: loc,
    workplace: /work from home|remote/i.test(loc) ? 'remote' : '',
    salary: null,
    postedAt: o.postedAt,
    source: 'instahyre',
    // The feed has no job text: the skills it lists (and Instahyre's note on the company) stand in.
    description: [skills && `Skills: ${skills}`, about && `About ${o.employer?.company_name}: ${about}`].filter(Boolean).join('\n'),
  };
}

export async function fetchJobs(cfg = {}, tick = () => {}, ctx = {}) {
  const maxPages = Number(cfg.max_pages || 30);
  const delay = Number(cfg.page_delay_ms ?? 2000);
  const seen = new Map();
  const searches = (cfg.skills || []).length ? cfg.skills.map((k) => `&skills=${encodeURIComponent(k)}`) : [''];
  for (const q of searches) {
    for (let page = 0; page < maxPages; page++) {
      const url = `${API}?limit=35&offset=${page * 35}&company_size=0&job_type=0${q}`;
      const t = Date.now();
      let b;
      try {
        b = await fetchJson(url, { retries: 2, gapMs: delay });
      } catch (e) {
        if (e.status === 429) {
          await sleep(30000); // its limit clears within 30 s
          b = await fetchJson(url, { retries: 1, gapMs: delay });
        } else throw e;
      }
      tick('page', Date.now() - t);
      for (const o of b.objects || []) if (o.id && o.public_url) seen.set(o.id, o);
      if (!b.meta?.next) break;
    }
  }
  const feed = [...seen.values()];
  const today = new Date().toISOString().slice(0, 10);
  const { state, jobs, firstRun } = dateByNewIds(readState(), feed, today, Number(cfg.max_age_days || 14));
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(state));
  ctx.report?.(
    firstRun
      ? `instahyre: first scan, recorded the highest job id (${state.maxId}); new jobs are dated from the next scan on`
      : `instahyre: ${feed.length} jobs read, ${jobs.length} first seen in the last ${cfg.max_age_days || 14} days`,
  );
  return jobs.map(normalize);
}
