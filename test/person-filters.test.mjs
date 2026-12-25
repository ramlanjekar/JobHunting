import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-person-'));
const { personFacts } = await import('../src/lib/profile.mjs');
const { RULES } = await import('../src/lib/jd-rules.mjs');
const { buildHardFilter, resetVerdicts, HARD_KEYS } = await import('../src/lib/hardfilters.mjs');
const { readFilter, runCustom, checkFilter, quoted, helpers, MIN_KEEP, MIN_DROP } = await import('../src/lib/custom-filters.mjs');

const p = (candidate = {}, fit = {}, more = {}) => personFacts({ candidate, fit, ...more });
const drops = (rule, text, person, extra = {}) => RULES[rule]({ text, title: '', location: '', region: 'world', workplace: '', lang: 'english', ...extra }, person).drop;

test('facts: read from profile.yml, unknown stays unknown', () => {
  assert.deepEqual(p(), { years: null, joinNow: null, noticeDays: null, languages: [], countries: [], blocked: [] });
  assert.equal(p({ years_experience: '12.8' }).years, 12.8);
  assert.equal(p({ years_experience: 0 }).years, 0);
  assert.equal(p({ years_experience: 'fresher' }).years, null);
  assert.equal(p({ notice_period: '2 months' }).noticeDays, 60);
  assert.deepEqual([p({ notice_period: 'Immediate' }).joinNow, p({ notice_period: 'Immediate' }).noticeDays], [true, 0]);
  assert.equal(p({ notice_period: 'Immediate' }, { can_join_immediately: 'no' }).joinNow, false);
  assert.equal(p({}, { can_join_immediately: true }).joinNow, true);
  assert.doesNotThrow(() => personFacts(null));
});

test('years: the limit follows the person, and unknown years drop nothing', () => {
  const ask = (n) => `Requirements:\n${n}+ years of professional experience with Python is required.`;
  assert.equal(drops('experience', ask(5), p({ years_experience: 0 })), true);
  assert.equal(drops('experience', ask(5), p({ years_experience: 4 })), false);
  assert.equal(drops('experience', ask(8), p({ years_experience: 4 })), true);
  assert.equal(drops('experience', ask(12), p()), false);
  assert.equal(drops('experience', ask(5), null), true, 'no person: the defaults');
});

test('joining: someone who can join, or whose notice fits, keeps the job', () => {
  const only = 'Only immediate joiners will be considered.';
  const short = 'Notice period should not exceed 30 days.';
  assert.equal(drops('joiner', only, p({}, { can_join_immediately: 'yes' })), false);
  assert.equal(drops('joiner', only, p({ notice_period: '30 days' }, { can_join_immediately: 'no' })), true);
  assert.equal(drops('joiner', short, p({ notice_period: '30 days' }, { can_join_immediately: 'no' })), false);
  assert.equal(drops('joiner', short, p({ notice_period: '90 days' })), true);
  assert.equal(drops('joiner', only, p()), false);
});

test('language: a language the person works in keeps the job, any other still drops it', () => {
  const de = p({}, { languages: ['English', 'German (B2)'] });
  assert.equal(drops('language', 'Fluency in German (C1) is mandatory for this role.', de), false);
  assert.equal(drops('language', 'Fluent in French or German is required.', de), false);
  assert.equal(drops('language', 'Fluency in French is mandatory for this role.', de), true);
  assert.equal(drops('language', 'Wir suchen eine Entwicklerin.', de, { lang: 'german' }), false);
  assert.equal(drops('language', 'Nous cherchons un ingénieur.', de, { lang: 'french' }), true);
  assert.equal(drops('language', 'JLPT N2 or above.', p({}, { languages: ['Japanese'] })), false);
  assert.equal(drops('language', 'Fluency in German (C1) is mandatory for this role.', p()), true);
});

test('visa and remote rules: off for someone who can work abroad, on for India only', () => {
  const no = 'We do not offer visa sponsorship for this position.';
  assert.equal(drops('sponsorship', no, p({}, { countries: ['India'] })), true);
  assert.equal(drops('sponsorship', no, p({}, { countries: ['India', 'Germany'] })), false);
  assert.equal(drops('remote_only_abroad', 'We build apps.', p({}, { countries: ['USA'] }), { location: 'Remote (US)' }), false);
});

const row = (o = {}) => ({ id: '1', region: 'india', company: 'Acme', title: 'Engineer', location: 'Pune', url: `https://acme.example/${Math.random()}`, ...o });
const keys = (d) => d.map((x) => x.key);

test('blocked companies: whole words only', () => {
  const f = buildHardFilter({ location: { any: true } }, { person: p({}, {}, { blocklist: ['Meta'] }), text: () => '', hasText: () => false, closed: {} });
  assert.deepEqual(keys(f(row({ company: 'Meta Platforms' }))), ['blocked']);
  assert.deepEqual(keys(f(row({ company: 'Metaphor Labs' }))), []);
});

// ---------- a person's own filters ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-own-'));
const write = (key, body) => { const f = path.join(dir, `${key}.cjs`); fs.writeFileSync(f, body); return f; };
const good = (extra = '') => `module.exports = { key: 'nights', label: 'Night shift', hint: 'Night shifts', reviewed: true, ${extra}
  rule(job, person, h) { const s = h.units(h.clean(job.text)).find((x) => /night shift is mandatory/i.test(x)); return s ? { drop: true, why: 'night shift', evidence: s } : { drop: false }; } };`;

test('own filter: loads, runs with the helpers, and a changed file is read again', () => {
  const f = write('nights', good());
  const a = readFilter(f, HARD_KEYS);
  assert.equal(a.error, undefined);
  assert.deepEqual(runCustom(a.filter, { text: 'Night shift is mandatory.' }, null), { drop: true, why: 'night shift', evidence: 'Night shift is mandatory.' });
  write('nights', good().replace("'Night shift',", "'Nights',"));
  const b = readFilter(f, HARD_KEYS);
  assert.equal(b.filter.label, 'Nights');
  assert.notEqual(a.hash, b.hash);
});

test('own filter: a broken file, a taken name, a throw or a drop without evidence never drops a job', () => {
  assert.ok(readFilter(write('broken', 'module.exports = {'), []).error);
  assert.match(readFilter(write('salary', good()), HARD_KEYS).error, /key must be/);
  assert.match(readFilter(write('age', good().replace("key: 'nights'", "key: 'age'")), HARD_KEYS).error, /built-in/);
  assert.equal(runCustom({ rule: () => { throw new Error('x'); } }, {}, null).drop, false);
  assert.equal(runCustom({ label: 'l', rule: () => ({ drop: true, why: 'w' }) }, {}, null).drop, false);
});

test('own filter: used on the list with its evidence, and its verdicts are not mixed with another person\'s', () => {
  resetVerdicts();
  const custom = [readFilter(write('nights', good()), HARD_KEYS)];
  const deps = { text: () => 'The night shift is mandatory here.', hasText: () => true, closed: {} };
  const r = row();
  const search = { location: { any: true } };
  assert.deepEqual(keys(buildHardFilter(search, { ...deps, profile: 'a', custom })(r)), ['nights']);
  assert.deepEqual(keys(buildHardFilter(search, { ...deps, profile: 'b' })(r)), []);
  assert.deepEqual(keys(buildHardFilter(search, { ...deps, profile: 'a' })(r)), [], 'filter removed');
});

test('check: wants enough cases, no wrong drop, and evidence quoted from the posting', () => {
  const f = readFilter(write('nights', good()), []).filter;
  const keep = Array.from({ length: MIN_KEEP }, (_, i) => ({ text: `Day shift ${i}` }));
  const drop = Array.from({ length: MIN_DROP }, () => ({ text: 'The <b>night shift</b> is mandatory.' }));
  assert.deepEqual(checkFilter(f, { keep, drop }).problems, []);
  assert.match(checkFilter(f, { keep: [], drop }).problems[0], /"keep" cases/);
  assert.match(checkFilter(f, { keep: [...keep, drop[0]], drop }).problems[0], /WRONGLY DROPPED/);
  const vague = { ...f, rule: (j) => (/mandatory/.test(j.text) ? { drop: true, why: 'x', evidence: 'mentions nights' } : null) };
  assert.match(checkFilter(vague, { keep, drop }).problems[0], /not a quote/);
  assert.equal(checkFilter(f, { keep, drop }, [{ text: 'night shift is mandatory', title: 'T' }]).dropped.length, 1);
  assert.equal(quoted({ text: 'A &amp; B\nfoo' }, 'A & B ... foo'), true);
  assert.equal(typeof helpers.minYearsIn, 'function');
});
