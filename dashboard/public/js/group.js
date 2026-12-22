// The last list step: postings of one role (job.role, src/lib/roles.mjs) become one row. Pure, so tests can load it.
const ALIAS = { us: 'United States', usa: 'United States', 'u.s.': 'United States', uk: 'United Kingdom', uae: 'United Arab Emirates' };

/** "Germany; Remote", "Remote, Poland" -> ["Germany"], ["Poland"]. The Mode column already says remote. */
export function placesOf(location) {
  const out = String(location || '').split(/\s*[;·]\s*/)
    .map((p) => p.replace(/\(remote\)/i, '').replace(/^remote\b\s*[-–,:]?\s*/i, '').replace(/\s*[-–,]\s*remote$/i, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean).map((p) => ALIAS[p.toLowerCase()] || p);
  return out.length ? out : [String(location || '').trim() || 'Location not given'];
}
export function allPlaces(jobs) {
  const seen = new Map();
  for (const j of jobs) for (const p of placesOf(j.location)) if (!seen.has(p.toLowerCase())) seen.set(p.toLowerCase(), p);
  return [...seen.values()];
}

/** "Engineering Manager – Indonesia" posted in Indonesia -> "Engineering Manager": the ending only repeats the location. */
export function baseTitle(title, location) {
  const m = /^(.+?)\s+[-–—|]\s*([^-–—|]+)$/.exec(String(title || '').trim());
  const words = (s) => ` ${String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  return m && words(m[2]).trim() && words(location).includes(words(m[2])) ? m[1].trim() : String(title || '');
}

export const membersOf = (row) => row.members || [row];

/** Jobs -> rows. A grouped row is its best-scored posting plus `members` (every posting) and all the places. */
export function groupRows(jobs) {
  const by = new Map();
  for (const j of jobs) { const k = j.role || `job:${j.id}`; if (!by.has(k)) by.set(k, []); by.get(k).push(j); }
  return [...by.values()].map((g) => {
    if (g.length === 1) return g[0];
    const members = g.slice().sort((a, b) => placesOf(a.location)[0].localeCompare(placesOf(b.location)[0]));
    const live = g.filter((j) => !j.gone); // a posting whose page is gone never stands for the role while another is open
    const best = (live.length ? live : g).reduce((m, j) => ((j.fit ?? -1) > (m.fit ?? -1) ? j : m));
    const newest = g.reduce((m, j) => ((j.posted_days ?? 9999) < (m.posted_days ?? 9999) ? j : m));
    const found = g.reduce((m, j) => (String(j.found) > String(m.found) ? j : m));
    const lead = g.find((j) => j.view === 'queued') || g.find((j) => j.view === 'applied' && j.app) || g.find((j) => j.view === 'evaluated') || best;
    return {
      ...best, members, title: new Set(g.map((j) => j.title.trim())).size > 1 ? baseTitle(best.title, best.location) : best.title, location: allPlaces(members).join(' · '),
      posted: newest.posted, posted_days: newest.posted_days, found: found.found, found_days: found.found_days,
      view: lead.view, queueState: lead.queueState, app: lead.app, appliedVia: lead.appliedVia,
      note: g.map((j) => j.note).filter(Boolean).join(' / '),
    };
  });
}
