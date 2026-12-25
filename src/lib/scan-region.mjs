// `npm run scan -- --region india|world`: a scan for one region only. Sources that cannot hold a job of that region
// are not read at all; from the others only that region's jobs are saved.
import { regionOf } from './filters.mjs';

const NAMES = { india: 'india', in: 'india', world: 'world', outside: 'world', abroad: 'world', 'outside-india': 'world', us: 'world' };
/** 'india', 'world', or null for both. Throws on anything else. */
export function parseRegion(v) {
  const k = String(v ?? '').trim().toLowerCase();
  if (v == null || k === 'all' || k === 'both') return null;
  if (!NAMES[k]) throw new Error(`--region must be india, world or all (got ${v}).`);
  return NAMES[k];
}

// Boards and sites that list only jobs in India.
const INDIA_BOARDS = ['internshala', 'instahyre'];
const INDIA_SITES = ['naukri'];
const PLACE_KNOWN = /\p{L}/u;

/** The Job Sites and boards settings less what this region doesn't need: { sites, boards, skipped: [...] }. */
export function narrowSources(region, sites = {}, boards = {}) {
  if (!region) return { sites, boards, skipped: [] };
  const skipped = [];
  // A search that names a place finds jobs of that place; one that names none can find both.
  const searches = (sites.searches || []).filter((s) => !PLACE_KNOWN.test(s.location || '') || regionOf({ location: s.location }) === region || /remote|worldwide|anywhere/i.test(s.location));
  const cut = (sites.searches || []).length - searches.length;
  if (cut) skipped.push(`${cut} Job Sites search${cut === 1 ? '' : 'es'}`);
  let out = { ...sites, searches };
  let b = boards;
  if (region === 'world') {
    const noIndia = (list) => list?.filter((x) => !INDIA_SITES.includes(x));
    if (sites.defaults?.sites?.some((x) => INDIA_SITES.includes(x))) skipped.push('Naukri');
    out = { ...out, defaults: { ...sites.defaults, ...(sites.defaults?.sites ? { sites: noIndia(sites.defaults.sites) } : {}) }, searches: searches.map((s) => (s.sites ? { ...s, sites: noIndia(s.sites) } : s)).filter((s) => !s.sites || s.sites.length) };
    b = Object.fromEntries(Object.entries(boards).map(([k, c]) => [k, INDIA_BOARDS.includes(k) ? { ...c, enabled: false } : c]));
    skipped.push(...INDIA_BOARDS.filter((k) => boards[k] && boards[k].enabled !== false));
  }
  if (!out.searches.length || out.defaults?.sites?.length === 0) out = { ...out, searches: [], enabled: false };
  return { sites: out, boards: b, skipped };
}
