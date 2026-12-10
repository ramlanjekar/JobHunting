#!/usr/bin/env node
// Fit-score pipeline jobs from the terminal (the dashboard's "Apply soft filtering" does the same per panel).
//   npm run score -- [--profile p] [--region india|world] [--all] [--limit N] [--ids 1,2,3]
// Default: jobs in the region's Basic list (after the hard filters in config/lists.yml) with no score yet.
// --all: every job in the region, not only the Basic list. Settings: config/scoring.yml.
import { readTsv, useProfile } from './lib/store.mjs';
import { loadProfile, resolveProfileName } from './lib/profile.mjs';
import { scoreJobs, fitScores, fitConfig, needsScore } from './lib/fit.mjs';
import { loadLists, enrich, classify } from '../dashboard/lib/lists.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true; };
const name = resolveProfileName(typeof opt('profile') === 'string' ? opt('profile') : undefined);
useProfile(name);
const profile = loadProfile(name);
const region = opt('region') === 'us' ? 'world' : opt('region') || 'india';
const ids = opt('ids') ? String(opt('ids')).split(',') : null;
let jobs = classify(readTsv('pipeline').filter((r) => r.status !== 'skipped').map((r) => enrich(r)), loadLists())
  .filter((j) => (ids ? ids.includes(j.id) : j.region === region && (opt('all') || j.inBasic)));
const have = fitScores(name);
jobs = jobs.filter((j) => needsScore(have[j.url], j.url));
if (opt('limit')) jobs = jobs.slice(0, Number(opt('limit')));
const cfg = fitConfig();
console.log(`Scoring ${jobs.length} job(s) for ${name} with ${cfg.model}${cfg.effort ? ` (effort ${cfg.effort})` : ''}, ${cfg.batch_size} per batch.`);
let last = '';
const r = await scoreJobs(profile, jobs, {
  onProgress: (p) => { const l = `${p.phase}: ${p.done}/${p.total}${p.phase === 'scoring' ? `, ${p.scored} scored` : ''}`; if (l !== last) { console.log(l); last = l; } },
});
console.log(`Done: ${r.scored} scored, ${r.failed} failed, ${r.noJd} without a description.${r.errors.length ? ` Errors: ${r.errors.join(' | ')}` : ''}`);
