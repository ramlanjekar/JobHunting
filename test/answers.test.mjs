import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { saveAnswer, removeAnswer } from '../src/lib/profile.mjs';

test('saved answers: add, replace, remove; phrase lists stay inline', () => {
  const answersPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jh-answers-')), 'answers.yml');
  const profile = { answersPath };
  saveAnswer(profile, ['notice period', 'joining time'], '30 days');
  saveAnswer(profile, ['expected ctc'], '20 LPA', 'asked 2026-12-08');
  saveAnswer(profile, ['Notice Period'], 'Immediate');
  const text = fs.readFileSync(answersPath, 'utf8');
  assert.match(text, /^# Saved answers/);
  assert.match(text, /q: \[Notice Period\]/);
  assert.deepEqual(YAML.parse(text), [
    { q: ['Notice Period'], a: 'Immediate' },
    { q: ['expected ctc'], a: '20 LPA', note: 'asked 2026-12-08' },
  ]);
  assert.equal(removeAnswer(profile, ['EXPECTED CTC']), true);
  assert.equal(removeAnswer(profile, ['nothing']), false);
  assert.deepEqual(YAML.parse(fs.readFileSync(answersPath, 'utf8')), [{ q: ['Notice Period'], a: 'Immediate' }]);
});
