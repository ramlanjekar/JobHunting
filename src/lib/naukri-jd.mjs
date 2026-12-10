// Naukri job descriptions, read from the public posting page in a visible browser window.
//
// JobSpy's Naukri results carry no description, and Naukri answers plain and headless fetches with
// "Access Denied". A normal visible Chromium window loads the page like a person would; the text is read
// from the page's JSON-LD JobPosting (falling back to the job-description section) and saved to
// data/jd-cache/ like every other description.
//
// JobSpy sometimes stores the employer's own page for a Naukri job (Accenture, Workday...). Those are opened
// the same way: their JSON-LD JobPosting if they have one, else the page's main text.
//
// The window has its own signed-out browser folder (data/jd-browser/): the apply window and its Naukri
// sign-in are never used. Pages are opened one at a time with a pause between them. If Naukri shows a
// block page, captcha or sign-in wall, the run stops: nothing is retried or worked around.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './store.mjs';
import { htmlToText } from './html.mjs';
import { readJd, saveJd, saveMiss } from './jd.mjs';

export const JD_BROWSER_DIR = path.join(DATA, 'jd-browser');
const MIN_TEXT = 150;

export const isNaukri = (job) => /^jobspy:naukri$/.test(job.source || '') || /(^|\.)naukri\.com$/i.test(hostOf(job.url));
function hostOf(u) { try { return new URL(u).hostname; } catch { return ''; } }

/** Naukri jobs that have no description saved yet (and no recent failed attempt). */
export function needsNaukriJd(job, now = Date.now()) {
  if (!job?.url || !isNaukri(job)) return false;
  const hit = readJd(job.url);
  if (hit?.text) return false;
  return !(hit?.error && hit.from === 'browser' && now - Date.parse(hit.at) < 3 * 86400000);
}

/** Parse JSON-LD blocks leniently: Naukri's sometimes holds raw newlines inside strings. */
function parseLd(raw) {
  for (const s of [raw, String(raw).replace(/[\r\n\t]+/g, ' ')]) {
    try { return JSON.parse(s); } catch { /* try the next form */ }
  }
  return null;
}

const NOISE = /\b(cookies?|privacy (policy|notice)|accept all|terms of use|skip to (main )?content)\b/i;

/**
 * The description from what the page gave: { onNaukri, ld: string[] (JSON-LD script bodies), section: string
 * (Naukri's job-description text), main: string (an employer page's main text), skills: string[], blocked,
 * gone }. Returns { text } or { error } (stop: true when Naukri itself shows a block page).
 */
export function extractNaukriJd(page) {
  const onNaukri = page.onNaukri !== false;
  if (page.blocked) return onNaukri ? { error: 'blocked', stop: true } : { error: 'captcha or block page on the employer site' };
  if (page.gone) return { error: 'posting no longer available' };
  let text = '';
  for (const raw of page.ld || []) {
    const doc = parseLd(raw);
    const posting = [].concat(doc || []).find((d) => d?.['@type'] === 'JobPosting');
    if (posting?.description) {
      text = htmlToText(posting.description);
      const extra = [
        posting.experienceRequirements?.monthsOfExperience != null ? `Experience: ${Math.round(posting.experienceRequirements.monthsOfExperience / 12)}+ years` : '',
        posting.educationRequirements?.credentialCategory ? `Education: ${posting.educationRequirements.credentialCategory}` : '',
        posting.skills ? `Skills: ${[].concat(posting.skills).join(', ')}` : '',
      ].filter(Boolean);
      if (extra.length) text += `\n\n${extra.join('\n')}`;
      break;
    }
  }
  if (text.trim().length < MIN_TEXT && String(page.section || '').trim().length > text.trim().length) text = String(page.section).trim();
  if (!onNaukri && text.trim().length < MIN_TEXT && page.main) text = String(page.main).slice(0, 12000);
  // Employer pages: drop cookie / privacy sentences (one line can hold a whole posting, so cut by sentence).
  if (!onNaukri) text = text.split('\n').map((l) => l.split(/(?<=[.!?])\s+/).filter((x) => !NOISE.test(x)).join(' ')).join('\n');
  if (page.skills?.length && !/^Skills:/m.test(text)) text += `\n\nKey skills: ${page.skills.join(', ')}`;
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text.length >= MIN_TEXT ? { text } : { error: 'no description on the page' };
}

/** Read what extractNaukriJd needs from an open page (runs in the browser). */
async function readPage(page) {
  return page.evaluate(() => {
    const body = document.body?.innerText || '';
    const title = document.title || '';
    const onNaukri = /(^|\.)naukri\.com$/i.test(location.hostname);
    const blocked = /access denied|captcha|are you a robot|unusual traffic/i.test(title) ||
      !!document.querySelector('iframe[src*="captcha"], #captcha, .g-recaptcha, [class*="captcha" i]');
    const gone = /no longer available|job (has )?expired|this job is closed|page not found/i.test(body.slice(0, 3000));
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent);
    const section = document.querySelector('section[class*="job-desc"], [class*="job-desc"]')?.innerText || '';
    const skills = [...document.querySelectorAll('[class*="key-skill"] a, [class*="key-skill"] span')]
      .map((e) => e.innerText.trim()).filter((s) => s && s.length < 60 && !/key skill/i.test(s));
    const main = onNaukri ? '' : (document.querySelector('main, [role="main"], article') || document.body)?.innerText || '';
    return { onNaukri, title, blocked, gone, ld, section: onNaukri ? section : '', main, skills: onNaukri ? [...new Set(skills)] : [] };
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Open each job's page in the visible window and save its description.
 * opts: { delayMs (between pages, default 5000), force (also jobs that have text or a recent miss), shouldStop, onProgress({ done, total, saved, failed, last }),
 *         launch (tests: () => ({ page, close })) }.
 * Returns { saved, failed, stopped: '' | reason }.
 */
export async function fetchNaukriJds(jobs, opts = {}) {
  const todo = jobs.filter((j) => (opts.force ? isNaukri(j) : needsNaukriJd(j)));
  const st = { done: 0, total: todo.length, saved: 0, failed: 0, stopped: '' };
  if (!todo.length) return st;
  const delayMs = opts.delayMs ?? 5000;
  const { page, close } = await (opts.launch || launchWindow)();
  try {
    for (const job of todo) {
      if (opts.shouldStop?.()) { st.stopped = 'stopped'; break; }
      let got;
      try {
        await page.goto(job.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        if (/(^|\.)naukri\.com$/i.test(new URL(page.url()).hostname)) {
          await page.waitForSelector('script[type="application/ld+json"], [class*="job-desc"]', { timeout: 15000 }).catch(() => {});
        } else { // employer page: let its script render the posting (Workday adds its JSON-LD late)
          await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
          await page.waitForSelector('script[type="application/ld+json"]', { state: 'attached', timeout: 8000 }).catch(() => {});
        }
        got = extractNaukriJd(await readPage(page));
      } catch (e) {
        got = { error: e.message.split('\n')[0] };
      }
      st.done++;
      if (got.text) { saveJd(job.url, got.text, 'browser'); st.saved++; }
      else {
        st.failed++;
        if (!got.stop && !readJd(job.url)?.text) saveMiss(job.url, got.error, 'browser'); // a retry never wipes saved text
      }
      opts.onProgress?.({ ...st, last: `${job.id || ''} ${got.text ? 'saved' : got.error}`.trim() });
      if (got.stop) { st.stopped = 'Naukri showed a block or captcha page: stopped (try again later; nothing is solved or bypassed)'; break; }
      if (st.done < todo.length) await sleep(delayMs);
    }
  } finally { await close(); }
  return st;
}

async function launchWindow() {
  const { chromium } = await import('playwright');
  fs.mkdirSync(JD_BROWSER_DIR, { recursive: true });
  // Visible on purpose: Naukri refuses headless browsers. Small and to the side so it stays out of the way.
  const ctx = await chromium.launchPersistentContext(JD_BROWSER_DIR, {
    headless: false,
    viewport: { width: 1100, height: 800 },
    args: ['--window-size=1100,800'],
  });
  const page = ctx.pages()[0] || (await ctx.newPage());
  return { page, close: () => ctx.close().catch(() => {}) };
}
