import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Keep the verdict cache out of the real data folder.
process.env.JH_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-hard-'));
const { buildHardFilter, detectLang, filtersOff, active, resetVerdicts, HARD_KEYS } = await import('../src/lib/hardfilters.mjs');
const { classify } = await import('../dashboard/lib/lists.mjs');

const search = { location: { any: true }, salary: { min_lpa: 18, keep_missing: true }, max_posting_age_days: 30 };
const row = (o = {}) => ({ id: '1', region: 'india', company: 'Acme', title: 'AI Engineer', location: 'Pune', workplace: '', lpa: '', salary: '', posted: '', url: `https://acme.example/jobs/${Math.random()}`, ...o });
const withText = (texts) => ({ text: (r) => texts[r.url] || '', hasText: (r) => !!texts[r.url] });
const keys = (drops) => drops.map((d) => d.key).sort();

test('hard filters: salary, age and a clean job', () => {
  resetVerdicts();
  const f = buildHardFilter(search, withText({}));
  assert.deepEqual(keys(f(row())), []);
  assert.deepEqual(keys(f(row({ lpa: '12' }))), ['salary']);
  assert.deepEqual(keys(f(row({ lpa: '25' }))), []);
  const old = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  assert.deepEqual(keys(f(row({ posted: old }))), ['age']);
});

test('hard filters: location rules apply when location.any is off', () => {
  resetVerdicts();
  const f = buildHardFilter({ ...search, location: { any: false, cities: ['Pune'], remote: { allow: false } } }, withText({}));
  assert.deepEqual(keys(f(row({ location: 'Pune' }))), []);
  assert.deepEqual(keys(f(row({ location: 'Delhi' }))), ['location']);
});

test('hard filters: description rules fire with evidence, and a job gets checked once its description arrives', () => {
  resetVerdicts();
  const texts = {};
  const f = buildHardFilter(search, withText(texts));
  const r = row();
  assert.deepEqual(keys(f(r)), []); // no description yet
  texts[r.url] = 'About the role\nRequirements:\n3+ years of professional experience with Python is required.\nOnly immediate joiners will be considered.';
  const drops = f(r);
  assert.deepEqual(keys(drops), ['experience', 'joiner']);
  assert.match(drops.find((d) => d.key === 'experience').evidence, /3\+ years/);
});

test('hard filters: switched-off filters stop counting, and classify puts the job back in Basic', () => {
  resetVerdicts();
  const texts = {};
  const r = row({ lpa: '10' });
  texts[r.url] = 'Requirements:\nMinimum 5 years of experience in backend development.';
  const hard = buildHardFilter(search, withText(texts))(r);
  assert.deepEqual(keys(hard), ['experience', 'salary']);
  const lists = { india: { basic: { join: 'all', rules: [] }, advanced: { join: 'all', rules: [] } } };
  const job = { ...r, hard };
  assert.equal(classify([job], lists)[0].inBasic, false);
  assert.equal(classify([job], lists, ['experience'])[0].inBasic, false);
  const [back] = classify([job], lists, ['experience', 'salary']);
  assert.equal(back.inBasic, true);
  assert.equal(back.basicRule, true);
  assert.deepEqual(active(hard, ['salary']).map((d) => d.key), ['experience']);
});

test('hard filters: filters_off keeps only known keys', () => {
  assert.deepEqual(filtersOff({ filters_off: ['experience', 'nope', 'salary'] }), ['experience', 'salary']);
  assert.deepEqual(filtersOff({}), []);
  assert.ok(HARD_KEYS.includes('remote_only_abroad'));
});

test('language detection: German and Dutch ads, English pages with links and code are English', () => {
  const de = 'Wir suchen dich als Entwickler. Du hast Erfahrung mit Python und bist neugierig. '.repeat(3) + 'Das bringst du mit: Kenntnisse in der Softwareentwicklung, die Arbeit im Team und ein Auge für sauberen Code. Wir bieten dir eine faire Vergütung und flexible Arbeitszeiten bei uns im Büro, mit einem Team, das für dich da ist und das nicht aufgibt. Die Stelle ist unbefristet und auf Vollzeit ausgelegt, und wir freuen uns auf deine Bewerbung mit Lebenslauf. Die Firma ist seit Jahren auf dem Markt und das Team wächst stetig mit neuen Kollegen, die mit uns arbeiten.';
  assert.equal(detectLang(de), 'german');
  const nl = 'Wat breng je mee? Je hebt ervaring met Python en een HBO opleiding. Het team van onze afdeling werkt aan een app voor de klanten. '.repeat(4) + 'Wij bieden een goed salaris en een leuke werkplek met collega’s die van het werk houden. Bij ons krijg je de ruimte om te groeien en je ervaring te delen met het team. Het werk is voor een jaar met verlenging.';
  assert.equal(detectLang(nl), 'dutch');
  const en = 'Who We Are https://tower-research.com/ventures/ https://tower-research.com/liquidity-provision/ /mastra-ai/mastra/blob/main/oxlint.config.ts. '.repeat(6) + 'We are looking for an engineer to join our team. You will build systems for our customers and work with the platform team on the data pipeline. Our inclusion strategy focuses on three core areas of our business and culture, and we are proud to be an equal opportunity employer for all.';
  assert.equal(detectLang(en), 'english');
  assert.equal(detectLang('short'), null);
});

test('hard filters: a description rule that throws keeps the job and is logged once', async () => {
  resetVerdicts();
  const { RULES } = await import('../src/lib/jd-rules.mjs');
  const real = RULES.experience;
  RULES.experience = () => { throw new Error('boom'); };
  try {
    const texts = {};
    const f = buildHardFilter(search, withText(texts));
    const a = row(), b = row();
    texts[a.url] = texts[b.url] = '5+ years of professional experience with Python is required.';
    assert.deepEqual(keys(f(a)), []);
    assert.deepEqual(keys(f(b)), []);
  } finally {
    RULES.experience = real;
  }
  const log = fs.readFileSync(path.join(process.env.JH_DATA, 'activity.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const crashes = log.filter((e) => /experience/.test(e.text) && /boom/.test(e.text));
  assert.equal(crashes.length, 1);
});
