// Profiles: one folder per person under profiles/<name>/ (profile.yml, cv.md, answers.yml,
// soft-filters.yml, resume).
// Pick one with --profile <name> or JH_PROFILE; with a single profile it is picked for you.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { ROOT } from './store.mjs';

export const PROFILES = path.join(ROOT, 'profiles');

export function listProfiles() {
  if (!fs.existsSync(PROFILES)) return [];
  return fs.readdirSync(PROFILES)
    .filter((d) => d !== 'example' && fs.existsSync(path.join(PROFILES, d, 'profile.yml')))
    .sort();
}

export function resolveProfileName(name = process.env.JH_PROFILE) {
  const all = listProfiles();
  if (name) {
    if (all.includes(name)) return name;
    throw new Error(`No profile "${name}". Profiles: ${all.join(', ') || '(none)'}. Create profiles/${name}/profile.yml (copy profiles/example/).`);
  }
  if (all.length === 1) return all[0];
  if (!all.length) throw new Error('No profile yet. Copy profiles/example/ to profiles/<name>/ or ask Claude to run CV intake.');
  throw new Error(`Several profiles (${all.join(', ')}). Pass --profile <name> or set JH_PROFILE.`);
}

const readYaml = (file, fallback) => (fs.existsSync(file) ? YAML.parse(fs.readFileSync(file, 'utf8')) ?? fallback : fallback);

/** Normalize answers.yml entries to { q: string[], a: string }. */
export function normalizeAnswers(list) {
  return (Array.isArray(list) ? list : [])
    .filter((e) => e && e.q != null && e.a != null && String(e.a).trim() !== '')
    .map((e) => ({ ...e, q: (Array.isArray(e.q) ? e.q : [e.q]).map(String).filter(Boolean), a: String(e.a) }));
}

export function loadProfile(name) {
  const n = resolveProfileName(name);
  const dir = path.join(PROFILES, n);
  const data = readYaml(path.join(dir, 'profile.yml'), {});
  const c = data.candidate || {};
  const [first, ...rest] = String(c.full_name || '').trim().split(/\s+/);
  const candidate = { ...c, first_name: c.first_name || first || '', last_name: c.last_name || rest.at(-1) || '' };
  const resolveFile = (p) => {
    if (!p) return null;
    const inDir = path.resolve(dir, p);
    if (fs.existsSync(inDir)) return inDir;
    const inRoot = path.resolve(ROOT, p);
    return fs.existsSync(inRoot) ? inRoot : null;
  };
  const answersPath = path.join(dir, 'answers.yml');
  return {
    name: n,
    dir,
    data,
    candidate,
    blocklist: (data.blocklist || []).map((s) => String(s).toLowerCase()),
    resume: resolveFile(c.resume_path || 'resume.pdf'),
    cvPath: path.join(dir, 'cv.md'),
    answersPath,
    answers: normalizeAnswers(readYaml(answersPath, [])),
    softFiltersPath: path.join(dir, 'soft-filters.yml'),
  };
}

// ---------- facts the hard filters check a posting against ----------
const said = (v) => String(v ?? '').trim().toLowerCase();
const strs = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).trim()).filter(Boolean);

/**
 * What a person can and can't meet, from a parsed profile.yml. A fact that is not written down is null (or an empty
 * list), and the rule that needs it then keeps the job: a filter never drops a job on a guess.
 *   years        full-time years of experience        joinNow     can start at once: true | false | null
 *   noticeDays   notice period in days                languages   languages they work in
 *   countries    countries they can work in without sponsorship
 *   blocked      companies they never want to see
 */
export function personFacts(data = {}) {
  const c = data?.candidate || {};
  const fit = data?.fit || {};
  const years = parseFloat(String(c.years_experience ?? '').replace(',', '.'));
  const notice = said(c.notice_period);
  const n = notice.match(/(\d+)\s*(day|week|month)?/);
  const immediate = /^(immediate|none|no notice)/.test(notice);
  const join = said(fit.can_join_immediately);
  return {
    years: Number.isFinite(years) && years >= 0 ? years : null,
    joinNow: /^(yes|true)\b/.test(join) || (!join && immediate) ? true : /^(no|false)\b/.test(join) ? false : null,
    noticeDays: n ? Number(n[1]) * ({ week: 7, month: 30 }[n[2]] || 1) : immediate ? 0 : null,
    languages: strs(fit.languages),
    countries: strs(fit.countries),
    blocked: strs(data?.blocklist),
  };
}
/** personFacts of a profile folder; null when there is no such profile (the rules then use their defaults). */
export function personOf(name) {
  const file = name && path.join(PROFILES, name, 'profile.yml');
  return file && fs.existsSync(file) ? personFacts(YAML.parse(fs.readFileSync(file, 'utf8')) || {}) : null;
}

// ---------- soft filters (profiles/<name>/soft-filters.yml) ----------
// Plain-language rules that Claude judges against the job description at apply time. Code only checks
// the file's shape so the dashboard can list the rules; it never evaluates them.
export const SOFT_VERDICTS = ['pass', 'fail', 'unclear'];

/** Check a parsed soft-filters.yml. Returns { rules: [{id, rule, if_not_mentioned}], errors: string[] }. */
export function validateSoftFilters(doc) {
  const errors = [];
  if (doc == null) return { rules: [], errors };
  if (typeof doc !== 'object' || Array.isArray(doc) || !Array.isArray(doc.rules)) return { rules: [], errors: ['the file needs a top-level `rules:` list'] };
  const seen = new Set();
  const rules = [];
  doc.rules.forEach((r, i) => {
    const at = `rule ${i + 1}`;
    if (!r || typeof r !== 'object') return errors.push(`${at}: not a mapping`);
    const id = String(r.id ?? '').trim();
    const text = typeof r.rule === 'string' ? r.rule.trim() : '';
    const inm = r.if_not_mentioned == null ? 'unclear' : String(r.if_not_mentioned).trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]*$/.test(id)) errors.push(`${at}: id must be a short lower-case slug (got "${id}")`);
    else if (seen.has(id)) errors.push(`${at}: duplicate id "${id}"`);
    if (!text) errors.push(`${at}${id ? ` (${id})` : ''}: rule text is missing`);
    if (!SOFT_VERDICTS.includes(inm)) errors.push(`${at}${id ? ` (${id})` : ''}: if_not_mentioned must be pass, fail or unclear`);
    seen.add(id);
    rules.push({ id, rule: text, if_not_mentioned: inm });
  });
  return { rules, errors };
}

/** Read a profile's soft-filters.yml: { path, exists, rules, errors }. */
export function loadSoftFilters(profile) {
  const file = profile.softFiltersPath;
  if (!fs.existsSync(file)) return { path: file, exists: false, rules: [], errors: [] };
  try {
    return { path: file, exists: true, ...validateSoftFilters(YAML.parse(fs.readFileSync(file, 'utf8'))) };
  } catch (e) {
    return { path: file, exists: true, rules: [], errors: [`not valid YAML: ${e.message.split('\n')[0]}`] };
  }
}

const ANSWERS_HEAD = '# Saved answers to application questions (see profiles/example/answers.yml).\n';

/** answers.yml text: one block entry per answer, its phrase list inline (`q: [a, b]`). */
function dumpAnswers(list) {
  const doc = new YAML.Document(list);
  YAML.visit(doc, { Seq(_, node, path) { if (path.length > 1) node.flow = true; } });
  return ANSWERS_HEAD + doc.toString({ lineWidth: 120, flowCollectionPadding: false });
}

/** Remove the saved answer whose phrases include any of `phrases`. Returns true if one was removed. */
export function removeAnswer(profile, phrases) {
  const raw = readYaml(profile.answersPath, []);
  const list = Array.isArray(raw) ? raw : [];
  const key = (s) => String(s).toLowerCase().trim();
  const want = phrases.map(key);
  const keep = list.filter((e) => ![].concat(e.q).map(key).some((q) => want.includes(q)));
  if (keep.length === list.length) return false;
  fs.writeFileSync(profile.answersPath, dumpAnswers(keep));
  return true;
}

/** Add (or replace) a saved answer. phrases: string[] matched against question labels. */
export function saveAnswer(profile, phrases, answer, note) {
  const raw = readYaml(profile.answersPath, []);
  const list = Array.isArray(raw) ? raw : [];
  const key = (s) => String(s).toLowerCase().trim();
  const same = list.findIndex((e) => [].concat(e.q).map(key).some((q) => phrases.map(key).includes(q)));
  const entry = { q: phrases, a: answer, ...(note ? { note } : {}) };
  if (same >= 0) list[same] = entry;
  else list.push(entry);
  fs.writeFileSync(profile.answersPath, dumpAnswers(list));
  return entry;
}
