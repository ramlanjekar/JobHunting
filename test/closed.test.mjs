// Proof that a posting is closed, and the scan's description step. The rule under test: doubt always keeps the job.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-closed-'));
const { checkClosed, noteBoard, boardOf, closedMap, CLOSED_FILE } = await import('../src/lib/closed.mjs');
const { fetchDescriptions } = await import('../src/lib/describe.mjs');
const { readJd, saveJd } = await import('../src/lib/jd.mjs');
const { buildHardFilter } = await import('../src/lib/hardfilters.mjs');

const ID = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const lever = (n, o = {}) => ({ id: String(n), company: 'Acme', title: 'Dev', region: 'world', status: 'new', found: '2026-12-01', url: `https://jobs.lever.co/acme/${ID(n)}`, ...o });
const err = (status) => Object.assign(new Error(status ? `HTTP ${status}` : 'timeout'), { status });
/** What the scan read from Acme's board: these ids (none = the read failed or the board is empty). */
const board = (...ids) => { const live = new Map(); noteBoard(live, ids.map((n) => ({ url: lever(n).url })), null); return live; };
/** single: { id: status of its page }, 200 when not named. */
const lv = (single = {}, map = {}) => ({ file: false, map, text: async (u) => {
  const s = single[u.split('/').pop()] ?? 200;
  if (s !== 200) throw err(s);
  return '<form>';
} });

test('closed: off the live board and 404', async () => {
  const r = await checkClosed([lever(1), lever(2)], { live: board(1), deps: lv({ [ID(2)]: 404 }) });
  assert.deepEqual(Object.keys(r.map), [lever(2).url]);
  assert.match(r.map[lever(2).url].proof, /live Lever board/);
  assert.equal(r.newly, 1);
});

test('doubt keeps the job: one signal, an error or an empty board is not proof', async () => {
  const none = async (live, page, why) => assert.deepEqual((await checkClosed([lever(2)], { live, deps: lv({ [ID(2)]: page }) })).map, {}, why);
  await none(board(1), 200, 'off the board, but the form still opens');
  await none(board(2), 404, 'listed, whatever the page says');
  await none(board(), 404, 'an empty board, or one that could not be read');
  for (const s of [403, 429, 500, 0]) await none(board(1), s, `the posting answers ${s}`);
});

test('a listed job is open again; one that cannot be checked stays as it was', async () => {
  const had = { [lever(1).url]: { at: '2026-12-01T00:00:00Z', proof: 'x' } };
  const now = Date.parse('2026-12-20');
  const open = await checkClosed([lever(1)], { now, live: board(1), deps: lv({ [ID(1)]: 404 }, had) });
  assert.deepEqual(open.map, {});
  assert.equal(open.reopened, 1);
  assert.deepEqual((await checkClosed([lever(1)], { now, deps: lv({ [ID(1)]: 500 }, had) })).map, had);
});

test('proof is checked again after a week, also when the board was not read, and dropped when the form opens', async () => {
  const had = { [lever(1).url]: { at: '2026-12-01T00:00:00Z', proof: 'x' } };
  const run = (now, live, page) => checkClosed([lever(1)], { now: Date.parse(now), live, deps: lv({ [ID(1)]: page }, had) });
  assert.equal((await run('2026-12-03', board(2), 200)).closed, 1);
  assert.equal((await run('2026-12-10', board(2), 200)).closed, 0);
  assert.equal((await run('2026-12-10', board(), 200)).closed, 0);
  assert.equal((await run('2026-12-10', board(), 404)).map[lever(1).url].at, '2026-12-10T00:00:00.000Z');
});

test('proof of a posting that left the lists long ago is forgotten', async () => {
  const had = { 'https://jobs.lever.co/old/1': { at: '2026-09-01T00:00:00Z', proof: 'x' } };
  assert.deepEqual((await checkClosed([], { now: Date.parse('2026-12-10'), deps: lv({}, had) })).map, {});
});

test('wellfound: only 410 with the notice, and only a page that already answered 410 is opened', async () => {
  const row = { ...lever(1), url: 'https://wellfound.com/jobs/1-dev' };
  const run = (status, text, suspects = () => true) => checkClosed([row], { suspects, deps: { file: false, map: {}, page: async () => ({ status, text }) } });
  const notice = '<p>The job listing was recently taken down</p>';
  assert.equal((await run(410, notice)).closed, 1);
  assert.equal((await run(404, notice)).closed, 0);
  assert.equal((await run(200, notice)).closed, 0);
  assert.equal((await run(410, '<h1>Blocked</h1>')).closed, 0);
  assert.equal((await run(410, notice, () => false)).closed, 0);
});

test('other sites are never judged', async () => {
  const boom = async () => { throw new Error('no request expected'); };
  const rows = ['https://www.linkedin.com/jobs/view/1', 'https://acme.com/careers/dev', 'https://x.wd1.myworkdayjobs.com/a/job/b', 'not a url'].map((url, i) => lever(i, { url }));
  assert.deepEqual((await checkClosed(rows, { suspects: () => true, deps: { file: false, map: {}, text: boom, page: boom } })).map, {});
});

test('the board of a posting', () => {
  assert.deepEqual(boardOf('https://job-boards.greenhouse.io/acme/jobs/42?gh_jid=42'), { ats: 'greenhouse', slug: 'acme', id: '42' });
  assert.equal(boardOf('https://stripe.com/jobs/search?gh_jid=7'), null, 'whose board is unknown');
  assert.deepEqual(boardOf('https://stripe.com/jobs/search?gh_jid=7', { name: 'Stripe', careers_url: 'https://job-boards.greenhouse.io/stripe' }), { ats: 'greenhouse', slug: 'stripe', id: '7' });
  assert.equal(boardOf('https://jobs.lever.co/acme'), null);
  assert.equal(boardOf(`https://jobs.eu.lever.co/acme/${ID(1)}/apply`).eu, true);
});

test('a malformed link or company entry is not judged, and does not stop the others', async () => {
  const rows = [lever(1, { url: 'https://jobs.ashbyhq.com/%E0%A4%A/' + ID(1) }), lever(2, { url: 'https://acme.com/?gh_jid=5', source: 'greenhouse' }), lever(3)];
  const r = await checkClosed(rows, { companies: [{ name: 'Acme', provider: 'greenhouse' }], live: board(1), deps: lv({ [ID(3)]: 404 }) });
  assert.deepEqual(Object.keys(r.map), [lever(3).url]);
});

test('a job on the company\'s own site is judged only when it came from that company\'s board', async () => {
  const companies = [{ name: 'Acme', careers_url: 'https://job-boards.greenhouse.io/acme' }];
  const live = new Map();
  noteBoard(live, [{ url: 'https://acme.com/jobs?gh_jid=1' }], companies[0]);
  const deps = { file: false, map: {}, text: async (u) => { assert.equal(u, 'https://boards.greenhouse.io/embed/job_app?for=acme&token=5'); throw err(404); } };
  const row = (source) => lever(1, { url: 'https://acme.com/jobs?gh_jid=5', source });
  assert.equal((await checkClosed([row('landed')], { companies, live, deps })).closed, 0);
  assert.equal((await checkClosed([row('greenhouse')], { companies, live, deps })).closed, 1);
});

test('the hard filter hides only proven ones, with the proof', () => {
  const hard = buildHardFilter({}, { closed: { [lever(1).url]: { at: '2026-12-21T00:00:00Z', proof: 'gone' } }, text: () => '' });
  assert.deepEqual(hard(lever(1)).filter((d) => d.key === 'closed'), [{ key: 'closed', why: 'closed: gone', evidence: 'checked 2026-12-21' }]);
  assert.equal(hard(lever(2)).some((d) => d.key === 'closed'), false);
});

test('a broken closed.json hides nothing', () => {
  fs.writeFileSync(CLOSED_FILE, '{ broken');
  assert.deepEqual(closedMap(), {});
});

test('descriptions: reads what is missing, skips closed, skipped and LinkedIn jobs, leaves a refusing site alone', async () => {
  const at = (host, n, o = {}) => lever(n, { url: `https://${host}/${n}`, ...o });
  const asked = [];
  const fetchText = async (u) => {
    asked.push(u);
    if (u.includes('busy')) throw Object.assign(new Error('HTTP 429: x'), { status: 429 });
    if (u.includes('/4')) throw Object.assign(new Error('404 Not Found: x'), { status: 404 });
    return 'We need Node and React. '.repeat(20);
  };
  saveJd('https://a.example/9', 'have it', 'scan');
  const rows = [at('a.example', 1), at('a.example', 4), at('a.example', 9), at('a.example', 5, { status: 'skipped' }), at('a.example', 6), at('linkedin.com', 7, { source: 'jobspy:linkedin' }), ...[1, 2, 3, 5, 6, 7].map((n) => at('busy.example', n))];
  const r = await fetchDescriptions(rows, { settings: { per_site: 1 }, deps: { fetchText, closed: { 'https://a.example/6': {} } } });
  assert.deepEqual(asked.filter((u) => u.includes('a.example')), ['https://a.example/1', 'https://a.example/4']);
  assert.equal(asked.filter((u) => u.includes('busy')).length, 3);
  assert.deepEqual([r.saved, r.failed, r.left, r.scanOnly], [1, 4, 3, 1]);
  assert.deepEqual(r.refused, ['busy.example']);
  assert.match(readJd('https://a.example/1').text, /Node/);
  assert.equal(readJd('https://busy.example/1'), null, 'refused for now: the next scan tries again');
});
