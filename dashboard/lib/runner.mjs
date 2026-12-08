// Apply queue: fills each confirmed job's form in the profile's visible browser window and submits it.
// The user's click on "Fill & submit" in the dashboard is the yes for exactly those jobs.
// When something is not covered (a question with no saved answer, a captcha, a sign-in, an unclear
// result) the job is parked under "Needs you" and the runner moves on to the next one.
// Soft filters: before filling a job with no recorded verdict, the runner soft-checks it itself
// (softcheck.mjs: the posting text + soft-filters.yml + cv.md, judged by the Claude CLI with no tools),
// one job at a time, and records the verdict like `npm run tracker -- softcheck`. pass -> fill and submit;
// fail -> never runs; unclear, or the check could not run -> "Needs you" with Apply anyway / Re-check / Skip.
import path from 'node:path';
import { readTsv, today } from '../../src/lib/store.mjs';
import { loadProfile, saveAnswer } from '../../src/lib/profile.mjs';
import { openJob, autoFill } from '../../src/apply/flow.mjs';
import { connect, pageFor, setJob, readState, writeState } from '../../src/apply/session.mjs';
import { runPlan, submit } from '../../src/apply/actions.mjs';
import { pickOption } from '../../src/apply/autoplan.mjs';
import { trackFromPipeline, recordSoftCheck } from '../../src/tracker.mjs';
import { F, readJson, writeJson, emit, log } from './state.mjs';
import { appFor, softDecision } from './soft.mjs';
import { softCheckJob } from './softcheck.mjs';

const ACTIVE = ['queued', 'softchecking', 'filling', 'needs'];
let Q = readJson(F.queue, { paused: false, items: [] });
// A restart while a form was being filled leaves it half done: hand it to the user.
// A soft check cut short, or an item parked by the old "Needs soft check" lane: check it (again).
for (const i of Q.items) if (i.state === 'softchecking' || i.state === 'softcheck') Object.assign(i, { state: 'queued', step: '', needs: null });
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
  // Apply recorded soft verdicts now (even when paused), so failed / unclear ones show at once.
  // Jobs with no verdict stay ready: processItem checks them first, one at a time.
  const apps = readTsv('applications');
  const ready = Q.items.filter((i) => i.state === 'queued' && i.confirmed).filter((i) => i.forceCheck || softGate(i, apps) !== 'stop');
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
export function clearFinished() { Q.items = Q.items.filter((i) => ACTIVE.includes(i.state)); save(); }
// ---------- soft filters ----------
const defaultChecker = (job, profileName) => softCheckJob(job, loadProfile(profileName));
let softChecker = defaultChecker;
/** Tests: replace the automatic check (job, profileName) -> { overall, rules, reason }. */
export function setSoftChecker(fn) { softChecker = fn || defaultChecker; }

/** Park a job under "Needs you" for its soft check (unclear verdict, or the check could not run). */
function softNeeds(item, kind, message) {
  if (!(item.state === 'needs' && item.needs?.kind === 'soft' && item.needs.message === message)) log('runner', `Stopped on ${label(item)}: ${message}`);
  set(item, { state: 'needs', step: '', needs: { kind: 'soft', soft: kind, message }, error: null });
}
function softFailed(item, message) {
  if (item.state !== 'softfailed') log('runner', `Not applying to ${label(item)}: ${message}`);
  set(item, { state: 'softfailed', step: '', needs: null, error: message });
}

/**
 * The recorded verdict, applied: 'go' (may run), 'stop' (now SoftFailed or under Needs you),
 * 'missing' (no verdict yet: run the automatic check).
 */
function softGate(item, apps = readTsv('applications')) {
  const d = softDecision(appFor(apps, item.url, item.profile), item.softOk);
  if (d.go) return 'go';
  if (d.state === 'softfailed') { softFailed(item, d.message); return 'stop'; }
  if (d.kind === 'unclear') { softNeeds(item, 'unclear', d.message); return 'stop'; }
  return 'missing';
}

/**
 * Before filling: make sure the job passed its soft check, running the automatic check when there is no
 * verdict (or when `force`, for Re-check). Returns true when filling may go ahead.
 */
export async function softStep(item, { force = false } = {}) {
  if (!force) {
    const g = softGate(item);
    if (g !== 'missing') return g === 'go';
  }
  set(item, { state: 'softchecking', step: 'Soft checking…', needs: null, error: null, softOk: false });
  log('runner', `Soft checking ${label(item)}`);
  let v;
  try {
    const job = readTsv('pipeline').find((r) => r.id === item.jobId) || { company: item.company, title: item.title, url: item.url };
    v = await softChecker(job, item.profile);
  } catch (e) {
    if (!Q.items.includes(item)) return false;
    softNeeds(item, 'error', `The automatic soft check could not run: ${String(e.message).split('\n')[0].replace(/\.+$/, '')}. Apply anyway, Re-check or Skip.`);
    return false;
  }
  if (!Q.items.includes(item)) return false; // skipped while checking
  try {
    recordSoftCheck(item.jobId, v.overall, v.reason, { profile: item.profile, who: 'runner' });
  } catch (e) { log('runner', `Could not record the soft check for ${label(item)}: ${e.message}`); }
  if (v.overall === 'pass') { log('runner', `Soft check pass: ${label(item)}`); return true; }
  if (v.overall === 'fail') { softFailed(item, `Soft filter failed: ${v.reason}`); return false; }
  softNeeds(item, 'unclear', `Soft check unclear: ${v.reason}. Apply anyway?`);
  return false;
}

/** applications.tsv changed (a verdict recorded outside the runner): look at the jobs waiting on one. */
export function softChanged() {
  const apps = readTsv('applications');
  for (const i of Q.items) {
    if (i.state !== 'needs' || i.needs?.kind !== 'soft') continue;
    const d = softDecision(appFor(apps, i.url, i.profile), i.softOk);
    if (d.go) set(i, { state: 'queued', needs: null });
    else if (d.state === 'softfailed') softFailed(i, d.message);
  }
  kick();
}
/** The user's "Apply anyway": an unclear verdict, or a check that could not run, counts as pass. */
export function softAccept(qid) {
  const i = byId(qid);
  if (i.state !== 'needs' || i.needs?.kind !== 'soft') throw new Error('Only a job waiting on its soft check can be applied anyway');
  set(i, { softOk: true, state: 'queued', confirmed: true, needs: null });
  log('you', `Apply anyway (soft check ${i.needs?.soft === 'error' ? 'did not run' : 'unclear'}): ${label(i)}`);
  kick();
}
/** Re-check: run the automatic soft check again, even if a verdict is recorded. */
export function softRecheck(qid) {
  const i = byId(qid);
  if (!['needs', 'softfailed', 'queued'].includes(i.state)) throw new Error('This job is busy');
  set(i, { state: 'queued', confirmed: true, needs: null, error: null, softOk: false, forceCheck: true });
  log('you', `Re-check soft filters: ${label(i)}`);
  kick();
}

export function retry(qid) { const i = byId(qid); set(i, { state: 'queued', confirmed: true, needs: null, error: null, step: '' }); kick(); }
export function skip(qid) { const i = byId(qid); log('you', `Skipped ${label(i)} in the queue`); remove(qid); }

export function wentThrough(qid) {
  const i = byId(qid);
  record(i, 'Applied', 'applied via dashboard (confirmed by you)');
  if (i.key) setJob(i.key, { status: 'applied' });
  set(i, { state: 'submitted', needs: null, step: '', submittedAt: new Date().toISOString() });
  log('you', `Marked ${label(i)} as submitted`);
}

export const answer = (qid, answers) => serial(async () => {
  const item = byId(qid);
  if (!softReady(item)) return;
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
  if (!softReady(item)) return;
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
/** For Answer / Continue on a job already past its check: still allowed by the recorded verdict? */
function softReady(item) {
  const g = softGate(item);
  if (g === 'missing') softNeeds(item, 'error', 'No soft check is recorded for this job. Re-check, Apply anyway or Skip.');
  return g === 'go';
}

async function processItem(item) {
  const force = !!item.forceCheck;
  if (force) set(item, { forceCheck: false });
  if (!(await softStep(item, { force }))) return;
  set(item, { state: 'filling', step: 'Opening the form', error: null, needs: null });
  const profile = loadProfile(item.profile);
  let ctx;
  try {
    ctx = await openJob(item.jobId, profile);
  } catch (e) {
    return fail(item, e.message);
  }
  try {
    set(item, { key: ctx.key, step: 'Filling from your profile and saved answers' });
    await decide(item, ctx.page, profile, await autoFill(ctx.page, profile));
  } catch (e) {
    fail(item, e.message.split('\n')[0]);
  } finally {
    await ctx.browser.close().catch(() => {});
  }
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

  set(item, { step: 'Submitting', sent: summarize(r.fields), leftEmpty: r.open.map((f) => f.label).filter(Boolean) });
  const shot = path.join(F.shots, `${item.profile}-${item.key}-sent-${today()}-${Date.now()}.png`);
  const res = await submit(page, { shot });
  setJob(item.key, { status: res.status === 'confirmed' ? 'sent' : `submit:${res.status}` });
  if (res.status === 'confirmed') {
    record(item, 'Applied', 'applied via dashboard');
    setJob(item.key, { status: 'applied' });
    set(item, { state: 'submitted', shot: res.shot, submittedAt: new Date().toISOString(), step: '', needs: null });
    return log('runner', `Submitted ${label(item)} (${item.sent.length} fields)`);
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

export function start() { softChanged(); }
