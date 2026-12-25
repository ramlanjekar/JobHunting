#!/usr/bin/env node
// Job discovery for ONE person: read company job boards (ATS), Job Sites keyword searches (Indeed,
// Naukri, LinkedIn; powered by JobSpy) and job boards (Internshala, Wellfound, HN), and add the new jobs that pass
// the person's cheap rules (search.yml title, location, salary, age) to their own lists in data/profiles/<name>/.
// Cheapest first: what those rules reject is never saved, so nothing slower is spent on it. Then duplicates go, then
// missing descriptions are read, then closed postings are looked for. The filters that need a description run when the
// dashboard builds its lists (src/lib/hardfilters.mjs).
// Zero LLM tokens, zero logins.
//
// Settings: profiles/<name>/search/*.yml (what to search), config/scan-settings.yml + config/job-sites.yml
// (shared technical limits). See src/lib/settings.mjs.
//
//   npm run scan [-- --profile <name>]   # everything (the only profile is picked when there is one)
//   npm run scan -- --region india       # only jobs in India (or remote and open to India); world = everywhere else
//   npm run scan -- --source ats         # only company boards (also: sites, boards, all)
//   npm run scan -- --source boards --boards wellfound           # Internshala / HN / Wellfound
//   npm run scan -- --source sites --sites linkedin,glassdoor    # override the Job Sites sites
//   npm run scan -- --source descriptions  # find nothing new: only read missing descriptions
//   npm run scan -- --dry-run            # show matches, write nothing
//   npm run scan -- --company sarvam     # only companies whose name contains "sarvam"
//   npm run scan -- --why                # also list a sample of dropped jobs with the reason

import { PROVIDERS, detectProvider } from './providers/index.mjs';
import * as jobSites from './providers/job-sites.mjs';
import * as boards from './boards/index.mjs';
import { mapLimit, setHttpDefaults } from './lib/http.mjs';
import { buildTitleFilter, buildSalaryFilter, regionOf } from './lib/filters.mjs';
import { filtersOff, buildCheapFilter, active } from './lib/hardfilters.mjs';
import { finishJobs } from './lib/describe.mjs';
import { noteBoard } from './lib/closed.mjs';
import { readTsv, appendTsv, nextId, today, fmtSalary, useProfile } from './lib/store.mjs';
import { resolveProfileName } from './lib/profile.mjs';
import { searchConfig, companiesFor, jobSitesConfig, boardsConfig, scanSettings, searchRel } from './lib/settings.mjs';
import { saveJd, readJd } from './lib/jd.mjs';
import { parseRegion, narrowSources } from './lib/scan-region.mjs';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : null);

const profile = resolveProfileName(opt('--profile') || undefined);
useProfile(profile);
const limits = scanSettings();
setHttpDefaults(limits.http);

const search = searchConfig(profile);
const companies = companiesFor(profile);
let region = null;
try { region = parseRegion(opt('--region')); } catch (e) { console.error(e.message); process.exit(1); }
const { sites: sitesCfg, boards: boardsCfg, skipped: notRead } = narrowSources(region, jobSitesConfig(profile), boardsConfig(profile));
const only = opt('--company')?.toLowerCase();
// --company means "check this board", so it implies ATS only. "jobspy" is the old name of "sites".
const source = (opt('--source') || (only ? 'ats' : 'all')).replace(/^jobspy$/, 'sites');
if (!['ats', 'sites', 'boards', 'all', 'descriptions'].includes(source)) {
  console.error(`--source must be ats, sites, boards, all or descriptions (got ${source}).`);
  process.exit(1);
}
const runAts = source === 'ats' || source === 'all';
const runSites = (source === 'sites' && sitesCfg.searches.length > 0) || (source === 'all' && sitesCfg.enabled === true);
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
const setLpa = buildSalaryFilter(search.salary); // only for its side effect: it sets job.lpa (salary in LPA)
// The cheap rules, less the ones switched off (search.yml `filters_off`): the first one a pipeline row fails, or undefined.
const cheap = buildCheapFilter(search);
const off = filtersOff(search);
const failsCheap = (row) => active(cheap(row), off)[0];
const elsewhere = (j) => region && regionOf(j) !== region; // --region: a job of the other region is left for its own scan
const toRow = (j) => ({
  found: today(), region: regionOf(j), company: j.company, title: j.title, location: j.location || '', workplace: j.workplace || '',
  lpa: j.lpa ?? '', salary: fmtSalary(j.salary), posted: (j.postedAt || '').slice(0, 10), url: j.url, source: j.source, status: 'new',
});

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

const live = new Map(); // what each company's board lists right now: a known job missing from it may have closed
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
          const jobs = await PROVIDERS[p].fetchJobs(entry);
          noteBoard(live, jobs, entry);
          return jobs;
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
      // Boards with a slow step per job (AIHawk date lookups, Landed page reads) apply the cheap rules before it.
      // A salary the board has not handed over yet may still come with the job's page, so it decides nothing here.
      const keep = (j) => {
        setLpa(j);
        if (elsewhere(j)) return false;
        return titleOk(j.title).ok && !active(cheap(toRow(j)), off).some((d) => d.key !== 'salary' || j.lpa != null);
      };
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
const perReason = {};
const matched = [];
let otherRegion = 0;
for (const job of all) {
  if (elsewhere(job)) { otherRegion++; continue; }
  setLpa(job);
  const t = titleOk(job.title); // your keywords always count, also with the title rules switched off
  const fail = t.ok ? failsCheap(toRow(job)) : null;
  if (t.ok && !fail) { matched.push(job); continue; }
  const why = !t.ok ? t.reason : fail.key === 'title' ? 'title_rules' : fail.key;
  dropped[why] = (dropped[why] || 0) + 1;
  if (why !== 'title' && (perReason[why] = (perReason[why] || 0) + 1) <= 10) droppedSamples.push([fail?.why || 'title has a word you exclude', job]);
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
const rows = fresh.map((j) => ({ id: id++, ...toRow(j) }));

if (!flag('--dry-run')) {
  appendTsv('pipeline', rows);
  // Descriptions the sources handed over (Greenhouse, Lever, Ashby, Hacker News; Job Sites, which refuse plain fetches
  // later): keep them for fit scoring, so they are never fetched again. Also for jobs already in the pipeline that had none.
  for (const j of matched) if (j.description && !readJd(j.url)?.text) saveJd(j.url, j.description, 'scan');
  if (source !== 'descriptions') appendTsv('runs', [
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

// ---------- descriptions and closed postings, only for jobs still to decide on ----------
let after = null;
if (!flag('--dry-run')) {
  console.log(`${rows.length} new jobs saved. Reading the missing descriptions and checking for closed postings...`);
  const t0 = Date.now();
  try {
    const inScope = (r) => !only || String(r.company).toLowerCase().includes(only); // --company: only its jobs
    const open = readTsv('pipeline').filter((r) => r.status !== 'skipped' && inScope(r) && (!region || r.region === region) && !failsCheap(r));
    after = await finishJobs(open, { companies, live, settings: limits.descriptions, log: (l) => console.log(l) });
  } catch (e) { errors.push(`descriptions: ${e.message}`); }
  timings.descriptions = `${Math.round((Date.now() - t0) / 1000)}s`;
}

// ---------- report ----------
const bySource = all.reduce((m, j) => ((m[j.source] = (m[j.source] || 0) + 1), m), {});
console.log(`\nProfile: ${profile}`);
if (region) console.log(`Only ${region === 'india' ? 'India' : 'rest of world'}: ${otherRegion} jobs of the other region left out${notRead.length ? `; not read: ${notRead.join(', ')}` : ''}.`);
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
if (after) {
  const d = after.jd;
  console.log(`Descriptions: ${d.saved} of ${d.total} missing ones read${d.failed ? `, ${d.failed} could not be read` : ''}${d.left ? `, ${d.left} left for the next scan` : ''}${d.refused.length ? ` (refused for now: ${d.refused.join(', ')})` : ''}${d.scanOnly ? `, ${d.scanOnly} on sites that can't be read afterwards (LinkedIn, Indeed, Naukri)` : ''}`);
  console.log(`Closed postings: ${after.closed.closed} proven closed (${after.closed.newly} new, ${after.closed.reopened} open again), against the ${live.size} company boards read`);
}
console.log(`Not saved (rejected by your rules): ${Object.entries(dropped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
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
  console.log('\nSample of rejected jobs:');
  for (const [reason, j] of droppedSamples) console.log(`  [${reason}] ${j.company} | ${j.title} | ${j.location}`);
}
console.log(`\nNext: \`npm run score -- --profile ${profile}${region ? ` --region ${region}` : ''}\` to fit-score them, or \`npm run dashboard\`.`);
