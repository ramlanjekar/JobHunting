import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enrich } from '../dashboard/lib/lists.mjs';

const row = (o) => enrich({ id: '1', region: 'india', company: 'X', title: 'AI Engineer', location: '', workplace: '', lpa: '', posted: '', found: '', source: 'ashby', status: 'new', ...o });

test('enrich infers workplace from location and maps regions', () => {
  assert.equal(row({ location: 'India · Remote' }).workplace, 'remote');
  assert.equal(row({ location: 'Pune (Hybrid)' }).workplace, 'hybrid');
  assert.equal(row({ location: 'Pune' }).workplace, 'unknown');
  assert.equal(row({ workplace: 'On-site' }).workplace, 'onsite');
  assert.equal(row({ region: 'us' }).region, 'world');
  assert.equal(row({ lpa: '' }).salary_lpa, null);
  assert.equal(row({ lpa: '42.5' }).salary_lpa, 42.5);
});

test('a fit score (0-100, with its dimensions) feeds the fit field and its details; an old 1-10 one does not', () => {
  const j = enrich({ id: '1', region: 'india', title: 'AI Engineer', url: 'u' }, { score: 72, band: 'Good', dims: { technical: 80, experience: 70, discrepancy: 70 }, reason: 'good' });
  assert.equal(j.fit, 72);
  assert.equal(j.fitInfo.reason, 'good');
  assert.equal(enrich({ id: '2', region: 'india', title: 'x' }).fit, null);
  assert.equal(enrich({ id: '3', region: 'india', title: 'x', url: 'v' }, { score: 7, reason: 'old scale' }).fit, null);
});
