// Job descriptions, read by the scan and kept in data/jd-cache/ (one JSON file per posting URL).
//
// Where the text comes from, by source:
//   greenhouse, ashby, lever, workable, wellfound, internshala, hackernews, company sites: the posting page
//     (its JSON-LD JobPosting when the page is rendered by script), fetched here.
//   jobspy:indeed, jobspy:linkedin: these sites refuse plain fetches (Cloudflare, script-only pages, sign-in
//     walls), so their text is saved by the scan itself (JobSpy returns it; config/jobspy.yml keep_description).
//   jobspy:naukri: JobSpy returns the text (site_options.naukri.fetch_description).
//   A job with no text is scored from its title and details.
// A failed fetch is remembered for RETRY_DAYS so a batch never hammers a site that said no.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA } from './store.mjs';
import { fetchJobText } from './claude.mjs';

export const JD_DIR = path.join(DATA, 'jd-cache');
const RETRY_DAYS = 3;
const SCAN_ONLY = /^jobspy:(indeed|naukri|linkedin|glassdoor|zip_recruiter|google)$/;
const SCAN_ONLY_HOST = /(^|\.)(indeed\.[a-z.]+|naukri\.com|linkedin\.com|glassdoor\.[a-z.]+|ziprecruiter\.com)$/i;

const fileOf = (url) => path.join(JD_DIR, `${crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 20)}.json`);

export function readJd(url) {
  try { return JSON.parse(fs.readFileSync(fileOf(url), 'utf8')); } catch { return null; }
}
export function saveJd(url, text, from = 'fetch') {
  if (!url || !String(text || '').trim()) return;
  fs.mkdirSync(JD_DIR, { recursive: true });
  fs.writeFileSync(fileOf(url), JSON.stringify({ url, from, at: new Date().toISOString(), text: String(text).trim() }));
}
export function saveMiss(url, error, from = 'fetch') {
  fs.mkdirSync(JD_DIR, { recursive: true });
  fs.writeFileSync(fileOf(url), JSON.stringify({ url, from, at: new Date().toISOString(), error: String(error).slice(0, 200) }));
}

/** True when the posting can only come from the scan (the site refuses plain fetches). */
export function scanOnly(job) {
  let host = '';
  try { host = new URL(job.url).hostname; } catch { /* not a URL */ }
  return SCAN_ONLY.test(job.source || '') || SCAN_ONLY_HOST.test(host);
}

/**
 * The description for a pipeline job, from the web when it isn't saved yet (only the scan calls this): { text, from } where from is cache | fetch | scan | none.
 * deps.fetchText (tests) replaces the network.
 */
export async function getJd(job, deps = {}) {
  const hit = readJd(job.url);
  if (hit?.text) return { text: hit.text, from: hit.from === 'scan' ? 'scan' : 'cache' };
  if (scanOnly(job)) return { text: '', from: 'none', why: hit?.error || 'site refuses plain fetches; the next scan saves it' };
  if (hit?.error && Date.now() - Date.parse(hit.at) < RETRY_DAYS * 86400000) return { text: '', from: 'none', why: hit.error };
  try {
    const text = String(await (deps.fetchText || fetchJobText)(job.url, { gapMs: deps.gapMs })).trim();
    if (text.length < 200) throw new Error('the page had almost no text');
    saveJd(job.url, text, 'fetch');
    return { text, from: 'fetch' };
  } catch (e) {
    // "Too many requests", a server error or a timeout is about the site right now, not the job: the next scan tries again.
    if (!(e.status === 429 || e.status >= 500 || /^timeout|fetch failed/.test(e.message))) saveMiss(job.url, e.message);
    return { text: '', from: 'none', why: e.message };
  }
}

// Section headings that start the part worth scoring: requirements, qualifications, skills, experience.
const REQ_HEAD = /^[#*\s-]*(requirements?|(job |key |minimum |basic |preferred |desired |required )?(qualifications?|skills?( required| needed)?|requirements|experience( required)?)|what (you'?ll|you will|we) (need|bring|look for|expect)|what we('re| are) looking for|who you are|about you|you (have|bring|are|should have|will need)|must[- ]haves?|nice[- ]to[- ]haves?|eligibility( criteria)?|your profile|candidate profile|ideal candidate|the ideal candidate|skills (&|and) experience|technical skills)\b/i;

/**
 * Trim a posting to what decides fit: the opening lines (role summary) and everything from the first
 * requirements-like heading on, within max characters. No heading: the first max characters.
 */
export function focusJd(text, max = 3500) {
  const t = String(text || '').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length <= max) return t;
  const lines = t.split('\n');
  const at = lines.findIndex((l, i) => i > 0 && l.trim().length <= 90 && REQ_HEAD.test(l.trim()));
  if (at < 0) return `${t.slice(0, max)} [...]`;
  const head = lines.slice(0, at).join('\n').slice(0, Math.min(700, Math.floor(max / 4)));
  const rest = lines.slice(at).join('\n');
  return `${head}\n[...]\n${rest.slice(0, max - head.length - 8)}${rest.length > max - head.length - 8 ? ' [...]' : ''}`;
}
