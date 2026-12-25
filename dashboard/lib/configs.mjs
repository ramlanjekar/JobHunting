// Read and change the YAML configs. Changes are patched into the file text in place, so every
// line that did not change (comments, alignment, flow lists) stays exactly as it was.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { ROOT, activeProfile } from '../../src/lib/store.mjs';
import { searchRel, scanSettings } from '../../src/lib/settings.mjs';
import { detectProvider } from '../../src/providers/index.mjs';
import { filtersOff, hardFiltersFor } from '../../src/lib/hardfilters.mjs';

const file = (rel) => path.join(ROOT, rel);
// The selected person's search file (profiles/<name>/search/<f>); read from the example until they have one.
const mine = (f) => {
  const rel = searchRel(activeProfile() || 'example', f);
  if (!fs.existsSync(file(rel)) && fs.existsSync(file(searchRel('example', f)))) {
    fs.mkdirSync(path.dirname(file(rel)), { recursive: true });
    fs.copyFileSync(file(searchRel('example', f)), file(rel));
  }
  return rel;
};
export const readDoc = (rel) => YAML.parseDocument(fs.existsSync(file(rel)) ? fs.readFileSync(file(rel), 'utf8') : '');
export const readPlain = (rel) => readDoc(rel).toJS() || {};

const scalar = (v) => (typeof v === 'string' ? YAML.stringify(v, { lineWidth: 0 }).trim() : String(v));
const inline = (v) => (Array.isArray(v) ? `[${v.map(scalar).join(', ')}]` : scalar(v));

/** A list written one item per line: take out and add only the items that changed, so its comments and grouping stay. */
function patchBlockList(text, node, value) {
  const want = value.map(String);
  const items = node.items.map((i) => ({ v: String(i.value ?? i), at: i.range[0], end: i.range[1] }));
  const lineOf = (at) => text.lastIndexOf('\n', at - 1) + 1;
  const lineEnd = (at) => { const i = text.indexOf('\n', at); return i < 0 ? text.length : i + 1; };
  const have = new Set(items.map((i) => i.v));
  const last = items.at(-1);
  const start = lineOf(last.at);
  const edits = items.filter((i) => !want.includes(i.v)).map((i) => ({ start: lineOf(i.at), end: lineEnd(i.end), text: '' }));
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const added = want.filter((v) => !have.has(v)).map((v) => `${text.slice(start, text.indexOf('-', start))}- ${scalar(v)}${nl}`).join('');
  const at = lineEnd(last.end);
  if (added) edits.push({ start: at, end: at, text: (text[at - 1] === '\n' ? '' : nl) + added });
  return edits;
}

/** Set values at key paths by replacing only their text. Paths whose key is missing are added with the Document API. */
export function patchYaml(rel, edits) {
  let text = fs.existsSync(file(rel)) ? fs.readFileSync(file(rel), 'utf8') : '';
  const doc = YAML.parseDocument(text);
  const spans = [];
  const missing = [];
  for (const { path: p, value } of edits) {
    const node = doc.getIn(p, true);
    if (YAML.isSeq(node) && !node.flow && node.items.length && node.items.every(YAML.isScalar) && Array.isArray(value) && value.length) spans.push(...patchBlockList(text, node, value));
    else if (node && YAML.isSeq(node) && !node.flow) spans.push({ start: node.range[0], end: node.range[1], text: `${inline(value)}\n` });
    else if (node && node.range) spans.push({ start: node.range[0], end: node.range[1], text: inline(value) });
    else missing.push({ p, value });
  }
  spans.sort((a, b) => b.start - a.start);
  for (const sp of spans) text = text.slice(0, sp.start) + sp.text + text.slice(sp.end);
  if (missing.length) {
    const d2 = YAML.parseDocument(text);
    for (const m of missing) d2.setIn(m.p, m.value);
    text = d2.toString({ lineWidth: 0, flowCollectionPadding: false });
  }
  if (YAML.parseDocument(text).errors.length) throw new Error(`Edit would break ${rel}; nothing written`);
  fs.writeFileSync(file(rel), text);
}

// ---------- search.yml (the person's scan filters) ----------
export function searchConfig() {
  const s = readPlain(mine('search.yml'));
  return {
    titlePositive: s.title?.positive || [],
    titleNegative: s.title?.negative || [],
    titleDrop: s.title?.drop || [],
    titleKeepIf: s.title?.keep_if || [],
    cities: s.location?.cities || [],
    remoteAllow: s.location?.remote?.allow !== false,
    allowedRegions: s.location?.remote?.allowed_regions || [],
    blockedRegions: s.location?.remote?.blocked_regions || [],
    unspecifiedKeep: (s.location?.remote?.unspecified_region || 'keep') === 'keep',
    keepUnknownLocation: !!s.location?.keep_unknown_location,
    minLpa: s.salary?.min_lpa ?? 0,
    keepMissingSalary: s.salary?.keep_missing !== false,
    maxAgeDays: s.max_posting_age_days ?? null,
  };
}

export function saveSearchConfig(c) {
  const cur = searchConfig();
  c = { ...cur, ...c }; // a field the page did not send stays as it is
  const list = (v) => (Array.isArray(v) ? v.map(String).map((x) => x.trim()).filter(Boolean) : []);
  const num = (v, d) => (v === '' || v == null || isNaN(Number(v)) ? d : Number(v));
  const want = {
    titlePositive: [['title', 'positive'], list(c.titlePositive)],
    titleNegative: [['title', 'negative'], list(c.titleNegative)],
    titleDrop: [['title', 'drop'], list(c.titleDrop)],
    titleKeepIf: [['title', 'keep_if'], list(c.titleKeepIf)],
    cities: [['location', 'cities'], list(c.cities)],
    remoteAllow: [['location', 'remote', 'allow'], !!c.remoteAllow],
    allowedRegions: [['location', 'remote', 'allowed_regions'], list(c.allowedRegions)],
    blockedRegions: [['location', 'remote', 'blocked_regions'], list(c.blockedRegions)],
    unspecifiedKeep: [['location', 'remote', 'unspecified_region'], !!c.unspecifiedKeep, c.unspecifiedKeep ? 'keep' : 'drop'],
    keepUnknownLocation: [['location', 'keep_unknown_location'], !!c.keepUnknownLocation],
    minLpa: [['salary', 'min_lpa'], num(c.minLpa, 0)],
    keepMissingSalary: [['salary', 'keep_missing'], !!c.keepMissingSalary],
    maxAgeDays: [['max_posting_age_days'], num(c.maxAgeDays, 180)],
  };
  // Only what changed is written.
  const edits = Object.entries(want)
    .filter(([k, [, v]]) => JSON.stringify(cur[k]) !== JSON.stringify(v))
    .map(([, [p, v, raw]]) => ({ path: p, value: raw ?? v }));
  if (edits.length) patchYaml(mine('search.yml'), edits);
  return searchConfig();
}

/** Hard filters switched off (search.yml `filters_off`). */
const filterKeys = () => hardFiltersFor(activeProfile()).map((f) => f.key);
export const filtersOffNow = () => filtersOff(readPlain(mine('search.yml')), filterKeys());
export function saveFiltersOff(off) {
  const keys = filterKeys().filter((k) => off.includes(k));
  const rel = mine('search.yml');
  if (!readDoc(rel).has('filters_off')) {
    // First time: add the key with a comment, as one line, so later saves replace only its value.
    const text = fs.existsSync(file(rel)) ? fs.readFileSync(file(rel), 'utf8') : '';
    fs.writeFileSync(file(rel), `${text.replace(/\n*$/, '\n')}\n# Hard filters switched off on the dashboard (Jobs page, "Refresh list").\nfilters_off: ${inline(keys)}\n`);
  } else patchYaml(rel, [{ path: ['filters_off'], value: keys }]);
  return filtersOffNow();
}

// ---------- sources ----------
const BOARD_INFO = {
  internshala: { label: 'Internshala', kind: 'Job board · India' },
  hackernews: { label: 'Hacker News', kind: 'Job board' },
  wellfound: { label: 'Wellfound', kind: 'Job board' },
};

export function sources(lastScan) {
  const { companies = [] } = readPlain(mine('companies.yml'));
  const boards = readPlain(mine('boards.yml'));
  const sites = readPlain(mine('job-sites.yml'));
  const found = lastScan?.bySource || {};
  const matched = lastScan?.matchedBy || {};
  // "greenhouse 36 companies 14.2s (0.4s each)" from the scan's "Time by source" line -> { greenhouse: '0.4s each' }
  const time = Object.fromEntries(String(lastScan?.timeBySource || '').split(', ').map((p) => p.match(/^(\S+) .*\((\S+) each\)$/)).filter(Boolean).map((m) => [m[1], `${m[2]} each`]));
  const sum = (pred, m) => Object.entries(m).filter(([k]) => pred(k)).reduce((a, [, v]) => a + v, 0);
  const ats = {};
  for (const c of companies) {
    const p = detectProvider(c) || 'unknown';
    ats[p] ||= { total: 0, on: 0 };
    ats[p].total++;
    if (c.enabled !== false) ats[p].on++;
  }
  const rows = Object.entries(ats).sort((a, b) => b[1].total - a[1].total).map(([p, n]) => ({
    id: `ats:${p}`, name: p[0].toUpperCase() + p.slice(1), kind: 'Company ATS', covers: `companies.yml · ${n.on}/${n.total} on`, time: time[p] || null,
    found: found[p] ?? null, matched: matched[p] ?? null, toggle: null,
  }));
  for (const [b, info] of Object.entries(BOARD_INFO)) {
    if (!(b in boards)) continue;
    rows.push({ id: `board:${b}`, name: info.label, kind: info.kind, covers: describeBoard(b, { ...(scanSettings().boards[b] || {}), ...boards[b] }), found: found[b] ?? null, matched: matched[b] ?? null, toggle: boards[b]?.enabled !== false, time: time[b] || null });
  }
  const siteList = sites.sites || [];
  rows.push({
    id: 'sites', name: 'Job Sites', kind: 'Indeed · Naukri · LinkedIn (powered by JobSpy)', covers: `${siteList.join(' · ')} · ${(sites.searches || []).length} searches`,
    found: sum((k) => k.startsWith('jobspy:'), found) || null, matched: sum((k) => k.startsWith('jobspy:'), matched) || null, toggle: sites.enabled === true,
    time: Object.entries(time).filter(([k]) => k.startsWith('jobspy:')).map(([k, v]) => `${k.slice(7)} ${v}`).join(' · ') || null,
  });
  return { rows, companies: companies.length, companiesOn: companies.filter((c) => c.enabled !== false).length, boardsOn: Object.keys(BOARD_INFO).filter((b) => boards[b] && boards[b].enabled !== false).length, sitesOn: sites.enabled === true, siteCount: siteList.length };
}

function describeBoard(b, cfg = {}) {
  if (b === 'internshala') return `${(cfg.searches || []).length} searches · ≤${cfg.max_pages || '?'} pages`;
  if (b === 'hackernews') return 'latest “Who is hiring?”';
  if (b === 'wellfound') return `${(cfg.searches || []).length || 'role + location'} searches`;
  return '';
}

export function toggleSource(id, on) {
  if (id === 'sites' || id === 'jobspy') {
    patchYaml(mine('job-sites.yml'), [{ path: ['enabled'], value: !!on }]);
  } else if (id.startsWith('board:')) {
    const b = id.slice(6);
    patchYaml(mine('boards.yml'), [{ path: [b, 'enabled'], value: !!on }]);
  } else throw new Error('Company ATS sources are turned on and off per company in companies.yml');
}

export function addCompany({ name, careers_url, notes }) {
  if (!name || !/^https:\/\//.test(careers_url || '')) throw new Error('Give a company name and its https careers URL');
  if (!detectProvider({ careers_url })) throw new Error('That URL is not a Greenhouse, Lever, Ashby, Workable or Workday board');
  const rel = mine('companies.yml');
  const { companies = [] } = readPlain(rel);
  if (companies.some((c) => c.careers_url === careers_url)) throw new Error(`${careers_url} is already in companies.yml`);
  // Append an entry at the end of the list, in the file's own style.
  let text = fs.readFileSync(file(rel), 'utf8').replace(/\s*$/, '\n');
  text += `\n  - name: ${scalar(name)}\n    careers_url: ${careers_url}\n${notes ? `    notes: ${scalar(notes)}\n` : ''}`;
  const after = YAML.parse(text)?.companies || [];
  if (after.length !== companies.length + 1 || after.at(-1).careers_url !== careers_url) throw new Error(`Could not add it safely; add it to ${rel} by hand`);
  fs.writeFileSync(file(rel), text);
}

// ---------- profile.yml ----------
export function setCandidate(profileDir, key, value) {
  patchYaml(path.relative(ROOT, path.join(profileDir, 'profile.yml')), [{ path: ['candidate', key], value }]);
}
