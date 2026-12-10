import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-platforms-'));
const { detect, adapterFor, trust, recordRun, readStats } = await import('../src/apply/platforms/index.mjs');
const { clickRefusal } = await import('../src/apply/actions.mjs');
const { classify, plan, workdayApi, greenhouseApi, liveness } = await import('../src/apply/liveness.mjs');
const { recordSent, quota, assertQuota, localDay } = await import('../src/apply/limits.mjs');

test('detect: boards, hiring systems, blocked, unknown', () => {
  const k = (u) => `${detect(u).id}/${detect(u).kind}`;
  assert.equal(k('https://www.naukri.com/job-listings-ai-engineer-123'), 'naukri/board');
  assert.equal(k('https://in.indeed.com/viewjob?jk=1'), 'indeed/blocked');
  assert.equal(k('https://smartapply.indeed.com/beta/indeedapply/form/x'), 'indeed-apply/blocked');
  assert.equal(k('https://www.glassdoor.co.in/job-listing/x'), 'glassdoor/board');
  assert.equal(k('https://wellfound.com/jobs/1-ai'), 'wellfound/board');
  assert.equal(k('https://internshala.com/job/detail/x'), 'internshala/board');
  assert.equal(k('https://news.ycombinator.com/item?id=1'), 'hackernews/contact');
  assert.equal(k('https://www.linkedin.com/jobs/view/1'), 'linkedin/blocked');
  assert.equal(k('https://job-boards.greenhouse.io/acme/jobs/1'), 'greenhouse/ats');
  assert.equal(k('https://jobs.eu.lever.co/acme/1'), 'lever/ats');
  assert.equal(k('https://db.wd3.myworkdayjobs.com/en-US/DBWebsite/job/x'), 'workday/ats-account');
  assert.equal(k('https://careers.wipro.com/job/x'), 'generic/unknown');
});

test('adapters: defaults merged, own settings win', async () => {
  const lever = await adapterFor('lever');
  assert.equal(lever.applyPath, '/apply');
  assert.ok(lever.send.test('Submit application'), 'inherits generic send');
  const naukri = await adapterFor('naukri');
  assert.ok(naukri.quickApply.test('Apply'));
  assert.ok(naukri.handoff.test('Apply on company site'));
  const none = await adapterFor('no-such-platform');
  assert.equal(none.id, 'no-such-platform');
  assert.equal(none.quickApply, null);
});

test('click guard: a one-click apply is a send; a handoff is not', async () => {
  const naukri = await adapterFor('naukri');
  assert.ok(clickRefusal('Apply', false, naukri), 'Naukri Apply sends at once');
  assert.equal(clickRefusal('Apply on company site', false, naukri), null);
  const wellfound = await adapterFor('wellfound');
  assert.equal(clickRefusal('Apply', false, wellfound), null, 'Wellfound Apply opens a panel');
  assert.ok(clickRefusal('Send application', true, wellfound));
  assert.ok(clickRefusal('Sign up with Google', false));
});

test('trust: draft until 3 confirmed runs, back to draft after 2 failures', async () => {
  const a = { id: 'trialsite', status: 'draft' };
  assert.equal(trust(a), 'draft');
  for (let i = 0; i < 3; i++) recordRun('trialsite', true);
  assert.equal(trust(a), 'verified');
  recordRun('trialsite', false); recordRun('trialsite', false);
  assert.equal(trust(a), 'draft');
  assert.equal(readStats().trialsite.failed, 2);
  assert.equal(trust({ id: 'lever2', status: 'verified' }), 'verified');
});

test('liveness: each vendor by its own sign', () => {
  assert.equal(classify('lever', 404, 'https://jobs.lever.co/a/1'), 'closed');
  assert.equal(classify('ashby', 404, 'https://jobs.ashbyhq.com/a/1', '<title>Jobs</title>'), 'closed');
  assert.equal(classify('ashby', 404, 'https://jobs.ashbyhq.com/a/1', '<title>Oops</title>'), 'unclear');
  assert.equal(classify('greenhouse', 200, 'https://job-boards.greenhouse.io/a?error=true'), 'closed');
  assert.equal(classify('workable', 200, 'https://apply.workable.com/oops'), 'closed');
  assert.equal(classify('workday', 403, 'https://x', '{"errorCode":"S22"}'), 'closed');
  assert.equal(classify('workday', 429, 'https://x', 'bot check'), 'unclear');
  assert.equal(workdayApi('https://db.wd3.myworkdayjobs.com/en-US/DBWebsite/job/Pune/AI-Engineer_R1/apply'), 'https://db.wd3.myworkdayjobs.com/wday/cxs/db/DBWebsite/job/Pune/AI-Engineer_R1');
  assert.equal(greenhouseApi('https://job-boards.greenhouse.io/acme/jobs/42'), 'https://boards-api.greenhouse.io/v1/boards/acme/jobs/42');
  assert.equal(plan('https://www.naukri.com/job-listings-x'), null);
});

test('liveness: never throws, unclear on errors', async () => {
  assert.equal(await liveness('https://jobs.lever.co/a/1', { fetchFn: async () => { throw new Error('offline'); } }), 'unclear');
  assert.equal(await liveness('https://jobs.lever.co/a/1', { fetchFn: async (u) => ({ status: 404, url: u, text: async () => '' }) }), 'closed');
});

test('daily limit: counts sends per profile per local day, once per URL', () => {
  const p = 'limit-test';
  for (let i = 0; i < 19; i++) recordSent({ profile: p, platform: 'lever', url: `https://jobs.lever.co/a/${i}` });
  assert.equal(recordSent({ profile: p, platform: 'lever', url: 'https://jobs.lever.co/a/0' }), null, 'same URL twice counts once');
  assert.equal(quota(p).used, 19);
  assert.equal(quota(p).day, localDay());
  assert.doesNotThrow(() => assertQuota(p));
  recordSent({ profile: p, platform: 'naukri', url: 'https://www.naukri.com/x' });
  assert.throws(() => assertQuota(p), (e) => e.code === 'LIMIT');
  assert.equal(quota('someone-else').used, 0, 'per person');
});

test('every platform script keeps the send guard (agents edit these files)', async () => {
  const dir = new URL('../src/apply/platforms/', import.meta.url);
  const ids = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && f !== 'index.mjs').map((f) => f.replace(/\.mjs$/, ''));
  const SENDS = ['Submit application', 'Submit Application', 'SUBMIT APPLICATION', 'Send application', 'Submit your application', 'Submit my application', 'Submit', 'Send'];
  for (const id of ids) {
    const a = await adapterFor(id);
    for (const k of ['entry', 'handoff', 'next'])
      for (const t of SENDS) assert.ok(!a[k]?.test(t), `${id}.${k} must not match the send text "${t}"`);
    for (const t of SENDS) assert.ok(clickRefusal(t, true, a), `${id}: "${t}" on a filled form must be refused`);
    if (a.quickApply) assert.ok(a.send.test('Submit application') || a.quickApply, `${id}: has a send`);
    assert.notEqual(a.status === 'verified' && !['lever'].includes(id), true, `${id}: only a person marks a script verified (lever was watched)`);
  }
});

test('bot wall: a whole-page bot check is a captcha, an ordinary page is not', async () => {
  const { isBotWall } = await import('../src/apply/page-fields.mjs');
  for (const [t, h] of [['Just a moment...', ''], ['in.indeed.com', 'Additional Verification Required'], ['', 'Verify you are human'], ['Access to this page has been denied', ''], ['', 'Press & Hold']]) assert.equal(isBotWall(t, h), true, `${t}|${h}`);
  for (const [t, h] of [['AI/ML Engineer - Kadel Labs | Indeed', 'AI/ML Engineer'], ['Apply', 'Verify your email address'], ['', 'Security questions']]) assert.equal(isBotWall(t, h), false, `${t}|${h}`);
});

test('sign-in pages: https, and each on the board it names', async () => {
  const { SIGN_IN_PAGES } = await import('../src/apply/session.mjs');
  for (const [board, url] of Object.entries(SIGN_IN_PAGES)) {
    assert.match(url, /^https:\/\//);
    assert.equal(detect(url).id, board, url);
  }
});
