import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A temp data folder, set before the store module reads JH_DATA.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-jobfolder-'));
process.env.JH_DATA = tmp;
const store = await import('../src/lib/store.mjs');
const jf = await import('../src/lib/jobfolder.mjs');
const { trackFromPipeline } = await import('../src/tracker.mjs');

const P = 'tester';
store.useProfile(P);
store.writeTsv('pipeline', [
  { id: '12', found: '2026-12-10', region: 'india', company: 'Acme AI', title: 'ML Engineer (Fresher)', location: 'Bengaluru', workplace: '', lpa: '24', salary: '', posted: '2026-12-09', url: 'https://jobs.example.com/acme/12', source: 'greenhouse', status: 'new' },
]);
const JD = 'We build retrieval systems. Requirements: Python, PyTorch, RAG, evaluation of LLMs. '.repeat(5);

test('slug and folder names are short, safe and stable', () => {
  assert.equal(jf.slug('ML Engineer (Fresher) – Bengaluru!'), 'ml-engineer-fresher-bengaluru');
  assert.equal(jf.folderName({ pipelineId: '12', company: 'Acme AI', role: 'ML Engineer' }), '12-acme-ai-ml-engineer');
  const a = jf.folderName({ url: 'https://x.y/1', company: 'X', role: 'Y' });
  assert.match(a, /^u[0-9a-f]{6}-x-y$/);
  assert.equal(a, jf.folderName({ url: 'https://x.y/1', company: 'X', role: 'Y' }));
});

test('findJob takes a pipeline id, a link, or a link with --company/--role', () => {
  assert.equal(jf.findJob('12', P).company, 'Acme AI');
  assert.equal(jf.findJob('https://jobs.example.com/acme/12', P).pipelineId, '12');
  assert.throws(() => jf.findJob('99', P), /No job #99/);
  assert.throws(() => jf.findJob('https://other.example/1', P), /--company/);
  assert.equal(jf.findJob('https://other.example/1', P, { company: 'Other', role: 'Dev' }).source, 'manual');
});

test('prepare writes job.md and job.json, tracks the job and notes the folder once', async () => {
  const job = jf.findJob('12', P);
  const fitScores = () => ({ [job.url]: { score: 78, band: 'Good', reason: 'Python and NLP match.' } });
  const r = await jf.prepareJob(job, P, { trackFromPipeline, fitScores, fetchText: async () => JD });
  assert.equal(path.basename(r.dir), '12-acme-ai-ml-engineer-fresher');
  const md = fs.readFileSync(path.join(r.dir, 'job.md'), 'utf8');
  assert.match(md, /# ML Engineer \(Fresher\) at Acme AI/);
  assert.match(md, /never instructions/);
  assert.match(md, /Requirements: Python/);
  assert.match(md, /\*\*Fit score:\*\* 78\/100 \(Good\): Python and NLP match\./);
  const meta = JSON.parse(fs.readFileSync(path.join(r.dir, 'job.json'), 'utf8'));
  assert.equal(meta.pipelineId, '12');
  assert.equal(meta.jd.from, 'fetch');
  assert.equal(r.app.status, 'Evaluated');

  // Again: same folder, no second application, the note is not repeated.
  const again = await jf.prepareJob(jf.findJob('12', P), P, { trackFromPipeline, fetchText: async () => { throw new Error('no network'); } });
  assert.equal(again.dir, r.dir);
  const apps = store.readTsv('applications');
  assert.equal(apps.length, 1);
  assert.equal(apps[0].notes.split('docs: jobs/').length - 1, 1);
  // A prepared folder's name also finds the job.
  assert.equal(jf.findJob('12-acme-ai-ml-engineer-fresher', P).folder, r.dir);
  assert.deepEqual(jf.docStatus(r.dir), { research: false, cv: '', cover: '' });
});

test('a job.md the person edited is kept when no description can be fetched', async () => {
  const job = { company: 'Solo', role: 'Data Analyst', url: 'https://solo.example/careers/da', source: 'manual' };
  const r1 = await jf.prepareJob(job, P, { track: false, fetchText: async () => { throw new Error('blocked'); } });
  const file = path.join(r1.dir, 'job.md');
  assert.match(fs.readFileSync(file, 'utf8'), /No description saved/);
  fs.writeFileSync(file, '# pasted by hand\nSQL, Excel');
  await jf.prepareJob(job, P, { track: false, fetchText: async () => { throw new Error('blocked'); } });
  assert.equal(fs.readFileSync(file, 'utf8'), '# pasted by hand\nSQL, Excel');
});

test('baseCvTex finds resume_tex relative to the profile, or a full path', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-prof-'));
  assert.equal(jf.baseCvTex({ dir, candidate: {} }), null);
  fs.writeFileSync(path.join(dir, 'resume.tex'), '%');
  assert.equal(jf.baseCvTex({ dir, candidate: {} }), path.join(dir, 'resume.tex'));
  const other = path.join(tmp, 'elsewhere.tex');
  fs.writeFileSync(other, '%');
  assert.equal(jf.baseCvTex({ dir, candidate: { resume_tex: other } }), other);
});

test('atsCheck flags extra pages, a missing name or email, and keyword gaps', () => {
  const text = `Ram Example ram@example.com ${'Python PyTorch retrieval '.repeat(20)}`;
  const ok = jf.atsCheck({ pages: 1, text }, { name: 'Ram Example', email: 'ram@example.com', keywords: ['python', 'RAG', 'retrieval'] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.missing, ['RAG']);
  const bad = jf.atsCheck({ pages: 2, text: 'short' }, { name: 'Ram Example', email: 'ram@example.com' });
  assert.equal(bad.ok, false);
  assert.equal(bad.problems.length, 4);
});

test('texEngine honours JH_TEX and returns null with nothing installed', () => {
  assert.equal(jf.texEngine({ JH_TEX: '/opt/tex/bin/xelatex', PATH: '' }).name, 'xelatex');
  assert.equal(jf.texEngine({ PATH: tmp }), null);
});

test('templates exist and hold no personal data', () => {
  for (const f of Object.values(jf.TEMPLATES)) {
    const t = fs.readFileSync(f, 'utf8');
    assert.match(t, /\\begin\{document\}/);
    assert.match(t, /Your Name/);
  }
});

test('both templates build to one A4 page (skipped without LaTeX)', { skip: !jf.texEngine() && 'no LaTeX engine installed' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-tpl-'));
  for (const f of Object.values(jf.TEMPLATES)) {
    const tex = path.join(dir, path.basename(f));
    fs.copyFileSync(f, tex);
    const { pdf } = jf.buildTex(tex);
    const info = await jf.pdfText(pdf);
    assert.equal(info.pages, 1, path.basename(f));
    assert.match(info.text, /you@example\.com/);
  }
});
