import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-skips-'));
process.env.JH_DATA = TMP;
const { SKIP_REASONS, addSkips, cleanReason, readSkips, reasonText, removeSkips } = await import('../src/lib/skips.mjs');
after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const job = (id) => ({ id, company: 'Co' + id, title: 'PHP Developer', location: 'Pune', salary: '', url: 'https://x.example/' + id });
const FILE = (p) => path.join(TMP, 'profiles', p, 'skip-reasons.json');

test('a reason: known codes once each, a short one-line note, null when empty', () => {
  assert.deepEqual(cleanReason({ codes: ['pay', 'pay', 'nope'], note: '  a\n b ' }), { codes: ['pay'], note: 'a b' });
  assert.equal(cleanReason({ codes: ['nope'], note: '  ' }), null);
  assert.equal(cleanReason(), null);
  assert.equal(cleanReason({ note: 'x'.repeat(999) }).note.length, 300);
  assert.equal(new Set(SKIP_REASONS.map((r) => r.code)).size, SKIP_REASONS.length);
});

test('one entry per role with all its postings; skipping again replaces it; restoring one posting removes it', () => {
  assert.equal(addSkips('a', [[job(1), job(2)], [job(3)]], { codes: ['stack'] }), 2);
  assert.deepEqual(readSkips('a').map((e) => e.urls.length), [2, 1]);
  addSkips('a', [[job(3)]], { codes: ['pay'], note: 'half of now' });
  assert.equal(readSkips('a').length, 2);
  assert.equal(reasonText(readSkips('a')[1]), 'Pay too low · half of now');
  removeSkips('a', [job(2).url]);
  assert.deepEqual(readSkips('a').map((e) => e.company), ['Co3']);
});

test('no reason writes nothing; people are kept apart; a damaged file is never overwritten', () => {
  assert.equal(addSkips('b', [[job(1)]], {}), 0);
  removeSkips('b', [job(1).url]);
  assert.equal(fs.existsSync(FILE('b')), false);
  assert.equal(readSkips('a').length, 1);
  fs.mkdirSync(path.dirname(FILE('c')), { recursive: true });
  fs.writeFileSync(FILE('c'), '{broken');
  assert.throws(() => addSkips('c', [[job(1)]], { codes: ['pay'] }));
  assert.equal(fs.readFileSync(FILE('c'), 'utf8'), '{broken');
});
