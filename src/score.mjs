#!/usr/bin/env node
// Fit-score pipeline jobs from the terminal (the dashboard's "Apply soft filtering" does the same per panel).
//   npm run score -- [--profile p] [--region india|world] [--all] [--force] [--limit N] [--ids 1,2,3]
//                    [--triage | --no-triage | --triage-only]
// Default: jobs on the region's list (they pass the hard filters) with no score yet.
// --all: every job in the region, not only those on the list. --force: score again jobs that already have a score.
// Title triage (config/scoring.yml title_triage): for a region in its `regions` with more than max_jobs jobs, the
// model first picks the titles worth scoring (src/lib/triage.mjs). --triage forces it for any region, --no-triage
// skips it, --triage-only shows the picks and scores nothing. Settings: config/scoring.yml.
import { readTsv, useProfile } from './lib/store.mjs';
import { loadProfile, resolveProfileName } from './lib/profile.mjs';
import { scoreJobs, fitScores, fitConfig, needsScore } from './lib/fit.mjs';
import { triageTitles, triageConfig } from './lib/triage.mjs';
import { roleIndex, onePerRole, shareScores } from './lib/roles.mjs';
import { listJobs } from '../dashboard/lib/lists.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true; };
const name = resolveProfileName(typeof opt('profile') === 'string' ? opt('profile') : undefined);
useProfile(name);
const profile = loadProfile(name);
const region = opt('region') === 'us' ? 'world' : opt('region') || 'india';
const ids = opt('ids') ? String(opt('ids')).split(',') : null;
const force = !!opt('force');
const pipeline = readTsv('pipeline');
const roles = roleIndex(pipeline);
let jobs = listJobs(pipeline.filter((r) => r.status !== 'skipped'))
  .filter((j) => (ids ? ids.includes(j.id) : j.region === region && (opt('all') || j.listed)));
// The same role in several countries is scored once (--ids scores exactly the jobs named).
if (!ids) jobs = onePerRole(jobs, roles);

const tcfg = triageConfig();
const wantTriage = !ids && !opt('no-triage') && (opt('triage') || opt('triage-only') || (tcfg.regions.includes(region) && jobs.length > tcfg.max_jobs));
if (wantTriage) {
  console.log(`Title triage: ${jobs.length} ${region} jobs, asking ${tcfg.model}${tcfg.effort ? ` (effort ${tcfg.effort})` : ''} to pick titles for at most ${tcfg.max_jobs} jobs...`);
  const t = await triageTitles(profile, jobs, { region });
  console.log(`Picked ${t.chosen.length} of ${t.groups.length} titles = ${t.total} jobs.${t.note ? ` ${t.note}` : ''}`);
  if (t.over.length) console.log(`Picked but over the ${tcfg.max_jobs}-job limit: ${t.over.map((g) => `${g.title} (${g.count})`).join(', ')}`);
  console.log(t.chosen.map((g) => `  ${String(g.count).padStart(3)}  ${g.title}`).join('\n'));
  jobs = t.jobs;
  if (opt('triage-only')) process.exit(0);
}

const have = ids ? fitScores(name) : shareScores(fitScores(name), pipeline, roles);
if (!force) jobs = jobs.filter((j) => needsScore(have[j.url], j.url));
if (opt('limit')) jobs = jobs.slice(0, Number(opt('limit')));
const cfg = fitConfig();
console.log(`Scoring ${jobs.length} job(s) for ${name} with ${cfg.model}${cfg.effort ? ` (effort ${cfg.effort})` : ''}, ${cfg.batch_size} per batch.`);
let last = '';
const r = await scoreJobs(profile, jobs, {
  force,
  onProgress: (p) => { const l = `${p.phase}: ${p.done}/${p.total}${p.phase === 'scoring' ? `, ${p.scored} scored` : ''}`; if (l !== last) { console.log(l); last = l; } },
});
console.log(`Done: ${r.scored} scored, ${r.failed} failed, ${r.noJd} without a description.${r.errors.length ? ` Errors: ${r.errors.join(' | ')}` : ''}`);
