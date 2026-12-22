import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-triage-'));
const { titleGroups, buildTriagePrompt, parseTriage, capPicks, triageTitles } = await import('../src/lib/triage.mjs');

const job = (id, title) => ({ id: String(id), title, url: `https://x.example/${id}` });
const jobs = [
  ...Array.from({ length: 5 }, (_, i) => job(`p${i}`, 'PHP Developer')),
  job('p9', '  php   developer '), // same title, other spacing and case
  ...Array.from({ length: 3 }, (_, i) => job(`f${i}`, 'Full Stack Engineer')),
  ...Array.from({ length: 4 }, (_, i) => job(`s${i}`, 'Salesforce Architect')),
  job('b1', 'Backend Engineer'),
];

test('triage: distinct titles with counts, most jobs first, case and spacing merged', () => {
  const g = titleGroups(jobs);
  assert.deepEqual(g.map((x) => [x.n, x.title, x.count]), [[1, 'PHP Developer', 6], [2, 'Salesforce Architect', 4], [3, 'Full Stack Engineer', 3], [4, 'Backend Engineer', 1]]);
  const p = buildTriagePrompt({ facts: 'candidate: x', prefs: '', cv: 'cv' }, g, 10);
  assert.match(p, /1\. \[6\] PHP Developer\n2\. \[4\] Salesforce Architect/);
  assert.match(p, /at most 10 jobs/);
});

test('triage: parse keeps valid, unique title numbers in order', () => {
  assert.deepEqual(parseTriage('```json\n{"picks":[3,1,"4",1,99,0,2.5],"note":"ok"}\n```', 4), { picks: [3, 1, 4], note: 'ok' });
  assert.throws(() => parseTriage('no json', 4));
  assert.throws(() => parseTriage('{"note":"x"}', 4));
});

test('triage: code enforces the job limit in pick order, skipping a title that would overflow', () => {
  const g = titleGroups(jobs);
  const r = capPicks(g, [1, 2, 3, 4], 10); // 6 + 4 = 10, then 3 would overflow, then 1 would overflow
  assert.deepEqual(r.chosen.map((x) => x.title), ['PHP Developer', 'Salesforce Architect']);
  assert.equal(r.total, 10);
  const r2 = capPicks(g, [1, 3, 4], 10); // 6 + 3 + 1
  assert.equal(r2.total, 10);
});

test('triage: runs the model once, returns only jobs with picked titles; small lists skip it', async () => {
  let calls = 0;
  const run = async (prompt, opts) => { calls++; assert.equal(opts.effort, 'high'); return '{"picks":[1,3,4],"note":"PHP and full stack"}'; };
  const profile = { name: 't', candidate: {}, data: {}, cvPath: null };
  const t = await triageTitles(profile, jobs, { deps: { run, noSave: true, config: { max_jobs: 12, effort: 'high' } } });
  assert.equal(calls, 1);
  assert.equal(t.total, 10);
  assert.deepEqual(t.jobs.map((j) => j.id).sort(), ['b1', 'f0', 'f1', 'f2', 'p0', 'p1', 'p2', 'p3', 'p4', 'p9']);
  const small = await triageTitles(profile, jobs, { deps: { run, noSave: true, config: { max_jobs: 100 } } });
  assert.equal(calls, 1);
  assert.equal(small.jobs.length, jobs.length);
});
