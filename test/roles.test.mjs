import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-roles-'));
const { roleIndex, onePerRole, shareScores, sameOpening } = await import('../src/lib/roles.mjs');
const { baseTitle, groupRows, placesOf } = await import('../dashboard/public/js/group.js');

// Descriptions of made-up words: long enough to count as real, and different ones share nothing.
const prose = (seed, n = 120) => Array.from({ length: n }, (_, i) => `${seed}${i}`).join(' ');
const BACKEND = prose('php');
const MOBILE = prose('android');
const ABOUT = prose('about', 600); // what every posting of the company says
const row = (id, o = {}) => ({ id: String(id), region: 'world', company: 'Doit', title: 'Engineering Lead', location: 'Poland', url: `https://x.example/${id}`, ...o });
const texts = (t) => ({ text: (r) => t[r.id] || '' });

test('same company and title in several countries is one role; case and spacing do not matter', () => {
  const r = roleIndex([row(1), row(2, { location: 'Spain', company: 'DOIT ', title: 'Engineering  lead' }), row(3, { title: 'Technical Lead' })], texts({}));
  assert.equal(r.get('1'), r.get('2'));
  assert.notEqual(r.get('1'), r.get('3'));
});

test('a country written into the title does not split the role; any other ending does', () => {
  assert.equal(baseTitle('Engineering Manager - Korea', 'Seoul, Korea'), 'Engineering Manager');
  assert.equal(baseTitle('Engineering Manager - Travel FX App', 'China'), 'Engineering Manager - Travel FX App');
  assert.equal(baseTitle('Front-end Engineer', 'Poland'), 'Front-end Engineer');
  const r = roleIndex([row(1, { title: 'EM – Indonesia', location: 'Indonesia' }), row(2, { title: 'EM - Korea', location: 'Seoul, Korea' }), row(3, { title: 'EM - AI', location: 'Poland' })], texts({}));
  assert.equal(r.get('1'), r.get('2'));
  assert.notEqual(r.get('1'), r.get('3'));
});

test("jobs with no company are never grouped, and India never mixes with the rest of the world", () => {
  const rows = [row(1, { region: 'india' }), row(2), row(3, { company: '' }), row(4, { company: '' })];
  assert.equal(new Set(roleIndex(rows, texts({})).values()).size, 4);
});

test('different descriptions are different roles, and an unread posting then stands alone', () => {
  const rows = [row(1), row(2), row(3), row(4), row(5)];
  const r = roleIndex(rows, texts({ 1: BACKEND, 2: `${BACKEND} Based in Spain.`, 3: MOBILE }));
  assert.equal(r.get('1'), r.get('2'));
  assert.equal(new Set(['1', '3', '4', '5'].map((id) => r.get(id))).size, 4);
});

test('company text shared by every posting does not make two jobs one', () => {
  const rows = [row(1), row(2), row(3, { title: 'Accountant' })];
  const r = roleIndex(rows, texts({ 1: `${ABOUT} ${BACKEND}`, 2: `${ABOUT} ${MOBILE}`, 3: `${ABOUT} ${prose('tax')}` }));
  assert.notEqual(r.get('1'), r.get('2'));
});

test('one template, two openings in one place on one site: two roles; in two cities or on two sites: one', () => {
  const near = BACKEND.replace('php60', 'java').replace('php20', 'kafka'); // about 95% the same
  const t = texts({ 1: BACKEND, 2: near, 3: BACKEND });
  const two = (a, b) => new Set(roleIndex([row(1, a), row(2, b)], t).values()).size;
  assert.equal(two({ location: 'Pune' }, { location: 'Pune' }), 2);
  assert.equal(two({ location: 'Pune, India' }, { location: 'India - Pune' }), 2);
  assert.equal(two({ location: 'Pune' }, { location: 'Mumbai' }), 1);
  assert.equal(two({ location: 'Pune' }, { location: 'Pune', url: 'https://other.test/2' }), 1);
  assert.equal(new Set(roleIndex([row(1), row(3)], t).values()).size, 1); // an exact repeat is one role
});

test('the same text as HTML, escaped HTML and plain is one role', () => {
  const words = BACKEND.split(' ');
  const html = words.map((w, i) => (i % 9 ? w : `<p style="min-height:1.5em">${w}</p>`)).join(' ');
  const esc = html.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const r = roleIndex([row(1), row(2), row(3)], texts({ 1: BACKEND, 2: html, 3: esc }));
  assert.equal(new Set(r.values()).size, 1);
});

test('a stub or error page is not a description: it neither splits a role nor proves one', () => {
  const r = roleIndex([row(1), row(2)], texts({ 1: BACKEND, 2: 'Please enable JavaScript to view this page.' }));
  assert.equal(r.get('1'), r.get('2'));
});

test('odd names: "constructor", a bar in the company or title', () => {
  const rows = [row(1, { company: 'constructor' }), row(2, { company: 'constructor' }), row(3, { company: 'A | B', title: 'Lead | X' }), row(4, { company: 'A | B', title: 'Lead | X' }), row(5, { company: 'A', title: 'B | Lead | X' })];
  const r = roleIndex(rows, texts({ 1: BACKEND, 2: MOBILE, 3: BACKEND, 4: BACKEND, 5: BACKEND }));
  assert.notEqual(r.get('1'), r.get('2'));
  assert.equal(r.get('3'), r.get('4'));
  assert.notEqual(r.get('3'), r.get('5'));
});

test('a posting well after the application is a new opening; one around it is not', () => {
  const app = { date: '2026-12-21' };
  assert.equal(sameOpening({ posted: '2026-12-07' }, app), true);
  assert.equal(sameOpening({ posted: '2027-01-10' }, app), true);
  assert.equal(sameOpening({ posted: '2027-04-01' }, app), false);
  assert.equal(sameOpening({ posted: '', found: '2027-04-01' }, app), false);
  assert.equal(sameOpening({ posted: '', found: '' }, app), true);
});

test('scoring takes one posting per role, the one with a description', () => {
  const rows = [row(1), row(2), row(3), row(9, { title: 'Other' })];
  const t = texts({ 2: BACKEND });
  assert.deepEqual(onePerRole(rows, roleIndex(rows, t), t).map((r) => r.id), ['2', '9']);
});

test('scoring prefers a posting that is still open', () => {
  const rows = [row(1), row(2), row(3), row(9, { title: 'Other' })];
  const roles = roleIndex(rows, texts({}));
  const gone = (r) => r.id === '1';
  assert.deepEqual(onePerRole(rows, roles, { ...texts({}), gone }).map((r) => r.id), ['2', '9']);
  assert.deepEqual(onePerRole(rows, roles, { ...texts({}), gone: () => true }).map((r) => r.id), ['1', '9'], 'all closed: still one, never none');
});

test('a score counts for the whole role; a stale one does not replace a current one', () => {
  const rows = [row(1), row(2), row(3, { title: 'Other' })];
  const roles = roleIndex(rows, texts({}));
  const out = shareScores({ [rows[0].url]: { score: 10, old: true }, [rows[1].url]: { score: 80 } }, rows, roles, (e) => !!e.old);
  assert.equal(out[rows[0].url].score, 80);
  assert.equal(out[rows[2].url], undefined);
});

test('places: remote is dropped, countries are named once', () => {
  assert.deepEqual(placesOf('Germany; Remote'), ['Germany']);
  assert.deepEqual(placesOf('Remote, Canada; Remote, United States'), ['Canada', 'United States']);
  assert.deepEqual(placesOf('Remote'), ['Remote']);
});

test('a grouped row names every country, keeps every posting and shows the best score', () => {
  const j = (id, location, fit) => ({ ...row(id, { location }), role: 'r', view: 'new', fit, posted_days: id, found: '2026-12-17' });
  const [g, single] = groupRows([j(1, 'Poland; Remote', null), j(2, 'UK', 70), j(3, 'United Kingdom', 60), { ...j(4, 'Spain', 1), role: 'job:4' }]);
  assert.equal(g.location, 'Poland · United Kingdom');
  assert.equal(g.id, '2');
  assert.equal(g.members.length, 3);
  assert.equal(g.posted_days, 1);
  assert.equal(single.members, undefined);
});

test('a posting whose page is gone does not stand for the role while another is open', () => {
  const j = (id, o) => ({ ...row(id), role: 'r', view: 'new', fit: 50, ...o });
  assert.equal(groupRows([j(1, { gone: true, fit: 90 }), j(2)])[0].id, '2');
  assert.equal(groupRows([j(1, { gone: true }), j(2, { gone: true })])[0].members.length, 2);
});

test('one queued country marks the whole row queued, so it cannot be applied to twice', () => {
  const [g] = groupRows([{ ...row(1), role: 'r', view: 'new', fit: 90 }, { ...row(2), role: 'r', view: 'queued', queueState: 'queued', fit: 10 }]);
  assert.equal(g.view, 'queued');
});
