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
