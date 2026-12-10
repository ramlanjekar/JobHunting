// The dashboard's "Apply soft filtering": one fit-scoring run at a time, in the background, with its
// progress pushed to the page (event `score`) and logged to Activity. The scoring itself is src/lib/fit.mjs.
import { readTsv } from '../../src/lib/store.mjs';
import { loadProfile } from '../../src/lib/profile.mjs';
import { scoreJobs, fitScores, fitConfig, needsScore } from '../../src/lib/fit.mjs';
import { emit, log } from './state.mjs';

let S = { running: false, region: null, phase: '', done: 0, total: 0, scored: 0, failed: 0, noJd: 0, last: null };
let stopAsked = false;
let ctl = null; // AbortController of the running run: Stop kills its Claude calls
const REGION = { india: 'India', world: 'Rest of world' };

export const state = () => ({ ...S, model: fitConfig().model });
export function stop() {
  if (!S.running || stopAsked) return; // a second click while stopping does nothing
  stopAsked = true;
  ctl?.abort();
  S = { ...S, phase: 'stopping' };
  emit('score', state());
  log('you', 'Stopped fit scoring');
}

/** deps (tests): passed to scoreJobs. Resolves when the run is started; the run goes on in the background. */
export function start({ profile, region, ids }, deps = {}) {
  if (S.running) throw new Error(`Fit scoring is already running (${REGION[S.region]}, ${S.done}/${S.total})`);
  const want = new Set(ids);
  const have = fitScores(profile);
  const jobs = readTsv('pipeline').filter((r) => want.has(r.id) && needsScore(have[r.url], r.url));
  if (!jobs.length) return { started: false, count: 0, message: 'Every job shown here already has a score.' };
  const prof = loadProfile(profile); // a missing profile fails here, before anything is marked running
  const cfg = fitConfig();
  stopAsked = false;
  ctl = new AbortController();
  S = { running: true, region, phase: 'descriptions', done: 0, total: jobs.length, scored: 0, failed: 0, noJd: 0, last: S.last };
  emit('score', state());
  log('you', `Apply soft filtering: scoring ${jobs.length} ${REGION[region]} job${jobs.length === 1 ? '' : 's'} with ${cfg.model} (profile ${profile})`);
  scoreJobs(prof, jobs, {
    shouldStop: () => stopAsked,
    signal: ctl.signal,
    onProgress: (p) => {
      const more = (p.scored || 0) > (S.scored || 0); // a batch was saved: refresh the list so scores show now
      if (!stopAsked) { Object.assign(S, p); emit('score', state()); }
      if (more) emit('changed', { what: 'jobs' });
    },
    onError: (m) => log('claude', `Fit scoring: ${m}`),
    deps,
  }).then((r) => {
    const msg = `Fit scoring ${stopAsked ? 'stopped' : 'done'} (${REGION[region]}): ${r.scored} scored${r.failed ? `, ${r.failed} not scored (retry to fill them in)` : ''}${r.noJd ? `, ${r.noJd} without a description (scored from the title and details)` : ''}${r.errors.length ? `. Errors: ${r.errors.slice(0, 2).join(' | ')}` : ''}`;
    log('claude', msg);
    S = { ...S, running: false, phase: 'done', last: { at: new Date().toISOString(), region, message: msg } };
  }).catch((e) => {
    log('claude', `Fit scoring failed (${REGION[region]}): ${e.message.split('\n')[0]}`);
    S = { ...S, running: false, phase: 'error', last: { at: new Date().toISOString(), region, message: e.message } };
  }).finally(() => { emit('score', state()); emit('changed', { what: 'jobs' }); });
  return { started: true, count: jobs.length };
}
