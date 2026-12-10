import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enrich, matches, classify } from '../dashboard/lib/lists.mjs';

const row = (o) => enrich({ id: '1', region: 'india', company: 'X', title: 'AI Engineer', location: '', workplace: '', lpa: '', posted: '', found: '', source: 'ashby', status: 'new', ...o });
const indiaBasic = { join: 'any', rules: [{ field: 'location', op: 'contains', value: 'Pune' }, { field: 'workplace', op: 'is', value: 'remote' }] };

test('enrich infers workplace from location and maps regions', () => {
  assert.equal(row({ location: 'India · Remote' }).workplace, 'remote');
  assert.equal(row({ location: 'Pune (Hybrid)' }).workplace, 'hybrid');
  assert.equal(row({ location: 'Pune' }).workplace, 'unknown');
  assert.equal(row({ workplace: 'On-site' }).workplace, 'onsite');
  assert.equal(row({ region: 'us' }).region, 'world');
  assert.equal(row({ lpa: '' }).salary_lpa, null);
  assert.equal(row({ lpa: '42.5' }).salary_lpa, 42.5);
});

test('India basic: Pune in any mode, elsewhere only remote', () => {
  assert.equal(matches(row({ location: 'Pune, IN' }), indiaBasic), true);
  assert.equal(matches(row({ location: 'Bengaluru', workplace: 'remote' }), indiaBasic), true);
  assert.equal(matches(row({ location: 'Bengaluru' }), indiaBasic), false);
});

test('numbers: missing values fail unless the op allows them', () => {
  const g = (op) => ({ join: 'all', rules: [{ field: 'salary_lpa', op, value: '25' }] });
  assert.equal(matches(row({ lpa: '30' }), g('gte')), true);
  assert.equal(matches(row({ lpa: '20' }), g('gte')), false);
  assert.equal(matches(row({}), g('gte')), false);
  assert.equal(matches(row({}), g('gte_or_missing')), true);
});

test('text values with | mean either; nested groups work', () => {
  const g = { join: 'all', rules: [{ field: 'title', op: 'not_contains', value: 'intern|director' }, { join: 'any', rules: [{ field: 'location', op: 'contains', value: 'pune|mumbai' }, { field: 'workplace', op: 'is', value: 'remote' }] }] };
  assert.equal(matches(row({ location: 'Mumbai' }), g), true);
  assert.equal(matches(row({ location: 'Mumbai', title: 'AI Intern' }), g), false);
  assert.equal(matches(row({ location: 'Delhi' }), g), false);
});

test('an empty advanced rule leaves the Advanced list empty; an empty basic keeps everything', () => {
  const lists = { india: { basic: { join: 'all', rules: [] }, advanced: { join: 'all', rules: [] } }, world: { basic: indiaBasic, advanced: { join: 'all', rules: [] } } };
  const [j] = classify([row({ location: 'Delhi' })], lists);
  assert.equal(j.inBasic, true);
  assert.equal(j.inAdvanced, false);
});

test('config rules: salary floor 18 LPA (missing kept), and no "java"/"women" as a whole word in the title', async () => {
  const { loadLists } = await import('../dashboard/lib/lists.mjs');
  const L = loadLists();
  for (const r of ['india', 'world']) {
    assert.equal(matches(row({ lpa: '18' }), L[r].basic), true);
    assert.equal(matches(row({ lpa: '17.9' }), L[r].basic), false);
    assert.equal(matches(row({ lpa: '' }), L[r].basic), true, 'no salary listed: kept');
    assert.equal(matches(row({ lpa: '2', source: 'jobspy:naukri' }), L[r].basic), true, '2 "LPA" from a board scrape is 24 a year');
    assert.equal(matches(row({ title: 'Java Developer' }), L[r].advanced), false);
    assert.equal(matches(row({ title: 'Backend Engineer (Java/Spring)' }), L[r].advanced), false);
    assert.equal(matches(row({ title: 'AI Engineer - Women in Tech' }), L[r].advanced), false);
    assert.equal(matches(row({ title: "Women's Hiring Drive: ML Engineer" }), L[r].advanced), false);
    assert.equal(matches(row({ title: 'JavaScript / TypeScript Engineer' }), L[r].advanced), true, 'JavaScript is kept');
    assert.equal(matches(row({ title: 'AI Engineer' }), L[r].advanced), true);
  }
});

test('whole-word ops', () => {
  const g = (op, value) => ({ join: 'all', rules: [{ field: 'title', op, value }] });
  assert.equal(matches(row({ title: 'Senior Java Engineer' }), g('has_word', 'java')), true);
  assert.equal(matches(row({ title: 'Javascript Engineer' }), g('has_word', 'java')), false);
  assert.equal(matches(row({ title: 'Javascript Engineer' }), g('lacks_word', 'java|c++')), true);
  assert.equal(matches(row({ title: 'C++ Engineer' }), g('has_word', 'java|c++')), true);
});

test('a fit score (0-100, with its dimensions) feeds the fit field and its details; an old 1-10 one does not', () => {
  const j = enrich({ id: '1', region: 'india', title: 'AI Engineer', url: 'u' }, { score: 72, band: 'Good', dims: { technical: 80, experience: 70, discrepancy: 70 }, reason: 'good' });
  assert.equal(j.fit, 72);
  assert.equal(j.fitInfo.reason, 'good');
  assert.equal(enrich({ id: '2', region: 'india', title: 'x' }).fit, null);
  assert.equal(enrich({ id: '3', region: 'india', title: 'x', url: 'v' }, { score: 7, reason: 'old scale' }).fit, null);
});
