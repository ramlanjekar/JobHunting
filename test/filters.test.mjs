import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTitleFilter, buildLocationFilter, buildSalaryFilter, toLpa } from '../src/lib/filters.mjs';
import { annualize } from '../src/providers/index.mjs';

const title = buildTitleFilter({ positive: ['AI', 'GenAI', 'Gen AI', 'Agentic'], negative: ['word:Intern'] });
const loc = buildLocationFilter({
  cities: ['Pune'],
  remote: { allowed_regions: ['India', 'United States', 'US', 'Global'], blocked_regions: ['Europe', 'UK', 'Germany', 'Canada'] },
});

test('title keywords', () => {
  assert.ok(title('Senior AI Engineer').ok);
  assert.ok(title('Gen-AI Developer').ok);
  assert.ok(title('Agentic Systems Engineer').ok);
  assert.ok(title('AI/ML Engineer').ok);
  assert.equal(title('Maintenance Technician').ok, false);
  assert.equal(title('AI Intern').ok, false);
  assert.ok(title('AI Internal Tools Engineer').ok);
});

test('location: Pune any mode, remote by region', () => {
  assert.ok(loc({ location: 'Pune, Maharashtra', workplace: 'onsite' }).ok);
  assert.ok(loc({ location: 'Pune, IN' }).ok);
  assert.equal(loc({ location: 'Bengaluru, India', workplace: 'hybrid' }).ok, false);
  assert.ok(loc({ location: 'Remote - India' }).ok);
  assert.ok(loc({ location: 'Remote (US)' }).ok);
  assert.ok(loc({ location: 'Remote', workplace: 'remote' }).ok);
  assert.equal(loc({ location: 'Remote - Germany' }).ok, false);
  assert.ok(loc({ location: 'Canada · United States · Remote' }).ok);
  assert.equal(loc({ location: 'San Francisco, CA' }).ok, false);
  assert.equal(loc({ location: '' }).ok, false);
});

test('salary floor in LPA, missing kept', () => {
  const s = buildSalaryFilter({ min_lpa: 18, fx_to_inr: { USD: 88 } });
  assert.ok(s({ salary: null }).ok);
  assert.ok(s({ salary: { min: 1500000, max: 2500000, currency: 'INR' } }).ok);
  assert.equal(s({ salary: { min: 800000, max: 1200000, currency: 'INR' } }).ok, false);
  assert.ok(s({ salary: { min: 100000, max: 150000, currency: 'USD' } }).ok);
  assert.equal(toLpa({ min: 1, max: 2000000, currency: 'INR' }), 20);
});

test('annualize monthly / hourly', () => {
  assert.deepEqual(annualize(100000, 150000, 'inr', 'per month'), { min: 1200000, max: 1800000, currency: 'INR', period: 'year' });
  assert.equal(annualize(50, null, 'USD', '1 HOUR').max, 104000);
});
