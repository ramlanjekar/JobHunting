// Job Sites: keyword search on Indeed, Naukri, LinkedIn (also Glassdoor, Google Jobs...), powered by
// JobSpy (Python, MIT, https://github.com/speedyapply/JobSpy). Unlike the ATS providers this is keyword
// search, not one company's board. Settings: the person's profiles/<name>/search/job-sites.yml (searches)
// over the shared technical config/job-sites.yml. If JobSpy is not installed, it is installed first
// (npm run setup:python) and the search goes on.
//
// Runs scripts/jobspy_fetch.py with the configured Python and normalizes its output to
//   { company, title, url, location, workplace, salary, postedAt, source }
// Public pages only. Never uses a LinkedIn login or cookies.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/store.mjs';
import { annualize, normWorkplace } from './index.mjs';

const SCRIPT = path.join(ROOT, 'scripts', 'jobspy_fetch.py');

// LinkedIn rate-limits quickly; keep each search small unless you really mean it.
const LINKEDIN_MAX_RESULTS = 50;

export function pythonFor(cfg = {}) {
  if (cfg.python) return path.resolve(ROOT, cfg.python);
  // macOS / Linux venvs keep python in bin/, Windows venvs in Scripts/python.exe.
  const venvs = [path.join(ROOT, '.venv', 'bin', 'python'), path.join(ROOT, '.venv', 'Scripts', 'python.exe')];
  return venvs.find((v) => fs.existsSync(v)) || (process.platform === 'win32' ? 'python' : 'python3');
}

// Friendly config names -> scrape_jobs() argument names. Any other key is passed through
// unchanged, so every scrape_jobs() option works (easy_apply, job_type, distance, offset,
// linkedin_company_ids, enforce_annual_salary, description_format, user_agent, ...).
const RENAME = { sites: 'site_name', term: 'search_term', google_term: 'google_search_term', remote: 'is_remote' };
const rename = (o = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [RENAME[k] || k, v]));

/** Expand the Job Sites settings into the request the Python bridge reads. */
export function buildRequest(cfg = {}) {
  const defaults = {
    site_name: ['linkedin', 'indeed', 'naukri', 'glassdoor'],
    results_wanted: 20,
    hours_old: 168,
    country_indeed: 'India',
    ...rename(cfg.defaults),
    ...(cfg.proxies?.length ? { proxies: cfg.proxies } : {}),
  };
  const site_options = Object.fromEntries(Object.entries(cfg.site_options || {}).map(([k, v]) => [k, rename(v)]));
  const searches = (cfg.searches || []).map((raw) => {
    const out = { ...rename(raw), is_remote: raw.remote === true };
    const sites = out.site_name || defaults.site_name;
    // Google Jobs only reads google_search_term; build one unless given.
    if (sites.includes('google') && !out.google_search_term)
      out.google_search_term = `${out.search_term} jobs ${out.is_remote ? 'remote' : `in ${out.location}`}`;
    return out;
  });
  return {
    defaults,
    site_options,
    searches,
    // Per-site ceilings on results_wanted, applied after all merging, so capping LinkedIn
    // never lowers Indeed or Naukri in the same search.
    site_caps: { linkedin: LINKEDIN_MAX_RESULTS },
    site_pace: { linkedin: { delay_seconds: 20 }, ...(cfg.site_pace || {}) },
    site_timeout: cfg.site_timeout ?? 60,
    keep_description: cfg.keep_description === true,
  };
}

function runPython(python, request) {
  // Every site works through its searches side by side with the others: at worst each one times out, plus its delay, plus slack.
  const delay = Math.max(0, ...Object.values(request.site_pace).map((p) => Number(p?.delay_seconds) || 0));
  const limitMs = (request.searches.length * (request.site_timeout + delay) + 60) * 1000;
  return new Promise((resolve, reject) => {
    const child = spawn(python, [SCRIPT], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (b) => (out += b));
    child.stderr.on('data', (b) => {
      err += b;
      for (const line of String(b).split('\n')) if (line.startsWith('[jobspy]')) console.error(line);
    });
    const limit = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`jobspy_fetch.py took longer than ${Math.round(limitMs / 1000)}s; killed`));
    }, limitMs);
    child.on('close', () => clearTimeout(limit));
    child.on('error', (e) => reject(new Error(`could not run ${python}: ${e.message}. See README (JobSpy setup).`)));
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`jobspy_fetch.py exited ${code}: ${err.trim().split('\n').slice(-3).join(' | ')}`));
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error(`jobspy_fetch.py printed invalid JSON: ${out.slice(0, 200)}`));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

// Indeed often reports only state + country ("MH, India") for jobs it found near the searched
// city. Note the searched city so the city filter in search.yml can still match it.
function withSearchCity(location, r) {
  const city = String(r.search_location || '').split(',')[0].trim();
  if (!city || r.search_remote || !String(r.search_location).includes(',')) return location;
  if (location.toLowerCase().includes(city.toLowerCase())) return location;
  const parts = location.split(',').map((p) => p.trim()).filter(Boolean);
  const vague = parts.every((p) => p.length <= 3 || p.toLowerCase() === String(r.search_location).split(',').pop().trim().toLowerCase());
  return vague ? `${location}${location ? ' ' : ''}(near ${city})` : location;
}

/** Map one JobSpy row to the normalized job shape. Exported for tests. */
export function normalize(r) {
  const location = withSearchCity(r.location || '', r);
  const remote = r.is_remote === true || /remote/i.test(`${r.work_from_home_type || ''} ${location}`);
  const wfh = String(r.work_from_home_type || '');
  return {
    company: (r.company || '').trim() || '(unknown)',
    title: (r.title || '').trim(),
    // Prefer the employer's own posting: it is where you apply, and it keeps `npm run apply` off LinkedIn.
    url: r.job_url_direct || r.job_url || '',
    altUrl: r.job_url_direct ? r.job_url : null,
    location: remote && !/remote/i.test(location) ? `${location}${location ? ' · ' : ''}Remote` : location,
    workplace: remote ? 'remote' : normWorkplace(wfh),
    salary: annualize(r.min_amount, r.max_amount, r.currency, r.interval),
    postedAt: r.date_posted || null,
    source: `jobspy:${r.site}`,
    // Kept only with keep_description: saved to data/jd-cache by the scan, never to the pipeline file.
    ...(r.description ? { description: String(r.description) } : {}),
  };
}

/** Install Python + JobSpy into .venv (scripts/setup-python.sh). Returns true when it worked. */
export function installPython(log = console.error) {
  log('[job sites] JobSpy is not installed: installing it now (npm run setup:python), this takes a minute...');
  const r = spawnSync('sh', [path.join(ROOT, 'scripts', 'setup-python.sh')], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
  log(r.status === 0 ? '[job sites] JobSpy installed.' : `[job sites] install failed (exit ${r.status}); run npm run setup:python by hand.`);
  return r.status === 0;
}

/** Run every configured search. Returns { jobs, errors, sites, timing }. deps.install / deps.run (tests). */
export async function fetchAll(cfg, deps = {}) {
  const request = buildRequest(cfg);
  if (!request.searches.length) return { jobs: [], errors: ['job sites: no searches in profiles/<name>/search/job-sites.yml'] };
  const run = deps.run || ((r) => runPython(pythonFor(cfg), r));
  const install = deps.install || installPython;
  let res;
  try {
    res = await run(request);
  } catch (e) {
    // No Python at all ("could not run"): install, then try once more.
    if (!/could not run/.test(e.message) || !install()) throw e;
    res = await run(request);
  }
  if (res.fatal && /not installed/.test(res.fatal) && install()) res = await run(request);
  if (res.fatal) return { jobs: [], errors: [`job sites: ${res.fatal}`] };
  return {
    jobs: (res.jobs || []).map(normalize),
    errors: (res.errors || []).map((e) => `job sites ${e}`),
    sites: res.sites || {},
    timing: res.timing || {},
  };
}
