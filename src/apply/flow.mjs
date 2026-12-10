// The apply steps as functions returning data, shared by the CLI (src/apply.mjs) and the dashboard.
import { readTsv } from '../lib/store.mjs';
import { isBlocked, formUrl } from './sites.mjs';
import { readFields } from './page-fields.mjs';
import { buildPlan } from './autoplan.mjs';
import { runPlan, clickFollow } from './actions.mjs';
import { ensureWindow, openTab, readState } from './session.mjs';
import { detect, detectPage, adapterFor, trust } from './platforms/index.mjs';
import { liveness } from './liveness.mjs';
import { assertQuota } from './limits.mjs';

/** Find the job and check it may be opened for `profile`. Throws with a readable reason. */
export function resolveJob(arg, profile, { again = false } = {}) {
  const pipeline = readTsv('pipeline');
  const id = String(arg);
  const job = /^\d+$/.test(id) ? pipeline.find((r) => r.id === id) : pipeline.find((r) => r.url === id);
  if (/^\d+$/.test(id) && !job) throw new Error(`No pipeline job #${id}`);
  const url = job?.url || id;
  // http only for a form served on this machine (local test forms).
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new Error(`Not a pipeline id or https URL: ${id}`);
  if (isBlocked(url)) throw new Error(`${new URL(url).hostname} is never automated (its terms ban bots). Apply there yourself, or find the role on the company's careers page.`);
  if (job && profile.blocklist.some((b) => job.company.toLowerCase().includes(b))) throw new Error(`${job.company} is on ${profile.name}'s blocklist.`);
  const done = readTsv('applications').find((a) => a.url === url && (a.profile || '') === profile.name && !['Evaluated', 'SKIP'].includes(a.status));
  if (done && !again) throw new Error(`${profile.name} already has this one as ${done.status} (#${done.id}).`);
  return { job, url };
}

/**
 * Open the job in a new tab of the profile's window. Before opening: the daily limit, and one plain
 * request to see whether the posting is still open (a closed one throws with code CLOSED).
 * Returns { browser, page, key, job, url }; the caller closes `browser` (that only disconnects).
 */
export async function openJob(arg, profile, opts = {}) {
  const { job, url } = resolveJob(arg, profile, opts);
  assertQuota(profile.name);
  if (!opts.skipLiveness && (await liveness(url)) === 'closed')
    throw Object.assign(new Error(`The posting is closed (${new URL(url).hostname} says so; checked without opening it).`), { code: 'CLOSED', job, url });
  const browser = await ensureWindow(profile.name);
  try {
    const s = readState();
    const target = await formUrl(url);
    const key = job ? job.id : Object.entries(s.jobs).find(([, j]) => j.url === target)?.[0] || `x${Object.keys(s.jobs).filter((k) => k.startsWith('x')).length + 1}`;
    const page = await openTab(browser, key, target, { company: job?.company || '', role: job?.title || '', pipelineId: job?.id || '', source: url, platform: detect(url).id });
    return { browser, page, key, job, url };
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}

/** Click a cookie banner's "Reject all" / "Necessary only", if there is one (the privacy-preserving choice). */
export async function dismissCookies(page) {
  const sel = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const NO = /^(reject( all)?( cookies)?|decline( all)?( cookies)?|deny( all)?|refuse( all)?|(use |allow |accept )?(only )?(strictly )?(necessary|essential|required)( cookies)?( only)?|continue without accepting)$/i;
    const boxes = [...document.querySelectorAll('#onetrust-consent-sdk, #onetrust-banner-sdk, #CybotCookiebotDialog, #usercentrics-root, .cc-window, #cookie-law-info-bar, #cmpbox, .osano-cm-window, [id*=cookie i], [class*=cookie i], [aria-label*=cookie i]')].filter(vis);
    for (const box of boxes) {
      const b = [...box.querySelectorAll('button, a, [role=button]')].find((x) => vis(x) && NO.test((x.innerText || '').replace(/\s+/g, ' ').trim()));
      if (b) { b.dataset.jhCookie = '1'; return '[data-jh-cookie="1"]'; }
    }
    return '';
  }).catch(() => '');
  if (!sel) return false;
  await page.locator(sel).first().click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(600);
  return true;
}

/**
 * From whatever the tab shows to the application form: dismiss cookies, let the platform's script act,
 * open an embedded form, follow "Apply on company site", click a single "Apply". Stops at what needs a
 * decision. state: form | login | captcha | closed | applied | quick-apply | contact | blocked | choose |
 * no-form | stuck | error.
 */
export async function reachForm(page, { maxHops = 4 } = {}) {
  const steps = [];
  const clicked = new Set();
  for (let hop = 0; hop <= maxHops; hop++) {
    if (await dismissCookies(page)) steps.push('declined the cookie banner');
    const plat = await detectPage(page);
    const a = await adapterFor(plat.id);
    const base = () => ({ platform: plat.id, kind: plat.kind, trust: trust(a), url: page.url(), steps });
    if (plat.kind === 'blocked') return { ...base(), state: 'blocked' };
    if (a.toForm) {
      const r = await a.toForm(page, {}).catch((e) => ({ state: 'error', note: `the ${plat.id} script failed: ${e.message.split('\n')[0]}` }));
      if (r?.note) steps.push(r.note);
      if (r?.state && r.state !== 'continue') return { ...base(), ...r };
      if (r?.note) continue; // it moved the page: look again
    }
    const info = await readFields(page, { combos: a.combos, adapter: a });
    const isForm = info.fields.some((f) => !['file', 'checkbox', 'radio'].includes(f.type));
    const by = (k) => info.buttons.filter((b) => b.kind === k);
    if (info.closed) return { ...base(), state: 'closed' };
    if (info.captcha === 'challenge') return { ...base(), state: 'captcha' };
    if (info.applied && !isForm) return { ...base(), state: 'applied' };
    if (isForm) return { ...base(), state: info.login && !info.fields.some((f) => f.required && !/email|user/i.test(f.label)) ? 'login' : 'form' };
    if (info.login) return { ...base(), state: 'login' };
    if (info.frames.length) {
      await page.goto(info.frames[0], { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      steps.push(`opened the embedded form (${new URL(info.frames[0]).hostname})`);
      continue;
    }
    if (by('quick').length) return { ...base(), state: 'quick-apply', send: by('quick').map((b) => b.text) };
    // Entries not clicked yet on this page; a menu or dialog that just opened comes first.
    const key = (b) => `${page.url()}|${b.text.toLowerCase()}|${!!b.layer}`;
    let entries = by('entry').filter((b) => !clicked.has(key(b)));
    if (entries.some((b) => b.layer)) entries = entries.filter((b) => b.layer);
    const handoff = by('handoff').filter((b) => !clicked.has(key(b)));
    const next = handoff[0] || (entries.length === 1 ? entries[0] : null);
    if (!next && by('entry').length && !entries.length) return { ...base(), state: 'stuck', note: `${by('entry').map((b) => `"${b.text}"`).join(', ')} changed nothing` };
    if (next) {
      clicked.add(key(next));
      const note = await clickFollow(page, page.locator(next.sel).first());
      steps.push(`clicked "${next.text}"${note ? ` → ${note}` : ''}`);
      continue;
    }
    return { ...base(), state: entries.length ? 'choose' : 'no-form', entries: entries.map((b) => b.text) };
  }
  return { platform: detect(page.url()).id, url: page.url(), steps, state: 'stuck', note: `still no form after ${maxHops} steps` };
}

/** What is on the form now, split by autoplan into what still needs deciding. */
export async function inspect(page, profile) {
  const plat = await detectPage(page);
  const a = await adapterFor(plat.id);
  const info = await readFields(page, { combos: a.combos, adapter: a });
  const p = buildPlan(info.fields, profile);
  return {
    site: plat.id, kind: plat.kind, trust: trust(a), account: !!a.account, url: info.url, closed: info.closed, login: info.login,
    captcha: info.captcha, applied: info.applied, send: info.send, buttons: info.buttons, frames: info.frames,
    fields: info.fields, open: p.open, prefilled: p.prefilled, skipped: p.skipped,
  };
}

/** Fill everything the profile and saved answers cover, then report what is left. */
export async function autoFill(page, profile) {
  const a = await adapterFor((await detectPage(page)).id);
  let info = await readFields(page, { combos: a.combos, adapter: a });
  if (info.closed || !info.fields.length) return { ...(await inspect(page, profile)), results: [] };
  let { plan } = buildPlan(info.fields, profile);
  const results = await runPlan(page, plan);
  // Uploading a résumé makes many ATS prefill fields: read again and fill once more.
  if (plan.some((s) => s.do === 'upload')) {
    info = await readFields(page, { combos: a.combos, adapter: a });
    plan = buildPlan(info.fields, profile).plan.filter((s) => s.do !== 'upload');
    if (plan.length) results.push(...(await runPlan(page, plan)));
  }
  return { ...(await inspect(page, profile)), results };
}
