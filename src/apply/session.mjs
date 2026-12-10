// One visible Chromium window per profile that outlives each command (so captchas, sign-ups and the
// final review happen in it), reached over CDP. One tab per job; data/apply-session.json maps jobs to tabs.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATA } from '../lib/store.mjs';

const PORT = Number(process.env.JH_CDP_PORT || 9333);
const STATE = path.join(DATA, 'apply-session.json');
const WINDOW = path.join(path.dirname(fileURLToPath(import.meta.url)), 'window.mjs');

/** Job boards that can be applied on once the person signs in to them in the apply window (`apply.mjs login`).
 *  Indeed is listed for the person's own use only: its jobs are never applied on through Indeed (CLAUDE.md). */
export const SIGN_IN_PAGES = {
  naukri: 'https://www.naukri.com/nlogin/login',
  internshala: 'https://internshala.com/login/user',
  wellfound: 'https://wellfound.com/login',
  glassdoor: 'https://www.glassdoor.co.in/profile/login_input.htm',
  indeed: 'https://secure.indeed.com/auth',
};

export const browserDir = (profile) => path.join(DATA, 'apply-browsers', profile); // fresh per person; never your own browser's

export function readState() {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { profile: null, current: null, jobs: {} }; }
}
export function writeState(s) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s, null, 2)); }

async function tryConnect() {
  return chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 3000 }).catch(() => null);
}

/** Connect to the window for `profile`, starting it if needed. */
export async function ensureWindow(profile) {
  let browser = await tryConnect();
  const state = readState();
  if (browser && state.profile && state.profile !== profile) {
    await browser.close();
    throw new Error(`The apply window is open for profile "${state.profile}". Close it first: node src/apply.mjs close`);
  }
  if (browser && !state.profile) writeState({ ...state, profile }); // a window with no recorded owner: claim it
  if (!browser) {
    fs.mkdirSync(browserDir(profile), { recursive: true });
    spawn(process.execPath, [WINDOW, browserDir(profile), String(PORT)], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40 && !browser; i++) { await new Promise((r) => setTimeout(r, 500)); browser = await tryConnect(); }
    if (!browser) throw new Error('The browser window did not start (is Playwright Chromium installed? npx playwright install chromium)');
    writeState({ profile, current: null, jobs: {} });
  }
  return browser;
}

export async function connect() {
  const browser = await tryConnect();
  if (!browser) throw new Error('No apply window open. Start one: node src/apply.mjs <pipeline-id|url>');
  return browser;
}

async function targetId(page) {
  const s = await page.context().newCDPSession(page);
  try { return (await s.send('Target.getTargetInfo')).targetInfo.targetId; } finally { await s.detach().catch(() => {}); }
}

/** Open `url` in a new tab for job `key` and make it current. */
export async function openTab(browser, key, url, meta = {}) {
  const ctx = browser.contexts()[0];
  const blank = ctx.pages().find((p) => p.url() === 'about:blank');
  const page = blank || (await ctx.newPage());
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.bringToFront().catch(() => {});
  const s = readState();
  s.jobs[key] = { ...meta, url, target: await targetId(page), status: 'open', opened: new Date().toISOString() };
  s.current = key;
  writeState(s);
  return page;
}

/** The tab of job `key` (default: current). */
export async function pageFor(browser, key) {
  const s = readState();
  const k = key || s.current;
  const job = s.jobs[k];
  if (!job) throw new Error(k ? `No tab for job ${k}. Open it: node src/apply.mjs ${k}` : 'No current job. Open one: node src/apply.mjs <pipeline-id|url>');
  for (const p of browser.contexts()[0].pages()) {
    if ((await targetId(p).catch(() => null)) === job.target) return { page: p, key: k, job };
  }
  throw new Error(`The tab for job ${k} was closed. Open it again: node src/apply.mjs ${k}`);
}

export function setJob(key, patch) {
  const s = readState();
  if (s.jobs[key]) Object.assign(s.jobs[key], patch);
  if (patch.current) s.current = key;
  writeState(s);
}
