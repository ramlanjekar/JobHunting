// Landed job lists: curated lists the landed.jobs site publishes as JSON files on GitHub, refreshed
// daily, e.g. https://raw.githubusercontent.com/landedjobs/india-tech-jobs/HEAD/jobs.json
// Each row has the role, company, location, remote/hybrid and its posting date. Checked on
// 2026-12-10: the date matched the employer's own Greenhouse/Lever/Ashby date in 82 of 82 jobs.
//
// The list links to a landed.jobs page, not to the job; that page links to the employer's posting
// (Greenhouse, Lever, Ashby, Workday, the company's own careers site...), which becomes the job's URL.
// Only India jobs and remote jobs that aren't US-only are kept (inScope), and only those that pass
// the person's title/location rules get their page read. No apply link found:
// the job is left out. On Greenhouse, Lever and Ashby the description comes from their public API,
// and a job those APIs no longer list is closed and left out.
//
// Config (profiles/<name>/search/boards.yml):
//   landed:
//     enabled: true
//     max_age_days: 14
//     lists: [india-tech, software-engineer, ai-engineer, ...]   # <list>-jobs repositories of landedjobs
// Limits (config/scan-settings.yml boards.landed): page_delay_ms.
import { fetchJson, fetchText, mapLimit } from '../lib/http.mjs';

const RAW = (list) => `https://raw.githubusercontent.com/landedjobs/${list}-jobs/HEAD/jobs.json`;
export const DEFAULT_LISTS = ['india-tech', 'software-engineer', 'ai-engineer', 'machine-learning-engineer', 'llm-engineer', 'data-scientist', 'applied-scientist-and-research-engineer', 'new-grad-and-entry-level-tech', 'remote-tech'];

const ATS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|workable\.com|eightfold\.ai|icims\.com|oraclecloud\.com|successfactors\.com|jobvite\.com|recruitee\.com|bamboohr\.com|breezy\.hr|teamtailor\.com|personio\.(de|com)|rippling\.com|keka\.com|darwinbox\.in|freshteam\.com|zohorecruit\.(com|in)|applytojob\.com)$/i;
const NOT_A_JOB = /landed\.jobs|googletagmanager|google-analytics|gstatic|googleapis|cloudflare|vercel|clerk|posthog|sentry|schema\.org|w3\.org|twitter\.com|x\.com|linkedin\.com|facebook\.com|instagram\.com|youtube\.com|github\.com|ycombinator\.com|crunchbase|\.(png|jpe?g|svg|webp|ico|js|css|woff2?)(\?|$)/i;

/**
 * Keep India jobs and remote jobs that aren't US-only, like the AIHawk source (lists also carry
 * US on-site and US-remote jobs). A row's region is india, us or remote.
 */
export function inScope(x) {
  const loc = [x.location, ...(x.locations || [])].join('; ');
  if (x.region === 'india' || /\bindia\b/i.test(loc)) return true;
  if (x.region !== 'remote' && x.remote !== 'remote') return false;
  const usOnly = /\b(US|USA|United States)\b|, [A-Z]{2}\b/.test(loc) && !/\b(india|apac|asia|worldwide|global|anywhere)\b/i.test(loc);
  return !usOnly;
}

/** The employer's apply link inside a landed.jobs job page, or null. */
export function applyLinkFrom(html, companyDomain = '') {
  const urls = [...String(html || '').matchAll(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}[^"'<>\s\\]*/gi)]
    .map((m) => m[0].replace(/&amp;/g, '&'))
    .filter((u) => !NOT_A_JOB.test(u));
  const host = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
  const path = (u) => { try { return new URL(u).pathname; } catch { return ''; } };
  const dom = String(companyDomain || '').replace(/^www\./, '');
  return (
    urls.find((u) => ATS.test(host(u)) && path(u).length > 1) ||
    (dom && urls.find((u) => host(u).endsWith(dom) && /job|career|position|opening|apply|role/i.test(path(u)))) ||
    null
  );
}

/** Description of a Greenhouse / Lever / Ashby job from its public API: string, '' (not that kind), or null (closed). */
export async function atsDescription(url) {
  let m;
  try {
    if ((m = url.match(/greenhouse\.io\/(?:embed\/job_app\?for=)?([a-z0-9_-]+)\/jobs\/(\d+)/i))) {
      const j = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}`);
      return String(j.content || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    }
    if ((m = url.match(/jobs\.lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i))) {
      const j = await fetchJson(`https://api.lever.co/v0/postings/${m[1]}/${m[2]}`);
      return [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${String(l.content || '').replace(/<[^>]+>/g, ' ')}`), j.additionalPlain].filter(Boolean).join('\n\n');
    }
    if ((m = url.match(/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i))) {
      const b = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${m[1]}`);
      const j = (b.jobs || []).find((x) => x.id === m[2]);
      return j ? j.descriptionPlain || j.descriptionHtml || '' : null;
    }
  } catch (e) {
    if (e.status === 404) return null;
  }
  return '';
}

export async function fetchJobs(cfg = {}, tick = () => {}, ctx = {}) {
  const days = Number(cfg.max_age_days || 14);
  const cutoff = Date.now() - days * 864e5;
  const rows = [];
  for (const list of cfg.lists || DEFAULT_LISTS) {
    const t = Date.now();
    try {
      const b = await fetchJson(RAW(list));
      rows.push(...(Array.isArray(b) ? b : Object.values(b).find(Array.isArray) || []));
    } catch (e) {
      ctx.report?.(`landed: list ${list} unreadable (${e.message})`);
    }
    tick('list', Date.now() - t);
  }
  const seen = new Set();
  const cands = rows
    .filter((x) => x.applyUrl && Date.parse(x.posted) >= cutoff && inScope(x) && !seen.has(x.dedupeKey || x.applyUrl) && seen.add(x.dedupeKey || x.applyUrl))
    .map((x) => ({
      company: x.company || '',
      title: x.role || '',
      url: null,
      landedUrl: x.applyUrl,
      companyDomain: x.companyDomain || '',
      location: [...new Set([x.location, ...(x.locations || [])].filter(Boolean))].join('; '),
      workplace: x.remote === 'remote' || x.remote === true ? 'remote' : x.remote === 'hybrid' ? 'hybrid' : '',
      salary: null,
      postedAt: new Date(Date.parse(x.posted)).toISOString().slice(0, 10),
      source: 'landed',
      skills: x.skills || [],
    }))
    .filter((j) => j.title && (!ctx.keep || ctx.keep(j)));
  const gap = Number(cfg.page_delay_ms ?? 300);
  let noLink = 0;
  let closed = 0;
  const out = await mapLimit(cands, 4, async (j) => {
    const t = Date.now();
    try {
      const html = await fetchText(j.landedUrl, { gapMs: gap });
      j.url = applyLinkFrom(html, j.companyDomain);
    } catch { /* page unreadable: no apply link */ }
    tick('page', Date.now() - t);
    if (!j.url) { noLink++; return null; }
    const d = await atsDescription(j.url);
    if (d === null) { closed++; return null; }
    j.description = d || (j.skills.length ? `Skills: ${j.skills.join(', ')}` : '');
    const { landedUrl, companyDomain, skills, ...job } = j;
    return job;
  });
  const jobs = out.filter(Boolean);
  ctx.report?.(`landed: ${rows.length} listed, ${cands.length} in the last ${days} days passing title/location, ${jobs.length} with an apply link (${noLink} without, ${closed} closed)`);
  return jobs;
}
