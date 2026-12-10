// Which platform a page belongs to, and that platform's script (adapter).
//
// Kinds:
//   board        a job board the user is signed in to (Naukri, Indeed...): its "Apply" either applies
//                on the board itself or hands off to the employer's own form ("Apply on company site")
//   ats          a hiring system with a plain public form (Greenhouse, Lever, Ashby, Workable...)
//   ats-account  a hiring system that needs an account per company (Workday, SuccessFactors, iCIMS...)
//   contact      not a form: the posting says to email someone or links elsewhere (Hacker News)
//   blocked      never automated (LinkedIn: its user agreement bans bots; Indeed: the user's choice)
//   unknown      anything else: a company's own careers site; handled by the generic filler
//
// Host table adapted from career-ops' ats-vendor.mjs (MIT, see NOTICE.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DATA } from '../../lib/store.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const hostIs = (h, suffix) => h === suffix || h.endsWith(`.${suffix}`);

/** [id, kind, test(host)] in order; the first match wins. */
export const HOSTS = [
  // job boards (signed in, in the apply window)
  ['naukri', 'board', (h) => hostIs(h, 'naukri.com')],
  // Indeed: not automated since 2026-12-08 (the user's choice): its Cloudflare check stops every opened posting.
  // An Indeed job is applied to on the company's own site when it can be found there; otherwise it is left.
  ['indeed', 'blocked', (h) => /(^|\.)indeed\.[a-z.]+$/.test(h) && !hostIs(h, 'smartapply.indeed.com')],
  ['indeed-apply', 'blocked', (h) => hostIs(h, 'smartapply.indeed.com')],
  ['glassdoor', 'board', (h) => /(^|\.)glassdoor\.[a-z.]+$/.test(h)],
  ['wellfound', 'board', (h) => hostIs(h, 'wellfound.com') || hostIs(h, 'angel.co')],
  ['internshala', 'board', (h) => hostIs(h, 'internshala.com')],
  ['hackernews', 'contact', (h) => h === 'news.ycombinator.com'],
  ['linkedin', 'blocked', (h) => hostIs(h, 'linkedin.com')],
  ['ziprecruiter', 'blocked', (h) => hostIs(h, 'ziprecruiter.com')],
  ['instahyre', 'blocked', (h) => hostIs(h, 'instahyre.com')],
  // hiring systems with a public form
  ['greenhouse', 'ats', (h) => hostIs(h, 'greenhouse.io')],
  ['lever', 'ats', (h) => hostIs(h, 'lever.co')],
  ['ashby', 'ats', (h) => hostIs(h, 'ashbyhq.com')],
  ['workable', 'ats', (h) => h === 'apply.workable.com'],
  ['smartrecruiters', 'ats', (h) => hostIs(h, 'smartrecruiters.com')],
  ['recruitee', 'ats', (h) => hostIs(h, 'recruitee.com')],
  ['teamtailor', 'ats', (h) => hostIs(h, 'teamtailor.com')],
  ['breezy', 'ats', (h) => hostIs(h, 'breezy.hr')],
  ['personio', 'ats', (h) => hostIs(h, 'jobs.personio.de') || hostIs(h, 'jobs.personio.com')],
  ['jazzhr', 'ats', (h) => hostIs(h, 'applytojob.com')],
  ['bamboohr', 'ats', (h) => hostIs(h, 'bamboohr.com')],
  ['paylocity', 'ats', (h) => h === 'recruiting.paylocity.com'],
  ['keka', 'ats', (h) => hostIs(h, 'keka.com')],
  ['darwinbox', 'ats', (h) => /^[a-z0-9-]+\.darwinbox\.(in|com)$/.test(h)],
  ['zoho-recruit', 'ats', (h) => /(^|\.)zohorecruit\.(com|in|eu)$/.test(h)],
  ['turbohire', 'ats', (h) => hostIs(h, 'turbohire.co')],
  ['rippling', 'ats', (h) => h === 'ats.rippling.com'],
  // hiring systems that need an account per company
  ['workday', 'ats-account', (h) => hostIs(h, 'myworkdayjobs.com') || hostIs(h, 'myworkdaysite.com')],
  ['successfactors', 'ats-account', (h) => hostIs(h, 'successfactors.com') || hostIs(h, 'successfactors.eu') || hostIs(h, 'jobs2web.com')],
  ['icims', 'ats-account', (h) => hostIs(h, 'icims.com')],
  ['taleo', 'ats-account', (h) => hostIs(h, 'taleo.net')],
  ['oraclecloud', 'ats-account', (h) => /(^|\.)oraclecloud\d*\.com$/.test(h)],
  ['avature', 'ats-account', (h) => hostIs(h, 'avature.net')],
  ['eightfold', 'ats-account', (h) => /^[a-z0-9-]+\.eightfold\.ai$/.test(h)],
];

/** { id, kind, host } for a URL. Unknown hosts are { id: 'generic', kind: 'unknown' }. */
export function detect(url) {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return { id: 'generic', kind: 'unknown', host }; }
  const hit = HOSTS.find(([, , test]) => test(host));
  return hit ? { id: hit[0], kind: hit[1], host } : { id: 'generic', kind: 'unknown', host };
}

/**
 * Signs in the page itself, for white-label sites whose host says nothing (careers.wipro.com runs on
 * SuccessFactors, many company sites embed Greenhouse in an iframe). Runs in the browser; cheap.
 */
export async function detectPage(page) {
  const byUrl = detect(page.url());
  if (byUrl.id !== 'generic') return { ...byUrl, via: 'url' };
  const sign = await page.evaluate(() => {
    const html = document.documentElement.outerHTML.slice(0, 400000);
    if (/jobs2web|successfactors|rmk-|sap-ui-|career_ns/i.test(html)) return 'successfactors';
    if (/myworkdayjobs\.com|wd\d\.myworkday/i.test(html)) return 'workday';
    if (/phenompeople|phenom-/i.test(html)) return 'phenom';
    if (/icims\.com/i.test(html)) return 'icims';
    if (/avature/i.test(html)) return 'avature';
    if (/eightfold/i.test(html)) return 'eightfold';
    return '';
  }).catch(() => '');
  if (!sign) return { ...byUrl, via: 'url' };
  const known = HOSTS.find(([id]) => id === sign);
  return { id: sign, kind: known ? known[1] : 'unknown', host: byUrl.host, via: 'page' };
}

// ---------- adapters ----------
const cache = new Map();

/** The platform's adapter (src/apply/platforms/<id>.mjs) merged over the defaults, or the generic one. */
export async function adapterFor(id) {
  const file = path.join(DIR, `${id}.mjs`);
  const exists = id !== 'generic' && id !== 'index' && fs.existsSync(file);
  const key = exists ? `${id}:${fs.statSync(file).mtimeMs}` : id; // an edited adapter is loaded again
  if (cache.has(key)) return cache.get(key);
  const mod = exists ? (await import(`${pathToFileURL(file).href}?v=${encodeURIComponent(key)}`)).default : null;
  const base = (await import('./generic.mjs')).default;
  const a = mod ? { ...base, ...mod, id } : { ...base, id };
  cache.set(key, a);
  return a;
}

// ---------- trust: draft until proven ----------
// An adapter written or changed by an agent is a draft. It becomes trusted after 3 applications that were
// confirmed sent with no failure since, and drops back to draft after 2 failures in a row.
const STATS = path.join(DATA, 'platform-stats.json');

export function readStats() {
  try { return JSON.parse(fs.readFileSync(STATS, 'utf8')); } catch { return {}; }
}

/** Record how one run on a platform ended: ok (sent and confirmed) or not. */
export function recordRun(id, ok, note = '') {
  const s = readStats();
  const p = s[id] || { ok: 0, failed: 0, streakFail: 0, last: [] };
  if (ok) { p.ok++; p.streakFail = 0; } else { p.failed++; p.streakFail++; }
  p.last = [{ t: new Date().toISOString(), ok, note: String(note).slice(0, 200) }, ...(p.last || [])].slice(0, 10);
  s[id] = p;
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(STATS, JSON.stringify(s, null, 2));
  return p;
}

/** 'verified' or 'draft' for a platform, from its adapter's own status and its recent runs. */
export function trust(adapter, stats = readStats()) {
  const p = stats[adapter.id] || { ok: 0, streakFail: 0 };
  if (p.streakFail >= 2) return 'draft';
  if (adapter.status === 'verified') return 'verified';
  return p.ok >= 3 && (!adapter.changed || (p.last || []).filter((r) => r.ok && r.t > adapter.changed).length >= 3) ? 'verified' : 'draft';
}
