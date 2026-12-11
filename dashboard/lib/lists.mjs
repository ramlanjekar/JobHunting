// Per-region list rules, one file per person (profiles/<name>/search/lists.yml): the scan keeps a job at all; the basic rule puts it in
// its region's Basic list; the advanced rule (on top of basic) picks the Advanced list.
//
// A rule is a group { join: any|all, rules: [leaf | group] }; a leaf is { field, op, value }.
// An empty or missing advanced rule means "not defined yet": the Advanced list stays empty.
// Before either rule, the hard filters (src/lib/hardfilters.mjs: location, salary, age, fake, description rules)
// take a job out of the Basic list, the description rules out of the Advanced list; the ones switched off in search.yml `filters_off` don't count.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { ROOT, activeProfile } from '../../src/lib/store.mjs';
import { plausibleLpa } from '../../src/lib/filters.mjs';
import { searchConfig as rawSearch } from '../../src/lib/settings.mjs';
import { buildHardFilter, filtersOff, active, saveVerdicts, ADVANCED_KEYS } from '../../src/lib/hardfilters.mjs';

/** The person's lists.yml (the active profile's unless one is named); the example's when they have none yet. */
export function listsFile(profile = activeProfile(), { forWrite = false } = {}) {
  const own = profile && path.join(ROOT, 'profiles', profile, 'search', 'lists.yml');
  if (own && (forWrite || fs.existsSync(own))) return own;
  return path.join(ROOT, 'profiles', 'example', 'search', 'lists.yml');
}

export const FIELDS = {
  location: { label: 'Location', type: 'text' },
  workplace: { label: 'Workplace', type: 'enum', values: ['remote', 'hybrid', 'onsite', 'unknown'] },
  company: { label: 'Company', type: 'text' },
  title: { label: 'Title', type: 'text' },
  source: { label: 'Source', type: 'text' },
  salary_lpa: { label: 'Salary (LPA)', type: 'number' },
  posted_days: { label: 'Posted (days ago)', type: 'number' },
  found_days: { label: 'Found (days ago)', type: 'number' },
  fit: { label: 'Fit score (0-100)', type: 'number' },
};
export const OPS = {
  text: { contains: 'contains', not_contains: 'does not contain', has_word: 'has the word', lacks_word: 'does not have the word', is: 'is', is_not: 'is not' },
  enum: { is: 'is', is_not: 'is not' },
  number: { gte: 'at least', lte: 'at most', gte_or_missing: 'at least (or missing)', lte_or_missing: 'at most (or missing)' },
};

const DEFAULT = {
  india: {
    basic: { join: 'any', rules: [{ field: 'location', op: 'contains', value: 'Pune' }, { field: 'workplace', op: 'is', value: 'remote' }] },
    advanced: { join: 'all', rules: [] },
  },
  world: {
    basic: { join: 'all', rules: [{ field: 'workplace', op: 'is', value: 'remote' }] },
    advanced: { join: 'all', rules: [] },
  },
};

const HEAD = `# Region lists shown in the dashboard. Edited from the dashboard's Filters page.
# india = data/profiles/<name>/pipeline-india.tsv, world = pipeline-world.tsv (rest of world).
# A rule is { join: any|all, rules: [...] }; each rule is { field, op, value } or another group.
# Fields: ${Object.keys(FIELDS).join(', ')}.
# Ops: contains, not_contains, has_word, lacks_word (whole word: "java" never matches "JavaScript"), is, is_not (text); gte, lte, gte_or_missing, lte_or_missing (numbers).
# advanced applies on top of basic; with no rules the Advanced list is empty ("not defined yet").
`;

export function loadLists(profile) {
  const f = listsFile(profile);
  if (!fs.existsSync(f)) return structuredClone(DEFAULT);
  const y = YAML.parse(fs.readFileSync(f, 'utf8')) || {};
  const out = structuredClone(DEFAULT);
  for (const r of ['india', 'world']) for (const k of ['basic', 'advanced']) if (y[r]?.[k]) out[r][k] = clean(y[r][k]);
  return out;
}

export function saveLists(lists, profile) {
  const out = {};
  for (const r of ['india', 'world']) out[r] = { basic: clean(lists[r]?.basic), advanced: clean(lists[r]?.advanced) };
  const f = listsFile(profile, { forWrite: true });
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, HEAD + YAML.stringify(out));
  return out;
}

function clean(g) {
  if (!g || typeof g !== 'object') return { join: 'all', rules: [] };
  const rules = (Array.isArray(g.rules) ? g.rules : [])
    .map((r) => (r && r.rules ? clean(r) : r && FIELDS[r.field] ? { field: r.field, op: String(r.op), value: r.value ?? '' } : null))
    .filter((r) => r && (!r.rules || r.rules.length));
  return { join: g.join === 'any' ? 'any' : 'all', rules };
}

const daysSince = (d) => (d && !isNaN(Date.parse(d)) ? Math.floor((Date.now() - Date.parse(d)) / 86400000) : null);

/** Pipeline row + derived fields the rules and the page use. */
export function enrich(row, fit) {
  const loc = row.location || '';
  let wp = String(row.workplace || '').toLowerCase().replace(/[^a-z]/g, '');
  if (wp === 'onsite' || wp === 'office' || wp === 'inoffice') wp = 'onsite';
  if (!wp) wp = /remote/i.test(loc) ? 'remote' : /hybrid/i.test(loc) ? 'hybrid' : 'unknown';
  return {
    ...row,
    region: row.region === 'india' ? 'india' : 'world',
    workplace: wp,
    salary_lpa: row.lpa === '' || row.lpa == null || isNaN(Number(row.lpa)) ? null : plausibleLpa(Number(row.lpa), row.source),
    posted_days: daysSince(row.posted),
    found_days: daysSince(row.found),
    fit: fit?.dims ? fit.score : null, // 0-100 from src/lib/fit.mjs; older 1-10 scores count as not scored
    fitInfo: fit || null,
  };
}

function leaf(job, { field, op, value }) {
  const v = job[field];
  const type = FIELDS[field]?.type;
  if (type === 'number') {
    const n = Number(value);
    if (v == null) return op.endsWith('_or_missing');
    if (op.startsWith('gte')) return v >= n;
    if (op.startsWith('lte')) return v <= n;
    return false;
  }
  const a = String(v ?? '').toLowerCase();
  const terms = String(value ?? '').toLowerCase().split(/\s*[|,]\s*/).filter(Boolean); // "Pune|Mumbai" = either
  // Whole word: letters or digits on neither side, so "java" is not found in "JavaScript" but is in "Java/Spring".
  const word = (t) => new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(a);
  switch (op) {
    case 'has_word': return terms.some(word);
    case 'lacks_word': return !terms.some(word);
    case 'contains': return terms.some((t) => a.includes(t));
    case 'not_contains': return !terms.some((t) => a.includes(t));
    case 'is': return terms.some((t) => a === t);
    case 'is_not': return !terms.some((t) => a === t);
    default: return false;
  }
}

export function matches(job, group) {
  if (!group?.rules?.length) return null; // not defined
  const test = (r) => (r.rules ? matches(job, r) !== false : leaf(job, r));
  return group.join === 'any' ? group.rules.some(test) : group.rules.every(test);
}

/** Mark each job with inBasic / inAdvanced for its region. A job failing a hard filter that is on (j.hard) is out. */
export function classify(jobs, lists, off = []) {
  return jobs.map((j) => {
    const L = lists[j.region];
    const on = active(j.hard || [], off);
    const hardOut = on.filter((d) => !ADVANCED_KEYS.includes(d.key)); // location, salary, age, fake: out of Basic
    const advOut = on.filter((d) => ADVANCED_KEYS.includes(d.key)); // description rules: out of Advanced only
    const basicRule = matches(j, L.basic) !== false; // no basic rule = everything
    const inBasic = !hardOut.length && basicRule;
    const adv = matches(j, L.advanced);
    return { ...j, hardOut, advOut, basicRule, advRule: adv === true, inBasic, inAdvanced: inBasic && adv === true && !advOut.length };
  });
}

/** Pipeline rows -> the jobs the dashboard lists: enriched, every hard filter run, classified. */
export function listJobs(rows, { profile = activeProfile(), fits = {}, lists = loadLists(profile) } = {}) {
  const search = rawSearch(profile);
  const hardOf = buildHardFilter(search);
  const jobs = classify(rows.map((r) => enrich({ ...r, hard: hardOf(r) }, fits[r.url])), lists, filtersOff(search));
  saveVerdicts();
  return jobs;
}
