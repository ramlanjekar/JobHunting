import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Point store.mjs at a temp data folder before anything imports it.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-soft-'));
process.env.JH_DATA = TMP;
const { readTsv, writeTsv, COLUMNS } = await import('../src/lib/store.mjs');
const { validateSoftFilters, loadSoftFilters } = await import('../src/lib/profile.mjs');
const { recordSoftCheck, STATES } = await import('../src/tracker.mjs');
const { appFor, softDecision } = await import('../dashboard/lib/soft.mjs');

const job = (id, url) => ({ id, found: '2026-12-01', region: 'india', company: `Co${id}`, title: 'AI Engineer', location: 'Pune', workplace: '', lpa: '', salary: '', posted: '', url, source: 'ashby', status: 'new' });
before(() => writeTsv('pipeline', [job('1', 'https://x/1'), job('2', 'https://x/2'), job('3', 'https://x/3')]));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('the example soft-filters.yml is valid and has the four rules', () => {
  const r = loadSoftFilters({ softFiltersPath: 'profiles/example/soft-filters.yml' });
  assert.equal(r.exists, true);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rules.map((x) => `${x.id}:${x.if_not_mentioned}`), ['visa:unclear', 'join_date:pass', 'degree:pass', 'ai_domain:unclear']);
});

test('shape validation: rules list, slug ids, rule text, verdicts; missing if_not_mentioned = unclear', () => {
  assert.deepEqual(validateSoftFilters(null), { rules: [], errors: [] });
  assert.match(validateSoftFilters({ rule: [] }).errors[0], /rules/);
  const r = validateSoftFilters({ rules: [{ id: 'Visa Rule', rule: 'x' }, { id: 'a', rule: '' }, { id: 'a', rule: 'y', if_not_mentioned: 'maybe' }, { id: 'b', rule: 'z' }] });
  assert.equal(r.errors.length, 4);
  assert.equal(r.rules.at(-1).if_not_mentioned, 'unclear');
  assert.equal(loadSoftFilters({ softFiltersPath: path.join(TMP, 'none.yml') }).exists, false);
});

test('applications.tsv written before the soft columns still loads', () => {
  const old = COLUMNS.applications.slice(0, -2);
  fs.writeFileSync(path.join(TMP, 'applications.tsv'), `${old.join('\t')}\n${['9', '2026-11-01', 'Old', 'ML Eng', 'Applied', '', '', 'https://old', '', '2026-11-01', '', '', ''].join('\t')}\n`);
  const [a] = readTsv('applications');
  assert.equal(a.company, 'Old');
  assert.equal(a.soft_check, '');
});

test('softcheck fail tracks the job as SoftFailed with reason, note and an activity entry', () => {
  assert.ok(STATES.includes('SoftFailed'));
  const { app } = recordSoftCheck('1', 'fail', 'visa: US work authorization required', { profile: 'p' });
  assert.equal(app.status, 'SoftFailed');
  assert.equal(app.soft_check, 'fail');
  assert.match(app.notes, /Soft filter failed: visa: US work authorization required/);
  assert.equal(readTsv('pipeline').find((r) => r.id === '1').status, 'tracked');
  const last = fs.readFileSync(path.join(TMP, 'activity.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).at(-1);
  assert.equal(last.who, 'claude');
  assert.match(last.text, /Soft check fail: Co1/);
});

test('softcheck pass / unclear -> Evaluated; a later pass clears SoftFailed; applied jobs keep their status', () => {
  assert.equal(recordSoftCheck('2', 'pass', '', { profile: 'p' }).app.status, 'Evaluated');
  const u = recordSoftCheck('3', 'unclear', 'visa: not mentioned', { profile: 'p' }).app;
  assert.deepEqual([u.status, u.soft_check], ['Evaluated', 'unclear']);
  const again = recordSoftCheck('1', 'pass', '', { profile: 'p' }).app;
  assert.equal(again.status, 'Evaluated');
  assert.equal(readTsv('applications').filter((a) => a.url === 'https://x/1').length, 1);
  const r = recordSoftCheck('9', 'fail', 'degree: PhD', { app: true });
  assert.equal(r.kept, true);
  assert.equal(r.app.status, 'Applied');
});

test('softcheck refuses bad input', () => {
  assert.throws(() => recordSoftCheck('2', 'maybe', 'x', { profile: 'p' }), /pass, fail or unclear/);
  assert.throws(() => recordSoftCheck('2', 'fail', '', { profile: 'p' }), /needs --reason/);
  assert.throws(() => recordSoftCheck('77', 'pass', '', { profile: 'p' }), /No pipeline job/);
});

test('queue gate: pass runs, fail never runs, unclear waits until accepted, none gets checked', () => {
  const apps = [{ url: 'u', profile: 'p', soft_check: 'unclear', soft_reason: 'visa: silent' }, { url: 'v', profile: '', soft_check: 'pass' }];
  assert.equal(appFor(apps, 'v', 'p').soft_check, 'pass');
  assert.equal(appFor(apps, 'w', 'p'), null);
  assert.deepEqual(softDecision({ soft_check: 'pass' }), { go: true });
  assert.equal(softDecision({ soft_check: 'fail', soft_reason: 'r' }, true).state, 'softfailed');
  assert.equal(softDecision(apps[0]).kind, 'unclear');
  assert.deepEqual(softDecision(apps[0], true), { go: true });
  assert.equal(softDecision(null).kind, 'missing');
  assert.equal(softDecision(null).state, 'check');
  assert.deepEqual(softDecision({ soft_check: '' }, true), { go: true }); // Apply anyway after the check could not run
});
