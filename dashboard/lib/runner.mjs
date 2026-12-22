// Apply queue: fills each confirmed job's form in the profile's visible browser window and submits it.
// The user's click on "Fill & submit" in the dashboard is the yes for exactly those jobs.
// When something is not covered (a question with no saved answer, a captcha, a sign-in, an unclear
// result) the job is parked under "Needs you" and the runner moves on to the next one.
// No per-job soft check: which jobs to apply to is the user's pick, helped by the fit scores
// (src/lib/fit.mjs, the dashboard's "Apply soft filtering").
import path from 'node:path';
import { readTsv, today } from '../../src/lib/store.mjs';
import { loadProfile, saveAnswer } from '../../src/lib/profile.mjs';
import { openJob, autoFill, reachForm } from '../../src/apply/flow.mjs';
import { assertQuota, recordSent } from '../../src/apply/limits.mjs';
import { recordRun } from '../../src/apply/platforms/index.mjs';
import { runApplier, agentConfig } from './agent.mjs';
import { connect, pageFor, setJob, readState, writeState } from '../../src/apply/session.mjs';
import { runPlan, submit } from '../../src/apply/actions.mjs';
import { pickOption } from '../../src/apply/autoplan.mjs';
import { trackFromPipeline } from '../../src/tracker.mjs';
import { F, readJson, writeJson, emit, log } from './state.mjs';

const ACTIVE = ['queued', 'filling', 'needs'];
let Q = readJson(F.queue, { paused: false, items: [] });
// A restart while a form was being filled leaves it half done: hand it to the user.
// Items from the old per-job soft check (removed 2026-12-08): back to the queue unconfirmed: the user confirms again.
for (const i of Q.items) if (['softchecking', 'softcheck'].includes(i.state) || (i.state === 'needs' && i.needs?.kind === 'soft')) Object.assign(i, { state: 'queued', confirmed: false, step: '', needs: null });
for (const i of Q.items) if (i.state === 'filling') Object.assign(i, { state: 'needs', step: '', needs: { kind: 'check', message: 'The dashboard restarted while this form was being filled. Look at the window, then press Continue.' } });

const save = () => { writeJson(F.queue, Q); emit('queue', {}); };
export const queue = () => Q;
const byId = (qid) => { const i = Q.items.find((x) => x.qid === qid); if (!i) throw new Error('No such queue item'); return i; };
const set = (item, patch) => { Object.assign(item, patch, { updated: new Date().toISOString() }); save(); };
const label = (i) => `${i.company} · ${i.title}`;

// One browser action at a time: queue jobs and user actions (answer, continue) take turns.
let chain = Promise.resolve();
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

let working = false;
function kick() {
  const ready = Q.items.filter((i) => i.state === 'queued' && i.confirmed);
  if (Q.paused || working || !ready.length) return;
  const next = ready[0];
  working = true;
  serial(() => processItem(next)).catch(() => {}).finally(() => { working = false; kick(); });
}

// ---------- queue management ----------
export function addJobs(ids, profile, confirm) {
  const pipeline = readTsv('pipeline');
  const added = [];
  for (const id of ids.map(String)) {
    const job = pipeline.find((r) => r.id === id);
    if (!job) continue;
    const have = Q.items.find((i) => i.jobId === id && i.profile === profile && ACTIVE.includes(i.state));
    if (have) { if (confirm && have.state === 'queued') have.confirmed = true; continue; }
    const item = {
      qid: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, jobId: id, profile,
      company: job.company, title: job.title, region: job.region === 'india' ? 'india' : 'world', url: job.url, source: job.source,
      state: 'queued', confirmed: !!confirm, added: new Date().toISOString(), updated: new Date().toISOString(),
    };
    Q.items.push(item);
    added.push(item);
  }
  save();
  if (added.length) log('you', `${confirm ? 'Apply & submit' : 'Added to queue'}: ${added.length} job${added.length > 1 ? 's' : ''} (${added.map((i) => i.company).join(', ')}) · profile ${profile}`);
  kick();
  return added.length;
}

export function confirm(qids) {
  let n = 0;
  for (const i of Q.items) if (qids.includes(i.qid) && i.state === 'queued' && !i.confirmed) { i.confirmed = true; n++; }
  save();
  if (n) log('you', `Confirmed Apply & submit for ${n} queued job${n > 1 ? 's' : ''}`);
  kick();
}

export function pause(paused) { Q.paused = !!paused; save(); log('you', paused ? 'Paused the apply queue' : 'Resumed the apply queue'); kick(); }

export function remove(qid) { Q.items = Q.items.filter((i) => i.qid !== qid); save(); }
/** The user applied to these jobs themself: take them out of the queue so the runner never sends them again. */
export function dropJobs(ids, profile) {
  const mine = (i) => i.profile === profile && ACTIVE.includes(i.state) && ids.includes(i.jobId);
  const busy = Q.items.find((i) => mine(i) && i.state === 'filling');
  if (busy) throw new Error(`${label(busy)} is being filled right now. Wait for it to finish, then try again.`);
  const n = Q.items.length;
  Q.items = Q.items.filter((i) => !mine(i));
  if (Q.items.length !== n) save();
}
export function clearFinished() { Q.items = Q.items.filter((i) => ACTIVE.includes(i.state)); save(); }
/** The user looked at a draft platform's filled form in the window and says: send it. */
export const reviewOk = (qid) => serial(async () => {
  const item = byId(qid);
  if (item.state !== 'needs' || item.needs?.kind !== 'review') throw new Error('Only a job waiting for review can be submitted from here');
  log('you', `Reviewed and approved sending ${label(item)}`);
  const sendLabel = item.needs?.label || undefined;
  set(item, { reviewOk: true, state: 'filling', needs: null });
  await withPage(item, async (page) => {
    const { detectPage, adapterFor, trust } = await import('../../src/apply/platforms/index.mjs');
    const plat = await detectPage(page);
    await sendOrReview(item, page, { label: sendLabel, platform: plat.id, trust: trust(await adapterFor(plat.id)) });
  });
});

export function retry(qid) { const i = byId(qid); set(i, { state: 'queued', confirmed: true, needs: null, error: null, step: '' }); kick(); }
export function skip(qid) { const i = byId(qid); log('you', `Skipped ${label(i)} in the queue`); remove(qid); }

export function wentThrough(qid) {
  const i = byId(qid);
  record(i, 'Applied', 'applied via dashboard (confirmed by you)');
  recordSent({ profile: i.profile, platform: i.platform || '', company: i.company, role: i.title, url: i.url, via: 'dashboard: it went through' });
  if (i.key) setJob(i.key, { status: 'applied' });
  set(i, { state: 'submitted', needs: null, step: '', submittedAt: new Date().toISOString() });
  log('you', `Marked ${label(i)} as submitted`);
}

export const answer = (qid, answers) => serial(async () => {
  const item = byId(qid);
  const qs = item.needs?.questions || [];
  let profile = loadProfile(item.profile);
  for (const a of answers) {
    const q = qs[a.i];
    if (q && a.save && String(a.value).trim()) saveAnswer(profile, [String(a.phrase || phraseOf(q.label)).trim()], String(a.value).trim());
  }
  profile = loadProfile(item.profile);
  await withPage(item, async (page) => {
    const steps = answers.map((a) => stepFor(qs[a.i], String(a.value ?? '').trim())).filter(Boolean);
    const results = await runPlan(page, steps);
    log('you', `Answered ${steps.length} question${steps.length === 1 ? '' : 's'} for ${label(item)}`);
    set(item, { state: 'filling', needs: null, step: 'Continuing' });
    await decide(item, page, profile, await autoFill(page, profile));
    const bad = results.filter((r) => !r.ok).map((r) => r.line);
    if (bad.length && item.state === 'needs') set(item, { needs: { ...item.needs, message: `${item.needs.message} (Could not fill: ${bad.join('; ')})` } });
  });
});

export const resume = (qid) => serial(async () => {
  const item = byId(qid);
  const profile = loadProfile(item.profile);
  await withPage(item, async (page) => {
    set(item, { state: 'filling', needs: null, step: 'Continuing' });
    await decide(item, page, profile, await autoFill(page, profile));
  });
});

export const showWindow = (qid) => serial(async () => {
  const browser = await connect();
  try {
    if (qid) { const { page } = await pageFor(browser, byId(qid).key); await page.bringToFront(); setJob(byId(qid).key, { current: true }); }
    else await browser.contexts()[0]?.pages()[0]?.bringToFront();
  } finally { await browser.close(); }
});

export const closeWindow = () => serial(async () => {
  const browser = await connect().catch(() => null);
  if (browser) { await browser.contexts()[0].close().catch(() => {}); await browser.close().catch(() => {}); }
  writeState({ profile: null, current: null, jobs: {} });
  log('you', 'Closed the apply browser window');
});

export const windowInfo = () => { const s = readState(); return { profile: s.profile, tabs: Object.keys(s.jobs || {}).length }; };

// ---------- the work ----------
async function processItem(item) {
  set(item, { state: 'filling', step: 'Opening the form', error: null, needs: null });
  const profile = loadProfile(item.profile);
  let ctx;
  try {
    ctx = await openJob(item.jobId, profile);
  } catch (e) {
    if (e.code === 'LIMIT') return limitReached(item, e.message);
    if (e.code === 'CLOSED') { record(item, 'Discarded', 'posting closed (liveness check)'); return fail(item, `${e.message} Tracked as Discarded.`); }
    return fail(item, e.message);
  }
  try {
    set(item, { key: ctx.key, step: 'Getting to the form' });
    const r = await reachForm(ctx.page);
    set(item, { platform: r.platform, trust: r.trust, steps: r.steps });
    if (await reached(item, ctx.page, profile, r)) return;
    set(item, { step: 'Filling from your profile and saved answers' });
    let filled = await autoFill(ctx.page, profile);
    if (agentConfig().mode === 'always') filled = await withAgent(item, ctx.page, profile, filled);
    await decide(item, ctx.page, profile, filled);
  } catch (e) {
    fail(item, e.message.split('\n')[0]);
  } finally {
    await ctx.browser.close().catch(() => {});
  }
}

/** The daily limit is reached: pause the queue; this job waits for tomorrow. */
function limitReached(item, message) {
  Q.paused = true;
  set(item, { state: 'queued', step: '', needs: null, error: null });
  log('runner', `${message} The queue is paused.`);
}

/**
 * Where reachForm stopped. Returns true when the job is handled (parked, failed or sent), false when the
 * form is showing and filling can go on. Stops the code cannot get past go to the agent when it is on.
 */
async function reached(item, page, profile, r) {
  if (r.state === 'form') return false;
  if (r.state === 'closed') { record(item, 'Discarded', 'posting closed'); fail(item, 'The posting looks closed (tracked as Discarded).'); return true; }
  if (r.state === 'applied') { record(item, 'Applied', 'already applied on the site'); set(item, { state: 'submitted', step: '', needs: null }); log('runner', `${label(item)} was already applied to on ${r.platform}`); return true; }
  if (r.state === 'login') { needs(item, { kind: 'login', message: `${r.platform} asks you to sign in or create an account. Do it yourself in the browser window, then press Continue.` }); return true; }
  if (r.state === 'captcha') { needs(item, { kind: 'captcha', message: 'A captcha is showing. Solve it in the browser window, then press Continue.' }); return true; }
  if (r.state === 'blocked') { fail(item, `${r.platform} is never automated. Apply there yourself.`); return true; }
  if (r.state === 'contact') { needs(item, { kind: 'check', message: `No form: ${r.note || ''} ${r.emails?.length ? `Email: ${r.emails.join(', ')}.` : ''} ${r.links?.length ? `Links: ${r.links.slice(0, 3).join(' ')}` : ''} Ask Claude in chat to draft the email; mark it sent with “It went through”.` }); return true; }
  if (r.state === 'quick-apply') { await sendOrReview(item, page, { label: r.send[0], platform: r.platform, trust: r.trust, quick: true }); return true; }
  // choose | no-form | stuck | error: the code is out of moves.
  if (agentConfig().mode !== 'off') {
    const after = await withAgent(item, page, profile, null);
    if (after) { await decide(item, page, profile, after); return true; }
    return true;
  }
  needs(item, { kind: 'check', message: `Could not reach the form on ${r.platform} (${r.state}${r.note ? `: ${r.note}` : ''}). Open it in the window, then press Continue.` });
  return true;
}

/**
 * Hand the job to the applier agent, then read the page again. Returns the fresh autoFill result, or null when
 * the agent stopped the job (parked or failed here).
 */
async function withAgent(item, page, profile, filled) {
  set(item, { step: 'The applier agent is checking the form' });
  log('runner', `Applier agent started on ${label(item)}`);
  let res;
  try {
    res = await runApplier({ profile: item.profile, jobId: item.key, company: item.company, title: item.title, source: String(item.source || '').replace(/^jobspy:/, '') });
  } catch (e) {
    log('runner', `Applier agent could not run on ${label(item)}: ${e.message}`);
    return filled; // the code's own result still stands
  }
  const rep = res.report || {};
  set(item, { agent: { status: rep.status || 'no report', stopped: rep.stopped_because || '', changed: rep.script_changed || '', cost: res.cost, steps: rep.steps } });
  log('runner', `Applier agent on ${label(item)}: ${rep.status || 'no report'}${rep.stopped_because ? ` (${rep.stopped_because})` : ''}${rep.script_changed ? `; changed ${rep.script_changed}` : ''}${res.cost != null ? ` · $${res.cost.toFixed(3)}` : ''}`);
  if (rep.status === 'closed') { record(item, 'Discarded', 'posting closed (agent)'); fail(item, 'The posting is closed (tracked as Discarded).'); return null; }
  if (rep.status === 'applied') { record(item, 'Applied', 'already applied (agent)'); set(item, { state: 'submitted', step: '', needs: null }); return null; }
  if (rep.status === 'blocked' || rep.status === 'contact') {
    needs(item, { kind: 'check', message: `The applier agent stopped: ${rep.stopped_because || rep.status}. Finish in the window and click “It went through”, or press Continue.` });
    return null;
  }
  return autoFill(page, profile); // ready or needs-user: the page decides, not the report
}

/** Press the send control, unless the platform's script is still a draft: then the user reviews first. */
async function sendOrReview(item, page, { label: sendLabel, platform, trust, quick = false }) {
  if (trust !== 'verified' && !item.reviewOk) {
    return needs(item, { kind: 'review', message: `${platform}'s script is still a draft${quick ? ' and this is a one-click apply (the click sends)' : ''}. Look at the window: if it is right, press “Submit now”; or press the site's button yourself and click “It went through”.`, label: sendLabel || '' });
  }
  try { assertQuota(item.profile, platform); } catch (e) { if (e.code === 'LIMIT') return limitReached(item, e.message); throw e; }
  set(item, { step: 'Submitting', reviewOk: false });
  const shot = path.join(F.shots, `${item.profile}-${item.key}-sent-${today()}-${Date.now()}.png`);
  const res = await submit(page, { shot, label: sendLabel || undefined });
  if (res.status !== 'not-sent') {
    recordSent({ profile: item.profile, platform: res.platform, company: item.company, role: item.title, url: item.url, via: 'dashboard', status: res.status });
    recordRun(res.platform, res.status === 'confirmed', `dashboard ${res.status}`);
  }
  return afterSubmit(item, res);
}

async function withPage(item, fn) {
  try {
    const browser = await connect();
    try {
      const { page } = await pageFor(browser, item.key);
      await fn(page);
    } finally { await browser.close(); }
  } catch (e) {
    set(item, { state: 'needs', step: '', needs: { kind: 'check', message: `${e.message.split('\n')[0]}. Use Retry to open the form again.`, retry: true } });
  }
}

function needs(item, n) {
  set(item, { state: 'needs', step: '', needs: n });
  log('runner', `Stopped on ${label(item)}: ${n.message}`);
}
function fail(item, msg) {
  set(item, { state: 'failed', step: '', error: msg });
  log('runner', `Failed ${label(item)}: ${msg}`);
}
function record(item, state, note) {
  try { trackFromPipeline(item.jobId, state, note, item.profile); } catch (e) { log('runner', `Could not update the tracker for ${label(item)}: ${e.message}`); }
}

async function decide(item, page, profile, r, depth = 0) {
  if (r.closed) {
    record(item, 'Discarded', 'posting closed');
    return fail(item, 'The posting looks closed or missing (tracked as Discarded).');
  }
  if (r.login) return needs(item, { kind: 'login', message: 'This site asks you to sign in or create an account. Do it yourself in the browser window, then press Continue.' });
  if (r.captcha === 'challenge') return needs(item, { kind: 'captcha', message: 'A captcha is showing. Solve it in the browser window, then press Continue.' });
  if (!r.fields.length) return needs(item, { kind: 'check', message: 'No form fields found. Open the application form in the window (its Apply button), then press Continue.' });

  const required = r.open.filter((f) => f.required);
  if (required.length) {
    return needs(item, {
      kind: 'question',
      message: `${required.length} required question${required.length > 1 ? 's are' : ' is'} not covered by your profile or saved answers.`,
      questions: required.map(toQuestion),
    });
  }
  if (!r.send.length) {
    if (depth < 6 && (await clickNext(page))) {
      set(item, { step: `Next page (${depth + 2})` });
      return decide(item, page, profile, await autoFill(page, profile), depth + 1);
    }
    return needs(item, { kind: 'check', message: 'No submit button is visible. Finish the remaining page(s) in the window, then press Continue.' });
  }

  set(item, { sent: summarize(r.fields), leftEmpty: r.open.map((f) => f.label).filter(Boolean) });
  return sendOrReview(item, page, { platform: r.site, trust: r.trust });
}

function afterSubmit(item, res) {
  setJob(item.key, { status: res.status === 'confirmed' ? 'sent' : `submit:${res.status}` });
  if (res.status === 'confirmed') {
    record(item, 'Applied', 'applied via dashboard');
    setJob(item.key, { status: 'applied' });
    set(item, { state: 'submitted', shot: res.shot, submittedAt: new Date().toISOString(), step: '', needs: null });
    return log('runner', `Submitted ${label(item)}${item.sent ? ` (${item.sent.length} fields)` : ''}`);
  }
  if (res.status === 'captcha') return needs(item, { kind: 'unconfirmed', shot: res.shot, message: 'A captcha appeared on Submit. Solve it in the window and press the site’s submit button yourself, then click “It went through”.' });
  if (res.status === 'errors') return needs(item, { kind: 'errors', shot: res.shot, errors: res.errors, message: `The site showed errors after Submit: ${res.errors.join(' · ')}. Fix them in the window, then press Continue.` });
  if (res.status === 'unknown') return needs(item, { kind: 'unconfirmed', shot: res.shot, message: `Pressed “${res.sent}” but the page did not confirm it. Look at the window: if it went through, click “It went through”.` });
  return needs(item, { kind: 'check', message: `Not sent: ${res.detail}. Press the site’s submit button yourself and click “It went through”, or fix it and press Continue.` });
}

async function clickNext(page) {
  const all = page.locator('button, [role=button], input[type=submit], input[type=button]').filter({ visible: true });
  const hits = [];
  for (let i = 0; i < Math.min(await all.count(), 60); i++) {
    const t = ((await all.nth(i).innerText().catch(() => '')) || (await all.nth(i).getAttribute('value').catch(() => '')) || '').trim();
    if (/^(next|continue|next step|proceed|save (and|&) continue)$/i.test(t)) hits.push(i);
  }
  if (hits.length !== 1) return false;
  await all.nth(hits[0]).click();
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1200);
  return true;
}

const phraseOf = (labelText) => String(labelText || '').replace(/[*✱]/g, '').replace(/\(required\)/i, '').replace(/[?:.]+\s*$/, '').trim().toLowerCase().slice(0, 80);

function toQuestion(f) {
  return {
    label: f.label || f.sel, type: f.type, sel: f.sel, required: !!f.required, phrase: phraseOf(f.label),
    options: f.type === 'select' ? f.options || [] : (f.options || []).map((o) => o.text),
    optionSels: f.type === 'select' || !f.options ? null : f.options.map((o) => o.sel),
  };
}

function stepFor(q, value) {
  if (!q || value === '') return null;
  if (q.type === 'file') return null; // uploaded by the user in the window
  if (q.type === 'select') return { sel: q.sel, do: 'select', value: pickOption(q.options, value) || value, label: q.label };
  if (q.optionSels?.length) {
    const opts = q.options.map((text, k) => ({ text, sel: q.optionSels[k] }));
    const o = opts.find((x) => x.text === value) || pickOption(opts, value);
    if (!o) return null;
    return { sel: o.sel, do: q.type === 'buttons' ? 'click' : 'check', value: o.text, label: q.label };
  }
  return { sel: q.sel, do: q.type === 'combo' ? 'combo' : 'fill', value, label: q.label };
}

function summarize(fields) {
  return fields.map((f) => ({
    label: f.label || f.sel,
    value: f.options && f.type !== 'select' ? f.options.filter((o) => o.checked).map((o) => o.text).join(', ') : String(f.value || ''),
  })).filter((x) => x.value).slice(0, 80);
}

export function start() { kick(); }
