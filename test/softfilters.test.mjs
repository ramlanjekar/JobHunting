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

