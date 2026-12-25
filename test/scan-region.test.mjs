import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRegion, narrowSources } from '../src/lib/scan-region.mjs';

const sites = { enabled: true, defaults: { sites: ['indeed', 'naukri', 'linkedin'] }, searches: [
  { term: 'a', location: 'Pune, Maharashtra' }, { term: 'b', location: 'Berlin, Germany' },
  { term: 'c', location: 'Worldwide', remote: true, sites: ['linkedin'] }, { term: 'd' }, { term: 'e', location: 'Germany', sites: ['naukri'] },
] };
const boards = { internshala: { enabled: true }, instahyre: { enabled: false }, wellfound: { enabled: true }, aihawk: {} };
const terms = (r) => r.sites.searches.map((s) => s.term).join('');

test('scan region: names people use, and a clear error for the rest', () => {
  assert.deepEqual([undefined, null, 'all', 'India', 'world', 'outside'].map(parseRegion), [null, null, null, 'india', 'world', 'world']);
  assert.throws(() => parseRegion('mars'), /india, world or all/);
});

test('scan region: only sources that cannot hold the region are left out', () => {
  assert.equal(narrowSources(null, sites, boards).sites, sites);
  const india = narrowSources('india', sites, boards);
  assert.equal(terms(india), 'acd'); // a search that names no place, or the whole world, may still find India jobs
  assert.equal(india.boards, boards);
  const world = narrowSources('world', sites, boards);
  assert.equal(terms(world), 'bcd');
  assert.deepEqual(world.sites.defaults.sites, ['indeed', 'linkedin']);
  assert.equal(world.boards.internshala.enabled, false);
  assert.notEqual(world.boards.wellfound.enabled, false);
  assert.ok(world.skipped.includes('Naukri') && world.skipped.includes('internshala') && !world.skipped.includes('instahyre'));
});

test('scan region: no search left for the region switches Job Sites off for this scan', () => {
  const r = narrowSources('world', { enabled: true, defaults: {}, searches: [{ term: 'a', location: 'India' }] }, {});
  assert.equal(r.sites.enabled, false);
});
