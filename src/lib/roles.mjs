// One role posted several times (same company, same title: once per country or city, or on two sites): the postings
// share a role id, so the dashboard shows one row, the scorer judges it once, and applying to one takes the whole
// role off the lists. Grouping never drops a job: it runs on what the filters and list rules left.
//
// Same company and title is not always the same job (NICE has five different "Software Engineer, CX" in Pune), and a
// job merged by mistake is a job never seen. So postings whose descriptions differ are separate roles, and what every
// posting of a company says (about us, benefits, equal opportunity) does not count as alike. A posting with no
// saved description goes by its company and title, unless that title is known to be several jobs: then it stands alone.
import { readJd } from './jd.mjs';
import { needsScore } from './fit.mjs';
import { baseTitle, placesOf } from '../../dashboard/public/js/group.js';

/** Application states that mean "applied": the role's other postings leave the lists too. */
export const SENT_STATES = new Set(['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected']);
/** A posting this many days newer than the application is a new opening: it shows again. */
export const REOPEN_DAYS = 60;
export function sameOpening(posting, app) {
  const at = Date.parse(posting.posted || posting.found), applied = Date.parse(app.date);
  return !(at - applied > REOPEN_DAYS * 86400000); // an unreadable date counts as the same opening
}

// Measured on the saved descriptions (2026-12-21), company text removed: different jobs share under 0.5, copies over 0.85.
// Between them sit near-twins that are two jobs (NICE: Java backend and Java full stack), so doubt keeps them apart.
const SAME_TEXT = 0.85;
const SAME_WHOLE = 0.95; // the whole text, for postings with too little of their own once the company text is out
const SAME_TWICE = 0.97; // two postings in one place on one site: often two openings written from one template
const OWN_MIN = 40; // 3-word runs
const TEXT_MIN = 60; // shorter than this is a stub or an error page, not a description

const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const ENT = { lt: '<', gt: '>', quot: '"', nbsp: ' ', amp: '&' };
const decode = (s) => s.replace(/&(lt|gt|quot|nbsp|amp);/g, (m, k) => ENT[k]).replace(/&(#0?39|apos|rsquo);/g, "'");
/** The words of a description: some sources save HTML, some escaped HTML, some plain text. */
const plain = (t) => decode(decode(String(t || ''))).replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/&#?\w+;/g, ' ');
function shingles(text) {
  const w = norm(plain(text)).match(/[\p{L}\p{N}+#]+/gu) || [];
  const out = new Set();
  for (let i = 0; i + 3 <= w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
}
/** 0-1: how much of the shorter set is in the other one. */
function overlap(x, y) {
  const [s, l] = x.size < y.size ? [x, y] : [y, x];
  let n = 0;
  for (const k of s) if (l.has(k)) n++;
  return s.size ? n / s.size : 0;
}
const without = (set, drop) => new Set([...set].filter((k) => !drop.has(k)));

const site = (url) => { try { return new URL(url).hostname.split('.').slice(-2).join('.'); } catch { return ''; } };
// "Pune, India" and "India - Pune" are one place, and so are "India" and "Pune, India": they may be.
const placeWords = (p) => norm(p).match(/[\p{L}\p{N}]+/gu) || [];
const samePlace = (p, q) => { const [s, l] = [placeWords(p), placeWords(q)].sort((x, y) => x.length - y.length); return s.every((w) => l.includes(w)); };
const listedTwice = (a, b) => !!site(a.url) && site(a.url) === site(b.url)
  && placesOf(a.location).some((p) => placesOf(b.location).some((q) => samePlace(p, q)));
/** Same job? a, b: shingles of two descriptions; common(): shingles of the company's postings with other titles. */
function sameJob(a, b, common, twice) {
  const whole = overlap(a, b);
  if (twice) return whole >= SAME_TWICE;
  if (whole >= SAME_WHOLE) return true;
  if (whole < 0.3) return false;
  const c = common();
  const x = without(a, c), y = without(b, c);
  return Math.min(x.size, y.size) >= OWN_MIN && overlap(x, y) >= SAME_TEXT;
}

const hasText = new Set(); // URLs known to have a real description
const sameMemo = new Map(); // "urlA urlB" -> same job?
const savedText = (r) => readJd(r.url)?.text || '';

/** All pipeline rows -> Map(job id -> role id). deps.text (tests) replaces the description cache. */
export function roleIndex(rows, deps = {}) {
  const text = deps.text || savedText;
  const memo = !deps.text;
  const sets = new Map(); // shingles, for this call only
  const words = (r) => { if (!sets.has(r.id)) sets.set(r.id, shingles(text(r))); return sets.get(r.id); };
  const known = (r) => {
    if (memo && hasText.has(r.url)) return true;
    const yes = words(r).size >= TEXT_MIN;
    if (yes && memo) hasText.add(r.url);
    return yes;
  };

  const out = new Map();
  const byKey = new Map();
  const byCompany = new Map();
  for (const r of rows) {
    const c = norm(r.company), t = norm(baseTitle(r.title, r.location));
    if (!c || !t) { out.set(r.id, `job:${r.id}`); continue; }
    const k = `${r.region}|${c}|${t}`;
    if (!byKey.has(k)) byKey.set(k, { company: c, title: t, list: [] });
    byKey.get(k).list.push(r);
    if (!byCompany.has(c)) byCompany.set(c, new Map());
    if (!byCompany.get(c).has(t)) byCompany.get(c).set(t, r); // one posting per title is enough to know the company text
    else if (!known(byCompany.get(c).get(t)) && known(r)) byCompany.get(c).set(t, r);
  }
  for (const [key, { company, title, list }] of byKey) {
    if (list.length === 1) { out.set(list[0].id, `job:${list[0].id}`); continue; }
    let common = null;
    const companyText = () => {
      if (!common) {
        common = new Set();
        for (const [t, r] of byCompany.get(company)) if (t !== title) for (const k of words(r)) common.add(k);
      }
      return common;
    };
    const same = (a, b) => {
      const k = `${a.url} ${b.url}`;
      if (memo && sameMemo.has(k)) return sameMemo.get(k);
      const v = sameJob(words(a), words(b), companyText, listedTwice(a, b));
      if (memo) sameMemo.set(k, v);
      return v;
    };
    const kinds = []; // one posting per different description
    const unread = [];
    for (const r of list) {
      if (!known(r)) { unread.push(r); continue; }
      let i = kinds.findIndex((k) => same(k, r));
      if (i < 0) i = kinds.push(r) - 1;
      out.set(r.id, `${key}#${i}`);
    }
    for (const r of unread) out.set(r.id, kinds.length > 1 ? `job:${r.id}` : `${key}#0`);
  }
  return out;
}

/** The posting's page answered "not found" when its description was read: most likely closed. */
export const pageGone = (r) => !hasText.has(r.url) && /^(HTTP )?(404|410)\b/.test(readJd(r.url)?.error || '');

const groups = (rows, roles) => {
  const m = new Map();
  for (const r of rows) { const k = roles.get(r.id) ?? `job:${r.id}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return [...m.values()];
};

/** One posting per role, for scoring: the first with a saved description, else the first that is not closed. */
export function onePerRole(rows, roles, deps = {}) {
  const text = deps.text || savedText;
  const gone = deps.gone || pageGone;
  return groups(rows, roles).map((g) => (g.length > 1 && (g.find((r) => text(r)) || g.find((r) => !gone(r)))) || g[0]);
}

/** Scores by URL, with a role's score also given to its postings that have no current score of their own. */
export function shareScores(scores, rows, roles, stale = needsScore) {
  const out = { ...scores };
  for (const g of groups(rows, roles)) {
    if (g.length < 2) continue;
    const fresh = g.filter((r) => scores[r.url] && !stale(scores[r.url], r.url)).map((r) => scores[r.url]);
    if (!fresh.length) continue;
    const from = fresh.find((e) => e.jd) || fresh[0];
    for (const r of g) if (!scores[r.url] || stale(scores[r.url], r.url)) out[r.url] = from;
  }
  return out;
}
