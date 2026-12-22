// The hard filters. Two kinds (2026-12-21):
//
//   cheap (`buildCheapFilter`): title, location, salary floor and posting age, from search.yml. They need nothing but
//     the row, so the scan runs them first and never saves a job that fails one. The dashboard runs them again,
//     since a saved job gets older and the rules can change.
//   the rest needs the description or the web, so it runs only on saved jobs, when the dashboard builds its lists:
//   fake / junk postings (src/lib/fakefilter.mjs)
//   closed postings, only with proof (src/lib/closed.mjs)
//   description rules (src/lib/jd-rules.mjs): experience, sponsorship, language, joiner, part_time, remote_only_abroad
//
// A switched-off filter is listed in search.yml `filters_off`. Every check runs whatever is switched off, so the
// dashboard can show how many jobs each one catches; `active(drops, off)` keeps the ones that count.
// Description verdicts are cached in data/jd-verdicts.json, keyed by posting URL; the cache is thrown away when
// the rule files change.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DATA, logActivity } from './store.mjs';
import { buildTitleFilter, buildLocationFilter, buildAgeFilter, keywordRegex } from './filters.mjs';
import { judgeJob } from './fakefilter.mjs';
import { RULES } from './jd-rules.mjs';
import { readJd } from './jd.mjs';
import { closedMap } from './closed.mjs';

export const HARD_FILTERS = [
  { key: 'location', group: 'search', label: 'Location', hint: 'Places in search.yml `location`' },
  { key: 'title', group: 'search', label: 'Title rules', hint: 'search.yml `title`: no `positive` keyword, a `negative` one, or one in `drop` (unless it also names one in `keep_if`)' },
  { key: 'salary', group: 'search', label: 'Salary floor', hint: 'Posted salary under search.yml `salary.min_lpa` (top of the range)' },
  { key: 'age', group: 'search', label: 'Posting age', hint: 'Posted more than search.yml `max_posting_age_days` ago' },
  { key: 'closed', group: 'check', label: 'Closed posting', hint: 'Proven closed by the last scan: gone from the company\'s live job board and its own page, or the site says it was taken down' },
  { key: 'fake', group: 'check', label: 'Fake or junk posting', hint: 'Fee demands, open applications, scam pitches, WhatsApp-only contact' },
  { key: 'experience', group: 'jd', label: 'Years of experience', hint: 'The description firmly asks 3+ years (4+ when it hedges)' },
  { key: 'sponsorship', group: 'jd', label: 'No visa sponsorship', hint: 'Jobs abroad: no sponsorship, citizens only, clearance' },
  { key: 'language', group: 'jd', label: 'Other language', hint: 'Another language required, or the description is not in English' },
  { key: 'joiner', group: 'jd', label: 'Immediate joiners', hint: 'Immediate joiners only, or a notice period of 30 days or less' },
  { key: 'part_time', group: 'jd', label: 'Part-time or gig', hint: 'Part-time, freelance, gig or a few hours a week' },
  { key: 'remote_only_abroad', group: 'jd', label: 'Remote, not from India', hint: 'Remote but limited to a region that leaves India out' },
];
export const HARD_KEYS = HARD_FILTERS.map((f) => f.key);
const JD_KEYS = HARD_FILTERS.filter((f) => f.group === 'jd').map((f) => f.key);

/** The switched-off filter keys from a search.yml object. */
export const filtersOff = (search = {}) => (Array.isArray(search.filters_off) ? search.filters_off.map(String).filter((k) => HARD_KEYS.includes(k)) : []);
/** The drops that count with these filters switched off. */
export const active = (drops, off = []) => drops.filter((d) => !off.includes(d.key));

// ---------- language of a description ----------
const STOP = {
  english: /\b(the|and|you|with|our|will|for|are|this|your)\b/gi,
  german: /\b(und|der|die|das|wir|sie|mit|für|ist|nicht|ein|eine|bei|auf)\b/gi,
  french: /\b(et|le|la|les|des|vous|nous|avec|pour|est|une|dans|sur)\b/gi,
  spanish: /\b(y|los|las|del|para|con|una|nuestro|nuestra|usted|tienes|experiencia|trabajo)\b/gi,
  portuguese: /\b(não|você|para|uma|nosso|nossa|são|pela|pelo|experiência|trabalho|vaga)\b/gi,
  dutch: /\b(het|een|van|voor|met|wij|jij|bij|zijn|ervaring|werk)\b/gi,
  italian: /\b(il|gli|della|per|con|una|che|nostro|sono|esperienza|lavoro)\b/gi,
};
/** 'english', another language's name, or null when the text is too short to tell. */
export function detectLang(text) {
  // Links and file names ("example.com", "config.ts") are not words of any language.
  const t = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\S*[./]\S*[a-z]\.[a-z]\S*|\S+\/\S+/gi, ' ').slice(0, 6000);
  if (t.replace(/\s+/g, ' ').length < 300) return null;
  const n = Object.fromEntries(Object.entries(STOP).map(([l, re]) => [l, (t.match(re) || []).length]));
  const [best, count] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  // Only a clear win over English counts: job ads abroad mix in English skill names.
  if (best !== 'english' && count >= 25 && count > 2 * n.english) return best;
  return 'english';
}

// ---------- description verdict cache ----------
const CACHE = path.join(DATA, 'jd-verdicts.json');
const here = path.dirname(fileURLToPath(import.meta.url));
const VERSION = crypto.createHash('sha1')
  .update(['jd-rules.mjs', 'fakefilter.mjs', 'hardfilters.mjs'].map((f) => fs.readFileSync(path.join(here, f), 'utf8')).join('\n'))
  .digest('hex').slice(0, 12);
let memo = null;
let dirty = false;
function cache() {
  if (memo) return memo;
  try {
    const c = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
    memo = c.version === VERSION ? c.items || {} : {};
  } catch { memo = {}; }
  return memo;
}
/** Write new verdicts to disk (called once per list build). */
export function saveVerdicts() {
  if (!dirty) return;
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(`${CACHE}.tmp`, JSON.stringify({ version: VERSION, items: memo }));
  fs.renameSync(`${CACHE}.tmp`, CACHE);
  dirty = false;
}
/** Forget cached verdicts (tests, or after the rule files change while the server runs). */
export function resetVerdicts() { memo = {}; dirty = true; }

const sigOf = (row, region) => [row.title, row.company, row.location, row.workplace, region].join('|');
const evidence = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 300);

// A crashing rule is logged once per rule per process, so a broken rule shows in the Activity log without flooding it.
const crashedRules = new Set();
function ruleCrashed(key, row, e) {
  if (crashedRules.has(key)) return;
  crashedRules.add(key);
  logActivity('system', `Description rule "${key}" crashed and was skipped (job kept): ${e.message}. First seen on ${row.url}`);
}

/** Description-based drops for one pipeline row: [{ key, why, evidence }]. Cached per URL. */
export function descriptionDrops(row, region, deps = {}) {
  const c = cache();
  const sig = sigOf(row, region);
  const hit = c[row.url];
  // A job seen without a description is checked again once its description arrives (a later scan).
  if (hit && hit.sig === sig && (hit.jd || !deps.hasText?.(row))) return hit.drops;
  const text = deps.text ? deps.text(row) : readJd(row.url)?.text || '';
  const drops = [];
  const fake = judgeJob({ url: row.url, title: row.title, company: row.company, description: text });
  if (fake.verdict === 'drop') drops.push({ key: 'fake', why: `looks fake or junk: ${fake.reasons.join(', ').replace(/_/g, ' ')}`, evidence: '' });
  if (text.trim()) {
    const job = { text, title: row.title || '', location: row.location || '', region, workplace: row.workplace || '', lang: detectLang(text) };
    for (const k of JD_KEYS) {
      let r;
      try { r = RULES[k](job); } catch (e) { r = { drop: false }; ruleCrashed(k, row, e); } // a rule that throws keeps the job
      if (r.drop) drops.push({ key: k, why: r.why, evidence: evidence(r.evidence) });
    }
  }
  c[row.url] = { sig, jd: !!text.trim(), drops };
  dirty = true;
  return drops;
}
const hasJdFile = (row) => !!readJd(row.url)?.text;

/** A function row -> the title, location, salary and age rules it fails: [{ key, why, evidence }]. No file, no web. */
export function buildCheapFilter(search = {}) {
  const titleOk = buildTitleFilter(search.title);
  const loc = buildLocationFilter(search.location || {});
  const age = buildAgeFilter(search.max_posting_age_days);
  const min = Number(search.salary?.min_lpa || 0);
  const keepMissing = search.salary?.keep_missing !== false;
  // A title naming any `drop` keyword is out, unless it also names a `keep_if` keyword (PHP, Full Stack...).
  const dropRx = (search.title?.drop || []).map((k) => [String(k).replace(/^word:/, ''), keywordRegex(k)]);
  const keepRx = (search.title?.keep_if || []).map(keywordRegex);
  return (row) => {
    const out = [];
    const t = row.title || '';
    const v = titleOk(t);
    const hit = v.ok && !keepRx.some((r) => r.test(t)) && dropRx.find(([, r]) => r.test(t));
    if (!v.ok) out.push({ key: 'title', why: v.reason === 'title_negative' ? 'title has a word you exclude' : 'title has none of your keywords', evidence: t });
    else if (hit) out.push({ key: 'title', why: `title names "${hit[0]}"`, evidence: t });
    const l = loc({ location: row.location || '', workplace: row.workplace || '' });
    if (!l.ok) out.push({ key: 'location', why: { location: 'place not in your locations', location_missing: 'no location given', remote_disabled: 'remote jobs switched off', remote_region: 'remote, in a region you blocked' }[l.reason] || l.reason, evidence: row.location || '' });
    const lpa = Number(row.lpa) > 0 ? Number(row.lpa) : null; // "0" is a blank field on the site, not an offer
    if (lpa == null ? !keepMissing : lpa < min) out.push({ key: 'salary', why: lpa == null ? 'no salary posted' : `${lpa} LPA, under ${min} LPA`, evidence: row.salary || '' });
    if (!age({ postedAt: row.posted }).ok) out.push({ key: 'age', why: `posted ${row.posted}, over ${search.max_posting_age_days} days ago`, evidence: '' });
    return out;
  };
}

/**
 * A function row -> every hard filter the row fails: [{ key, why, evidence }], whatever is switched off.
 * `search` is the person's search.yml (searchConfig(profile)). `row.region` must be 'india' or 'world'.
 */
export function buildHardFilter(search = {}, deps = {}) {
  const cheap = buildCheapFilter(search);
  const d = { hasText: hasJdFile, ...deps };
  const closed = deps.closed || closedMap();
  return (row) => {
    const out = cheap(row);
    if (closed[row.url]) out.push({ key: 'closed', why: `closed: ${closed[row.url].proof}`, evidence: `checked ${String(closed[row.url].at).slice(0, 10)}` });
    out.push(...descriptionDrops(row, row.region === 'india' ? 'india' : 'world', d));
    return out;
  };
}
