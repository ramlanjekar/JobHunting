// A person's own hard filters: profiles/<name>/filters/<key>.cjs, one small file per filter, with its test postings
// beside it in <key>.cases.json. The built-in filters are in hardfilters.mjs and jd-rules.mjs.
//
//   module.exports = {
//     key: 'unpaid',                 // same as the file name; a-z, 0-9, _
//     label: 'Unpaid work',          // the switch on the dashboard
//     hint: 'Drops ... Keeps ...',   // its tooltip, in plain words
//     reviewed: false,               // only a reviewed filter is used; the second agent sets this to true
//     rule(job, person, h) { return { drop: true, why: '...', evidence: 'the sentence from the posting' }; },
//   };
//
// job: { text, title, company, location, workplace, region, lang, lpa, posted, url }, text '' when there is no description.
// person: personFacts(profile.yml). h: { clean, units, SOFT, NEGATED, minYearsIn } from jd-rules.mjs.
//
// They run only on the dashboard, on saved jobs, never in the scan: a dropped job stays under "Filtered out" with its
// evidence and comes back when the filter is switched off. A filter that is broken, throws, or drops a job without
// evidence keeps the job.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { PROFILES } from './profile.mjs';
import { clean, units, SOFT, NEGATED, minYearsIn } from './jd-rules.mjs';

const require = createRequire(import.meta.url);
export const helpers = { clean, units, SOFT, NEGATED, minYearsIn };
export const KEY_RE = /^[a-z][a-z0-9_]{1,30}$/;
export const filtersDir = (profile) => path.join(PROFILES, profile, 'filters');

/** One filter file: { key, file, filter, hash } or { key, file, error }. A changed file is read again. */
export function readFilter(file, reserved = []) {
  const key = path.basename(file, '.cjs');
  try {
    const hash = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
    delete require.cache[require.resolve(file)];
    const f = require(file);
    if (!KEY_RE.test(key) || f?.key !== key) throw new Error(`key must be "${key}", like the file name (a-z, 0-9, _)`);
    if (reserved.includes(key)) throw new Error(`"${key}" is the name of a built-in filter`);
    if (typeof f.rule !== 'function' || !f.label || !f.hint) throw new Error('needs label, hint and rule(job, person, h)');
    return { key, file, filter: f, hash };
  } catch (e) { return { key, file, error: String(e.message).split('\n')[0] }; }
}

/** Every filter file of a person, broken and unreviewed ones too. */
export function listCustom(profile, reserved = []) {
  const dir = profile && filtersDir(profile);
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.cjs')).sort().map((f) => readFilter(path.join(dir, f), reserved));
}

/** Run one filter on one job: { drop, why, evidence }. Never throws; `error` says what went wrong. */
export function runCustom(filter, job, person) {
  try {
    const r = filter.rule(job, person, helpers);
    if (!r?.drop) return { drop: false };
    const evidence = String(r.evidence || '').replace(/\s+/g, ' ').trim();
    if (!evidence) return { drop: false, error: 'dropped a job without evidence' };
    return { drop: true, why: String(r.why || filter.label), evidence };
  } catch (e) { return { drop: false, error: e.message }; }
}

// ---------- the check a filter must pass before it is used (npm run filter -- check) ----------
export const MIN_KEEP = 20;
export const MIN_DROP = 8;
const SLOW_MS = 100; // one posting; slower means a pattern that backtracks
const flat = (s) => clean(s).replace(/\s+/g, ' ').toLowerCase();
const jobOf = (x) => ({ title: '', company: '', location: '', workplace: '', region: 'india', lang: 'english', lpa: null, posted: '', url: 'https://example.com/job', ...x, text: x.text || '' });

/** Evidence must be words of the posting itself, not a summary: it is what the person reads to judge the drop. */
export function quoted(job, evidence) {
  const parts = flat(evidence).split(/\s*(?:\.\.\.|…)\s*/).filter(Boolean);
  const where = [job.text, job.title, job.company, job.location].map(flat);
  return parts.length > 0 && parts.every((p) => where.some((w) => w.includes(p)));
}

/**
 * Test a filter on its own cases and on real saved postings: { problems: [...], keep, drop, real, dropped: [{ job, why, evidence }] }.
 * cases: { keep: [{ text, title, why, ... }], drop: [...] }. No problems = it may be used.
 */
export function checkFilter(filter, cases, jobs = [], person = null) {
  const problems = [];
  const keep = Array.isArray(cases?.keep) ? cases.keep : [];
  const drop = Array.isArray(cases?.drop) ? cases.drop : [];
  if (keep.length < MIN_KEEP) problems.push(`only ${keep.length} "keep" cases, at least ${MIN_KEEP} needed`);
  if (drop.length < MIN_DROP) problems.push(`only ${drop.length} "drop" cases, at least ${MIN_DROP} needed`);
  const name = (j) => `${j.title || '(no title)'}: ${j.text}`.replace(/\s+/g, ' ').slice(0, 160);
  const run = (job, what) => {
    const t0 = performance.now();
    const r = runCustom(filter, { ...job }, person);
    let ms = performance.now() - t0;
    // Timed again before it counts: one slow run can be the computer, not the filter.
    if (ms > SLOW_MS) { const t1 = performance.now(); runCustom(filter, { ...job }, person); ms = Math.min(ms, performance.now() - t1); }
    if (ms > SLOW_MS) problems.push(`slow (${Math.round(ms)} ms) on ${what}: ${name(job)}`);
    if (r.error) problems.push(`error on ${what}: ${r.error}: ${name(job)}`);
    if (r.drop && !quoted(job, r.evidence)) problems.push(`evidence is not a quote from ${what}: "${r.evidence.slice(0, 120)}"`);
    return r;
  };
  for (const x of keep) { const j = jobOf(x); const r = run(j, 'a keep case'); if (r.drop) problems.push(`WRONGLY DROPPED: ${name(j)}  [${r.why}]`); }
  for (const x of drop) { const j = jobOf(x); if (!run(j, 'a drop case').drop) problems.push(`missed: ${name(j)}`); }
  const dropped = [];
  for (const job of jobs) { const r = run(job, 'a saved posting'); if (r.drop) dropped.push({ job, why: r.why, evidence: r.evidence }); }
  return { problems, keep: keep.length, drop: drop.length, real: jobs.length, dropped };
}
