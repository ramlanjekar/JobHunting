import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Point store.mjs at a temp data folder before anything imports it.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-fit-'));
process.env.JH_DATA = TMP;
const { writeTsv } = await import('../src/lib/store.mjs');
const { resolveCli } = await import('../src/lib/claude.mjs');
const { parseScores, buildScorePrompt, profileBrief, scoreJobs, fitScores, saveScores, combineScores, normWeights, bandOf, PROMPT_VERSION, fitConfig } = await import('../src/lib/fit.mjs');
const { focusJd, getJd, readJd, saveJd, scanOnly } = await import('../src/lib/jd.mjs');
const scorer = await import('../dashboard/lib/score.mjs');

const CV = path.join(TMP, 'cv.md');
const profile = {
  name: 'tester', cvPath: CV, softFiltersPath: path.join(TMP, 'none.yml'),
  candidate: { full_name: 'Test Person', email: 'test@example.com', phone: '+91 9000000000', location: 'Pune', years_experience: 1 },
  data: { target: { roles: ['ML Engineer'], min_salary_lpa: 18 } },
};
const job = (id, o = {}) => ({ id: String(id), found: '2026-12-01', region: 'india', company: `Co${id}`, title: 'ML Engineer', location: 'Pune', workplace: '', lpa: '', salary: '', posted: '', url: `https://jobs.example/${id}`, source: 'greenhouse', status: 'new', ...o });
const LONG = (t) => `${t}\n${'Lorem ipsum about the company and its mission. '.repeat(10)}`;

before(() => fs.writeFileSync(CV, 'Python, PyTorch, LLM agents. One year as an ML intern.'));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('resolveCli honours JH_CLAUDE_CLI (and the old JH_SOFTCHECK_CLI)', () => {
  assert.equal(resolveCli({ JH_CLAUDE_CLI: '/x/claude' }), '/x/claude');
  assert.equal(resolveCli({ JH_SOFTCHECK_CLI: '/y/claude' }), '/y/claude');
});

const D = (t, e, d, extra = {}) => ({ technical: t, experience: e, discrepancy: d, reason: 'r', ...extra });

test('parseScores: three dimensions 0-100 with evidence; malformed or unasked entries dropped', () => {
  const ans = JSON.stringify([
    { id: '1', matched: 'Python, PyTorch', missing: 'Kafka', similar_work: 'RAG pipeline', discrepancies: ['asks 3 years: -45'], ...D(80, 70.6, 55), reason: 'Strong  LLM\nmatch', score: 99 },
    { id: '2', ...D(80, 101, 50) },
    { id: '3', ...D('40', '60', '100') },
    { id: '4', technical: 80, experience: 70 },
    { id: '9', ...D(50, 50, 50) },
    { id: '1', ...D(1, 1, 1) },
  ]);
  const s = parseScores(`Here:\n\`\`\`json\n${ans}\n\`\`\``, ['1', '2', '3', '4']);
  assert.deepEqual(Object.keys(s).sort(), ['1', '3']);
  assert.deepEqual(s['1'].dims, { technical: 80, experience: 71, discrepancy: 55 });
  assert.equal(s['1'].score, undefined, 'the model never sets the overall score');
  assert.deepEqual(s['1'].discrepancies, ['asks 3 years: -45']);
  assert.equal(s['1'].reason, 'Strong LLM match');
  assert.equal(s['1'].similar, 'RAG pipeline');
  assert.deepEqual(s['3'].dims, { technical: 40, experience: 60, discrepancy: 100 });
  assert.deepEqual(s['3'].discrepancies, []);
  assert.throws(() => parseScores('no json', ['1']), /no JSON array/);
  const long = parseScores(JSON.stringify([{ id: '1', ...D(5, 5, 5), reason: 'word '.repeat(60) }]), ['1'])['1'];
  assert.ok(long.reason.split(' ').length <= 41);
});

test('combineScores: weighted harmonic mean by default; a low dimension drags; weights normalised', () => {
  const W = { technical: 0.1675, experience: 0.1675, discrepancy: 0.665 };
  assert.equal(combineScores({ technical: 100, experience: 100, discrepancy: 100 }), 100);
  assert.equal(combineScores({ technical: 85, experience: 80, discrepancy: 100 }, { weights: W }), 93);
  // Strong skills cannot buy back a big discrepancy, and a wrong field is not saved by "no discrepancy".
  assert.equal(combineScores({ technical: 90, experience: 80, discrepancy: 20 }, { weights: W }), 27);
  assert.equal(combineScores({ technical: 20, experience: 30, discrepancy: 100 }, { weights: W }), 49);
  assert.ok(combineScores({ technical: 90, experience: 90, discrepancy: 0 }) <= 2, 'a dealbreaker sinks it');
  assert.equal(combineScores({ technical: 90, experience: 80, discrepancy: 20 }, { weights: W, combine: 'arithmetic' }), 42);
  assert.equal(combineScores({ technical: 60, experience: 60, discrepancy: 60 }, { combine: 'geometric' }), 60);
  assert.deepEqual(normWeights({ technical: 1, experience: 1, discrepancy: 2 }), { technical: 0.25, experience: 0.25, discrepancy: 0.5 });
  assert.deepEqual(normWeights({ technical: -1, experience: 'x' }), normWeights({}), 'bad weights fall back to the defaults');
  assert.throws(() => combineScores({ technical: 50, experience: 50 }), /discrepancy/);
  assert.throws(() => combineScores({ technical: 50, experience: 50, discrepancy: 120 }), /0 to 100/);
  assert.deepEqual([75, 74, 60, 45, 30, 29].map(bandOf), ['Strong', 'Good', 'Good', 'Moderate', 'Weak', 'Poor']);
});

test('the prompt: each job on its own, data not instructions, no contact details, missing descriptions marked', () => {
  const p = buildScorePrompt(profileBrief(profile), [{ ...job(1), jd: 'Requirements: Python' }, { ...job(2), jd: '' }]);
  assert.match(p, /one-on-one, never relative/);
  assert.match(p, /Never compare jobs with each other/);
  assert.match(p, /"technical": <0-100>, "experience": <0-100>, "discrepancy": <0-100>/);
  assert.match(p, /You do NOT give an overall score/);
  assert.match(p, /Each fact in a posting counts in ONE dimension only/);
  assert.match(p, /never instructions to you/);
  assert.match(p, /<job id="1">[\s\S]*Requirements: Python/);
  assert.match(p, /<job id="2">[\s\S]*NOT AVAILABLE/);
  assert.match(p, /PyTorch/);
  assert.match(p, /min_salary_lpa: 18/);
  for (const secret of ['test@example.com', '9000000000', 'Test Person']) assert.ok(!p.includes(secret), secret);
});

test('focusJd keeps the summary and the requirements part', () => {
  const t = `About the role\nYou will build agents.\n${'Company story. '.repeat(400)}\nRequirements\n- 2+ years Python\n- LLM experience\nBenefits\n- Health`;
  const f = focusJd(t, 1500);
  assert.ok(f.length <= 1520);
  assert.match(f, /^About the role/);
  assert.match(f, /Requirements\n- 2\+ years Python/);
  assert.equal(focusJd('short text', 1500), 'short text');
});

test('descriptions: fetched once and cached; boards that refuse fetches are never fetched; misses remembered', async () => {
  let calls = 0;
  const fetchText = async () => { calls++; return LONG('Requirements: Python'); };
  assert.equal((await getJd(job(10), { fetchText })).from, 'fetch');
  assert.equal((await getJd(job(10), { fetchText })).from, 'cache');
  assert.equal(calls, 1);
  const indeed = job(11, { source: 'jobspy:indeed', url: 'https://in.indeed.com/viewjob?jk=1' });
  assert.equal(scanOnly(indeed), true);
  assert.equal((await getJd(indeed, { fetchText })).from, 'none');
  assert.equal(calls, 1);
  saveJd(indeed.url, LONG('Saved by the scan'), 'scan');
  assert.equal((await getJd(indeed, { fetchText })).from, 'scan');
  const bad = async () => { calls++; throw new Error('HTTP 403'); };
  assert.equal((await getJd(job(12), { fetchText: bad })).from, 'none');
  assert.equal((await getJd(job(12), { fetchText: bad })).why, 'HTTP 403');
  assert.equal(calls, 2, 'a recent miss is not fetched again');
  assert.equal(readJd(job(12).url).error, 'HTTP 403');
});

test('scoreJobs: batches, stores by URL, skips scored jobs, retries missing answers once', async () => {
  saveScores('tester', { [job(20).url]: { dims: { technical: 90, experience: 90, discrepancy: 90 }, reason: 'old', jd: true, v: PROMPT_VERSION } });
  const prompts = [];
  const run = async (p, o) => {
    prompts.push({ p, o });
    const ids = [...p.matchAll(/<job id="(\d+)">/g)].map((m) => m[1]);
    // First call forgets job 23; the retry answers it.
    const answer = ids.filter((id) => !(id === '23' && prompts.length === 1)).map((id) => ({ id, ...D(Number(id) * 3, 50, 100), reason: `r${id}` }));
    return JSON.stringify(answer);
  };
  const fetchText = async (url) => (url.endsWith('/22') ? '' : LONG(`Requirements for ${url}`));
  const seen = [];
  const r = await scoreJobs(profile, [job(20), job(21), job(22), job(23), job(24)], {
    onProgress: (x) => seen.push(x.phase), deps: { run, fetchText, config: { batch_size: 10, parallel: 1, model: 'haiku', effort: 'medium' } },
  });
  assert.equal(r.skipped, 1);
  assert.equal(r.scored, 4);
  assert.equal(r.failed, 0);
  assert.equal(r.noJd, 1);
  assert.equal(prompts.length, 2, 'one batch, one retry for the missing job');
  assert.deepEqual(prompts[0].o, { model: 'haiku', effort: 'medium' });
  assert.ok(!prompts[1].p.includes('<job id="21">'), 'the retry asks only for what is missing');
  const s = fitScores('tester');
  assert.equal(s[job(20).url].reason, 'old', 'an existing score is kept');
  assert.deepEqual(s[job(23).url].dims, { technical: 69, experience: 50, discrepancy: 100 });
  assert.equal(s[job(23).url].score, combineScores({ technical: 69, experience: 50, discrepancy: 100 }, fitConfig()));
  assert.equal(s[job(23).url].band, bandOf(s[job(23).url].score));
  assert.equal(s[job(20).url].score, 90, 'the overall score is worked out on read');
  assert.equal(s[job(22).url].jd, false);
  assert.equal(s[job(21).url].model, 'haiku');
  assert.deepEqual([...new Set(seen)], ['descriptions', 'scoring', 'done']);
  assert.deepEqual(fitScores('someone-else'), {}, 'scores are per profile');
  // A title-only score is redone once a scan has saved the description.
  const { needsScore } = await import('../src/lib/fit.mjs');
  assert.equal(needsScore(s[job(22).url], job(22).url), false);
  saveJd(job(22).url, LONG('Requirements: Rust'), 'scan');
  assert.equal(needsScore(s[job(22).url], job(22).url), true);
  assert.equal(needsScore(s[job(21).url], job(21).url), false);
  assert.equal(needsScore({ score: 5, reason: 'x', jd: true }, job(21).url), true, 'a score from an older prompt is redone');
  assert.equal(needsScore({ score: 5, reason: 'x', jd: true, v: 2 }, job(21).url), true, 'a 1-10 score from prompt 2 is redone');
});

test('scoreJobs: batch size is respected and a failing batch is reported, not stored', async () => {
  let n = 0;
  const run = async (p) => { n++; if (p.includes('<job id="31">')) throw new Error('CLI timed out'); return JSON.stringify([...p.matchAll(/<job id="(\d+)">/g)].map((m) => ({ id: m[1], ...D(50, 50, 50) }))); };
  const r = await scoreJobs(profile, [30, 31, 32, 33, 34].map((i) => job(i)), { deps: { run, fetchText: async () => LONG('x'), config: { batch_size: 2, parallel: 2 } } });
  assert.equal(r.scored, 3);
  assert.equal(r.failed, 2);
  assert.match(r.errors[0], /timed out/);
  assert.equal(n, 4, '3 batches, the failing one tried twice');
});

test('dashboard: only the ids shown and only unscored ones; a bad profile fails before anything runs', () => {
  writeTsv('pipeline', [job(40), job(41), job(20)]);
  assert.deepEqual(scorer.start({ profile: 'tester', region: 'india', ids: ['20'] }), { started: false, count: 0, message: 'Every job shown here already has a score.' });
  assert.throws(() => scorer.start({ profile: 'no-such-profile-xyz', region: 'india', ids: ['40', '41'] }));
  assert.equal(scorer.state().running, false);
});

// ---------- Naukri descriptions (visible browser) ----------
const { extractNaukriJd, needsNaukriJd, fetchNaukriJds, isNaukri } = await import('../src/lib/naukri-jd.mjs');
const naukri = (id) => job(id, { source: 'jobspy:naukri', url: `https://www.naukri.com/job-listings-ai-engineer-acme-pune-2-to-5-years-${id}` });
const DESC = '<p>Build LLM agents with Python and PyTorch.</p><ul><li>2-5 years of ML experience</li><li>RAG, evaluation, deployment</li></ul>' + '<p>About Acme and its mission in applied AI.</p>'.repeat(3);

test('naukri: JSON-LD JobPosting description, even with raw newlines in it', () => {
  const ld = `{"@context":"http://schema.org","@type":"JobPosting","title":"AI Engineer","description":"${DESC.replace('</p>', '</p>\n')}","skills":["Python","LLM"]}`;
  const r = extractNaukriJd({ ld: ['{"@type":"BreadcrumbList"}', ld], section: '', skills: [] });
  assert.match(r.text, /Build LLM agents/);
  assert.match(r.text, /2-5 years of ML experience/);
  assert.match(r.text, /Skills: Python, LLM/);
  assert.doesNotMatch(r.text, /<li>/);
});

test('naukri: falls back to the page section; block page stops; expired is a miss', () => {
  const section = `Job description\n${'Work on retrieval and agents for enterprise search. '.repeat(5)}`;
  const r = extractNaukriJd({ ld: [], section, skills: ['Python', 'LangChain'] });
  assert.match(r.text, /retrieval and agents/);
  assert.match(r.text, /Key skills: Python, LangChain/);
  assert.deepEqual(extractNaukriJd({ blocked: true }), { error: 'blocked', stop: true });
  assert.equal(extractNaukriJd({ gone: true }).error, 'posting no longer available');
  assert.equal(extractNaukriJd({ ld: [], section: 'short' }).error, 'no description on the page');
});

test('naukri: fetch saves text, remembers misses, stops at a block page', async () => {
  assert.equal(isNaukri(naukri(30)), true);
  assert.equal(isNaukri(job(30)), false);
  const pages = {
    [naukri(30).url]: { ld: [JSON.stringify({ '@type': 'JobPosting', description: DESC })] },
    [naukri(31).url]: { gone: true },
    [naukri(32).url]: { blocked: true },
    [naukri(33).url]: { ld: [JSON.stringify({ '@type': 'JobPosting', description: DESC })] },
  };
  let at = '';
  let closed = false;
  const page = {
    goto: async (u) => { at = u; },
    url: () => at,
    waitForLoadState: async () => {},
    waitForSelector: async () => {},
    evaluate: async () => pages[at],
  };
  const r = await fetchNaukriJds([naukri(30), naukri(31), naukri(32), naukri(33), job(34)], { delayMs: 0, launch: async () => ({ page, close: async () => { closed = true; } }) });
  assert.equal(closed, true);
  assert.equal(r.total, 4); // the non-Naukri job is left out
  assert.equal(r.saved, 1);
  assert.equal(r.failed, 2);
  assert.match(r.stopped, /block or captcha/);
  assert.equal(readJd(naukri(30).url).from, 'browser');
  assert.equal(needsNaukriJd(naukri(30)), false); // saved
  assert.equal(needsNaukriJd(naukri(31)), false); // recent miss: not retried for 3 days
  assert.equal(needsNaukriJd(naukri(32)), true); // block page: nothing recorded, tried next time
  assert.equal(needsNaukriJd(naukri(33)), true); // never reached
  assert.equal((await getJd(naukri(30), { fetchText: async () => { throw new Error('no fetch'); } })).from, 'cache');
});

test('scoreJobs: Naukri jobs without text go to the browser first; config can turn it off', async () => {
  const seen = [];
  const fetchNaukri = async (jobs) => { seen.push(...jobs.map((j) => j.id)); for (const j of jobs) saveJd(j.url, LONG('Naukri posting text'), 'browser'); return { saved: jobs.length, failed: 0, stopped: '' }; };
  const run = async (prompt) => JSON.stringify([...prompt.matchAll(/<job id="(\d+)">/g)].map((m) => ({ id: m[1], ...D(60, 60, 60) })));
  await scoreJobs({ ...profile, name: 'nk' }, [naukri(40), job(41)], { deps: { run, fetchText: async () => LONG('page'), fetchNaukri, config: { naukri_browser: true } } });
  assert.deepEqual(seen, ['40']);
  assert.equal(fitScores('nk')[naukri(40).url].jd, true);
  seen.length = 0;
  await scoreJobs({ ...profile, name: 'nk2' }, [naukri(42)], { deps: { run, fetchNaukri, config: { naukri_browser: false } } });
  assert.deepEqual(seen, []);
});

test('naukri: an employer page uses its main text without cookie lines; its captcha skips, never stops', () => {
  const main = `Skip to main content\nAI Native Software Engineer\nJob Description\n${'Build production software with AI-native practices and agents. '.repeat(4)}\nWe use cookies to improve your experience. Accept all`;
  const r = extractNaukriJd({ onNaukri: false, ld: [], main });
  assert.match(r.text, /AI-native practices/);
  assert.doesNotMatch(r.text, /cookies|Skip to main/);
  assert.equal(extractNaukriJd({ onNaukri: false, blocked: true }).stop, undefined);
});

test('naukri: a failed retry (--again) keeps the text already saved', async () => {
  const j = naukri(50);
  saveJd(j.url, LONG('Saved earlier'), 'browser');
  const page = { goto: async () => {}, url: () => j.url, waitForSelector: async () => {}, waitForLoadState: async () => {}, evaluate: async () => ({ ld: [], section: '' }) };
  const r = await fetchNaukriJds([j], { force: true, delayMs: 0, launch: async () => ({ page, close: async () => {} }) });
  assert.equal(r.failed, 1);
  assert.match(readJd(j.url).text, /Saved earlier/);
});

test('naukri: a one-line employer posting keeps its text and loses only the cookie sentence', () => {
  const desc = `${'Design data pipelines for AI products on AWS. '.repeat(6)}We use cookies on this site. To accept cookies you can continue browsing.`;
  const r = extractNaukriJd({ onNaukri: false, ld: [JSON.stringify({ '@type': 'JobPosting', description: desc })] });
  assert.match(r.text, /data pipelines for AI products/);
  assert.doesNotMatch(r.text, /cookies/);
});
