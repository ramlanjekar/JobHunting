#!/usr/bin/env node
// Job discovery for ONE person: read company job boards (ATS), Job Sites keyword searches (Indeed,
// Naukri, LinkedIn; powered by JobSpy) and job boards (Internshala, Wellfound, HN), keep the jobs whose title
// the person approved (search.yml `title`), and add new ones to their own lists in data/profiles/<name>/.
// Every other hard filter (location, salary, age, fake postings, description rules) is applied by the dashboard
// when it builds its lists (src/lib/hardfilters.mjs), so each can be switched off there and old jobs follow.
// Zero LLM tokens, zero logins.
//
// Settings: profiles/<name>/search/*.yml (what to search), config/scan-settings.yml + config/job-sites.yml
// (shared technical limits). See src/lib/settings.mjs.
//
//   npm run scan [-- --profile <name>]   # everything (the only profile is picked when there is one)
//   npm run scan -- --source ats         # only company boards (also: sites, boards, all)
//   npm run scan -- --source boards --boards wellfound           # Internshala / HN / Wellfound
//   npm run scan -- --source sites --sites linkedin,glassdoor    # override the Job Sites sites
//   npm run scan -- --dry-run            # show matches, write nothing
//   npm run scan -- --company sarvam     # only companies whose name contains "sarvam"
//   npm run scan -- --why                # also list a sample of dropped jobs with the reason

import { PROVIDERS, detectProvider } from './providers/index.mjs';
import * as jobSites from './providers/job-sites.mjs';
import * as boards from './boards/index.mjs';
import { mapLimit, setHttpDefaults } from './lib/http.mjs';
import { buildTitleFilter, buildSalaryFilter, regionOf } from './lib/filters.mjs';
import { readTsv, appendTsv, nextId, today, fmtSalary, useProfile } from './lib/store.mjs';
import { resolveProfileName } from './lib/profile.mjs';
import { searchConfig, companiesFor, jobSitesConfig, boardsConfig, scanSettings, searchRel } from './lib/settings.mjs';
import { saveJd, readJd } from './lib/jd.mjs';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : null);

const profile = resolveProfileName(opt('--profile') || undefined);
useProfile(profile);
const limits = scanSettings();
setHttpDefaults(limits.http);

const search = searchConfig(profile);
const companies = companiesFor(profile);
const sitesCfg = jobSitesConfig(profile);
const boardsCfg = boardsConfig(profile);
const only = opt('--company')?.toLowerCase();
// --company means "check this board", so it implies ATS only. "jobspy" is the old name of "sites".
const source = (opt('--source') || (only ? 'ats' : 'all')).replace(/^jobspy$/, 'sites');
if (!['ats', 'sites', 'boards', 'all'].includes(source)) {
  console.error(`--source must be ats, sites, boards or all (got ${source}).`);
  process.exit(1);
}
const runAts = source === 'ats' || source === 'all';
const runSites = source === 'sites' || (source === 'all' && sitesCfg.enabled === true);
const runBoards = source === 'boards' || source === 'all';

const targets = runAts
  ? companies.filter((c) => c.enabled !== false && (!only || c.name.toLowerCase().includes(only)))
  : [];
// An empty company list is fine for a full scan (job boards only); it is an error only when
// company pages were asked for explicitly (--source ats or --company).
if (source === 'ats' && !targets.length) {
  console.error(`No enabled companies match. Check ${searchRel(profile, 'companies.yml')}.`);
  process.exit(1);
}

const titleOk = buildTitleFilter(search.title);
// Only for its side effect: it sets job.lpa (salary in LPA) that the dashboard's salary filter reads.
const setLpa = buildSalaryFilter(search.salary);

const errors = [];
const timings = {};
// Time per source: { source: { unit, units, ms } } (ms = time spent waiting for that source's answers).
const bySourceTime = {};
const addTime = (src, unit, ms, n = 1) => {
  const t = (bySourceTime[src] ||= { unit, units: 0, ms: 0 });
  t.units += n;
  t.ms += ms;
};
// The three source groups hit different hosts, so they run side by side; each keeps its own
// per-host pacing and limits (config/scan-settings.yml, config/job-sites.yml).
const timed = (name, fn) => {
  const t0 = Date.now();
  return fn().finally(() => (timings[name] = `${Math.round((Date.now() - t0) / 1000)}s`));
};

const atsRun = !runAts
  ? Promise.resolve([])
  : timed('ats', () =>
      mapLimit(targets, search.concurrency || 6, async (entry) => {
        const p = detectProvider(entry);
        if (!p) {
          errors.push(`${entry.name}: no provider for ${entry.careers_url}`);
          return [];
        }
        const t0 = Date.now();
        try {
          return await PROVIDERS[p].fetchJobs(entry);
        } catch (e) {
          errors.push(`${entry.name}: ${e.message}`);
          return [];
        } finally {
          addTime(p, 'company', Date.now() - t0);
        }
      }),
    );

let siteCounts = {};
const sitesRun = !runSites
  ? Promise.resolve([])
  : timed('job sites', async () => {
      // --sites linkedin,seek overrides the configured sites for this run.
      if (opt('--sites')) sitesCfg.defaults = { ...sitesCfg.defaults, sites: opt('--sites').split(',') };
      try {
        const res = await jobSites.fetchAll(sitesCfg);
        siteCounts = res.sites || {};
        for (const [site, t] of Object.entries(res.timing || {})) addTime(`jobspy:${site}`, 'search', t.ms, t.units);
        errors.push(...res.errors);
        return res.jobs;
      } catch (e) {
        errors.push(`job sites: ${e.message}`);
        return [];
      }
    });

let boardCounts = {};
let boardNotes = [];
const boardsRun = !runBoards
  ? Promise.resolve([])
  : timed('boards', async () => {
      const keep = (j) => titleOk(j.title).ok;
      const res = await boards.fetchAll(boardsCfg, opt('--boards')?.split(','), { keep });
      boardCounts = res.counts;
      boardNotes = res.notes || [];
      for (const [b, t] of Object.entries(res.timing || {})) addTime(b, t.unit, t.ms, t.units);
      errors.push(...res.errors);
      return res.jobs;
    });

const [results, siteJobs, boardJobs] = await Promise.all([atsRun, sitesRun, boardsRun]);

const all = [...results.flat(), ...siteJobs, ...boardJobs].filter((j) => j.title && j.url);
const dropped = {};
const droppedSamples = [];
const matched = [];
for (const job of all) {
  const verdict = titleOk(job.title);
  setLpa(job);
  if (verdict.ok) matched.push(job);
  else {
    dropped[verdict.reason] = (dropped[verdict.reason] || 0) + 1;
    if (verdict.reason !== 'title' && droppedSamples.length < 40) droppedSamples.push([verdict.reason, job]);
  }
}

// Dedup against what is already in the pipeline or the application tracker.
const pipeline = readTsv('pipeline');
const apps = readTsv('applications');
const known = new Set([...pipeline.map((r) => r.url), ...apps.map((r) => r.url)]);
// Job sites repost the same role (LinkedIn + Naukri + Indeed, or an ATS job we already have),
// so JobSpy results are also deduped on company + title + location.
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const keyOf = (j) => `${norm(j.company)}|${norm(j.title)}|${norm(j.location).split(' ')[0]}`;
const knownKeys = new Set(pipeline.map(keyOf));
const seenNow = new Set();
const fresh = matched.filter((j) => {
  const urls = [j.url, j.altUrl].filter(Boolean);
  if (urls.some((u) => known.has(u) || seenNow.has(u))) return false;
  if (j.source.startsWith('jobspy:') || j.source in boards.BOARDS) {
    const k = keyOf(j);
    if (knownKeys.has(k) || seenNow.has(k)) return false;
    seenNow.add(k);
  } else knownKeys.add(keyOf(j));
  urls.forEach((u) => seenNow.add(u));
  return true;
});

let id = nextId(pipeline);
const rows = fresh.map((j) => ({
  id: id++,
  found: today(),
  region: regionOf(j),
  company: j.company,
  title: j.title,
  location: j.location,
  workplace: j.workplace || '',
  lpa: j.lpa ?? '',
  salary: fmtSalary(j.salary),
  posted: (j.postedAt || '').slice(0, 10),
  url: j.url,
  source: j.source,
  status: 'new',
}));

if (!flag('--dry-run')) {
  appendTsv('pipeline', rows);
  // Descriptions the sources handed over (Job Sites: Indeed, Naukri, LinkedIn refuse plain fetches later): keep them
  // for fit scoring, so they are never fetched again. Also for jobs already in the pipeline that had none.
  for (const j of matched) if (j.description && !readJd(j.url)?.text) saveJd(j.url, j.description, 'scan');
  appendTsv('runs', [
    {
      time: new Date().toISOString(),
      companies: targets.length + (runSites ? (sitesCfg.searches || []).length : 0),
      errors: errors.length,
      found: all.length,
      matched: matched.length,
      new: rows.length,
      dropped: Object.entries(dropped).map(([k, v]) => `${k}=${v}`).join(' '),
    },
  ]);
}

// ---------- report ----------
const bySource = all.reduce((m, j) => ((m[j.source] = (m[j.source] || 0) + 1), m), {});
console.log(`\nProfile: ${profile}`);
console.log(`Scanned ${targets.length} companies${runSites ? ` + ${(sitesCfg.searches || []).length} Job Sites searches` : ''}${runBoards ? ` + ${Object.keys(boardCounts).length} boards` : ''}, ${all.length} jobs.`);
if (runBoards) console.log(`Boards: ${Object.entries(boardCounts).map(([k, v]) => `${k} ${v}`).join(', ') || 'none enabled'}`);
for (const n of boardNotes) console.log(`  ${n}`);
if (runSites) console.log(`Job Sites: ${Object.entries(siteCounts).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
console.log(`Time: ${Object.entries(timings).map(([k, v]) => `${k} ${v}`).join(', ')}`);
// "greenhouse 36 companies, 0.4s each" etc.: how long one unit of each source takes to answer.
const secs = (ms) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`;
console.log(`Time by source: ${Object.entries(bySourceTime).sort((a, b) => b[1].ms - a[1].ms).map(([k, t]) => `${k} ${t.units} ${t.units === 1 ? t.unit : t.unit === 'company' ? 'companies' : t.unit === 'search' ? 'searches' : `${t.unit}s`} ${secs(t.ms)} (${secs(t.ms / Math.max(1, t.units))} each)`).join(', ') || 'none'}`);
console.log(`By source: ${Object.entries(bySource).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
const byRegion = (list) => list.reduce((m, j) => ((m[regionOf(j)] = (m[regionOf(j)] || 0) + 1), m), { india: 0, world: 0 });
const mR = byRegion(matched);
const nR = byRegion(fresh);
console.log(`Region: India ${mR.india} matched / ${nR.india} new, rest of world ${mR.world} matched / ${nR.world} new (data/profiles/${profile}/pipeline-india.tsv, pipeline-world.tsv)`);
const matchedBy = matched.reduce((m, j) => ((m[j.source] = (m[j.source] || 0) + 1), m), {});
console.log(`Matched by source: ${Object.entries(matchedBy).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
console.log(`Matched ${matched.length}, new ${rows.length}${flag('--dry-run') ? ' (dry run, nothing written)' : ''}.`);
console.log(`Dropped by title: ${Object.entries(dropped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
console.log('Location, salary, age, fake-posting and description filters are applied on the dashboard (Jobs page, Hard filters).');
if (errors.length) {
  console.log(`\n${errors.length} source(s) failed:`);
  for (const e of errors) console.log(`  - ${e}`);
}
const show = flag('--dry-run') ? fresh.map((j) => ({ ...j, salary: fmtSalary(j.salary) })) : rows;
if (show.length) {
  console.log('\nNew matches:');
  for (const r of show) {
    const pay = r.lpa ? ` | ~${r.lpa} LPA` : '';
    console.log(`  ${r.id ? `#${r.id} ` : ''}${r.company} | ${r.title} | ${r.location}${pay}\n      ${r.url}`);
  }
}
if (flag('--why') && droppedSamples.length) {
  console.log('\nSample of dropped jobs (a negative title word):');
  for (const [reason, j] of droppedSamples) console.log(`  [${reason}] ${j.company} | ${j.title} | ${j.location}`);
}
console.log(`\nNext: \`npm run score -- --profile ${profile}\` to fit-score them, or \`npm run dashboard\`.`);
