import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RULES } from '../src/lib/jd-rules.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/jd-rules-cases.json', import.meta.url), 'utf8'));
const job = (x) => ({
  text: x.text || '', title: x.title || '', location: x.location || '',
  region: x.rule === 'sponsorship' ? 'world' : x.region || 'india',
  workplace: x.workplace || (x.rule === 'remote_only_abroad' ? 'remote' : ''), lang: x.lang || 'english',
});

test('jd rules: no adversarial "should keep" case is dropped', () => {
  const wrong = cases.keep.filter((x) => RULES[x.rule](job(x)).drop).map((x) => `${x.rule}: ${x.title} ${x.text}`.slice(0, 160));
  assert.deepEqual(wrong, []);
});

test('jd rules: clear requirements are dropped', () => {
  const clear = [
    ...cases.drop,
    { rule: 'experience', text: 'Requirements:\n3+ years of professional experience with Python is required.' },
    { rule: 'experience', text: 'Minimum 5 years of experience in backend development.' },
    { rule: 'language', text: 'Fluency in German (C1) is mandatory for this role.' },
    { rule: 'language', text: 'Wir suchen eine Entwicklerin.', lang: 'german' },
    { rule: 'sponsorship', text: 'We do not offer visa sponsorship for this position.' },
    { rule: 'sponsorship', text: 'Candidates must be authorized to work in the US without sponsorship.' },
    { rule: 'joiner', text: 'Only immediate joiners will be considered.' },
    { rule: 'part_time', text: 'This is a part-time role, 20 hours per week.' },
  ];
  const missed = clear.filter((x) => !RULES[x.rule](job(x)).drop).map((x) => `${x.rule}: ${x.text}`.slice(0, 160));
  assert.deepEqual(missed, []);
});

test('jd rules: soft headings, other roles and company facts keep the job', () => {
  const keep = (rule, text, extra = {}) => assert.equal(RULES[rule](job({ rule, text, ...extra })).drop, false, text);
  keep('experience', "Ideally, you'd have:\nAt least 7+ years of relevant work experience.");
  keep('experience', 'We are seeking a Gen AI Consultant with 1-2 years of experience.\n4-8 years of AI/ML experience.');
  keep('experience', 'For more than 20 years, our company has served clients worldwide.');
  keep('experience', '3+ years of experience or an equivalent portfolio of projects.');
  keep('language', 'Our Japanese HQ is in Tokyo; you must be flexible with timings.');
  keep('language', 'French is not required.');
});
