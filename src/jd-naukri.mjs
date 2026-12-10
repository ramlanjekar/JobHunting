#!/usr/bin/env node
// Save descriptions for Naukri jobs in the pipeline (JobSpy gives none; Naukri refuses plain fetches).
// Opens each posting, one at a time, in a visible signed-out browser window (src/lib/naukri-jd.mjs).
//   npm run jd:naukri -- [--limit N] [--ids 1,2,3] [--region india|world] [--profile p] [--delay 5000] [--again]
// --again: fetch again even when a description or a recent miss is saved (with --ids, to redo a few).
// Default: every Naukri job without a description, newest first, at most 60 per run.
// Jobs already scored without a description are re-scored by the next "Apply soft filtering" / npm run score.
import { readTsv, useProfile } from './lib/store.mjs';
import { resolveProfileName } from './lib/profile.mjs';
import { fetchNaukriJds, needsNaukriJd, isNaukri } from './lib/naukri-jd.mjs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true; };
const ids = opt('ids') ? new Set(String(opt('ids')).split(',')) : null;
useProfile(resolveProfileName(typeof opt('profile') === 'string' ? opt('profile') : undefined));
const region = opt('region') === 'us' ? 'world' : opt('region');
const limit = Number(opt('limit')) || 60;
const again = !!opt('again');

const jobs = readTsv('pipeline')
  .filter((j) => j.status !== 'skipped' && (ids ? ids.has(j.id) : !region || j.region === region))
  .filter((j) => (again ? isNaukri(j) : needsNaukriJd(j)))
  .sort((a, b) => Number(b.id) - Number(a.id))
  .slice(0, limit);

if (!jobs.length) { console.log('No Naukri jobs need a description.'); process.exit(0); }
console.log(`Opening ${jobs.length} Naukri posting(s) in a browser window, one at a time. Leave the window alone until it closes.`);
const r = await fetchNaukriJds(jobs, {
  delayMs: Number(opt('delay')) || 5000,
  force: again,
  onProgress: (p) => console.log(`  ${p.done}/${p.total}  ${p.last}`),
});
console.log(`Done: ${r.saved} saved, ${r.failed} without a description.${r.stopped ? ` ${r.stopped}` : ''}`);
