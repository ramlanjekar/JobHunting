#!/usr/bin/env node
// Apply helper: Claude decides, this script acts, in a visible browser window that stays open.
// Used by the apply skill (.claude/skills/job-apply/SKILL.md); also works by hand.
//
//   node src/apply.mjs <pipeline-id|url> [--profile p]  open the form in a new tab and fill what the profile
//                                                       and saved answers cover; print what is left
//   node src/apply.mjs fields [--all]       current tab's fields (one line each; --all includes filled ones)
//   node src/apply.mjs fill '<json>'|file|- steps: [{"sel","do":"fill|select|check|uncheck|upload|combo|click|press","value"}]
//   node src/apply.mjs autofill             fill again from profile + answers (after "Next" on multi-page forms)
//   node src/apply.mjs shot [file]          screenshot of the current tab
//   node src/apply.mjs submit --yes [--label "Submit application"]   ONLY after the user said yes for this job
//   node src/apply.mjs record [State] [--note ..]   track the current job for the profile (default Applied)
//   node src/apply.mjs tabs | use <job>     list jobs in the window / switch the current one
//   node src/apply.mjs remember "<phrase>|<phrase>" "<answer>"   save an answer to profiles/<p>/answers.yml
//   node src/apply.mjs login [board ...] [--profile p]   open board sign-in pages in the window (the person signs in)
//   node src/apply.mjs profiles | close
//
// For the applier agent (and anyone driving by hand):
//   node src/apply.mjs reach                the current tab: from posting to form (handoffs, Apply, embedded forms), then fill
//   node src/apply.mjs detect               which platform the tab is on, its script's trust, the buttons it sees
//   node src/apply.mjs snapshot [--max N] [--links]   text outline of the page (accessibility tree), dialog/form first
//   node src/apply.mjs run <script.mjs>     a throwaway script: export default async ({ page, profile, log }) => {}
//                                           (kept under data/agent-scratch/; it must never press a send control)
//   node src/apply.mjs note <platform> "<text>"   add a line to the shared suggestions file
//   node src/apply.mjs quota                today's sent count against the daily limit (config/apply.yml)
//
// Never sends on its own: `click` refuses send controls (and a board's one-click apply); `submit` needs --yes.

import fs from 'node:fs';
import path from 'node:path';
import { readTsv, writeTsv, nextId, today, DATA, useProfile } from './lib/store.mjs';
import { loadProfile, listProfiles, saveAnswer, resolveProfileName } from './lib/profile.mjs';
import { trackFromPipeline, normalizeState } from './tracker.mjs';
import { openJob, autoFill, reachForm } from './apply/flow.mjs';
import { readFields, describe, describeButtons } from './apply/page-fields.mjs';
import { runPlan, submit } from './apply/actions.mjs';
import { connect, ensureWindow, pageFor, readState, writeState, setJob, SIGN_IN_PAGES } from './apply/session.mjs';
import { detectPage, adapterFor, trust, readStats, recordRun } from './apply/platforms/index.mjs';
import { quota, assertQuota, recordSent, describeQuota } from './apply/limits.mjs';
import { snapshot } from './apply/snapshot.mjs';
import { ROOT } from './lib/store.mjs';

function opts(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      o[k] = argv[i + 1] != null && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    } else o._.push(argv[i]);
  }
  return o;
}

const [cmd, ...rest] = process.argv.slice(2);
const o = opts(rest);
// Job lists and applications are per person (data/profiles/<name>/).
try { useProfile(resolveProfileName((typeof o.profile === 'string' && o.profile) || readState().profile || undefined)); } catch {}
const COMMANDS = ['fields', 'fill', 'autofill', 'shot', 'submit', 'record', 'tabs', 'use', 'remember', 'profiles', 'close', 'login', 'reach', 'detect', 'snapshot', 'run', 'note', 'quota'];
const SUGGESTIONS = path.join(ROOT, '.claude', 'skills', 'job-apply', 'suggestions.md');

function printFill(results) {
  [...new Set(results.map((r) => r.line))].forEach((l) => console.log(`  ${l}`));
}

async function fillAndReport(page, profile, { label }) {
  const r = await autoFill(page, profile);
  if (r.closed) return console.log(`CLOSED: the posting looks closed or missing (${r.url}). Record it: node src/apply.mjs record Discarded --note "closed"`);
  if (label) console.log(label);
  console.log(`platform: ${r.site} (${r.kind}, script ${r.trust}${r.trust === 'draft' ? ': check every step, review before sending' : ''})  |  ${r.url}`);
  if (r.login) console.log(`SIGN-IN: the page asks to sign in${r.account ? ` (${r.site} needs an account per company)` : ''}. The user signs in or creates the account in the window (never the agent); then run \`autofill\`.`);
  if (!r.fields.length) return console.log(`No form fields here. Run \`reach\` to get from the posting to the form, or \`snapshot\` to look.${r.buttons.length ? `\nbuttons:\n${describeButtons(r.buttons)}` : ''}`);
  if (r.captcha) console.log(`captcha: ${r.captcha === 'challenge' ? 'A CHALLENGE IS SHOWING: the user solves it in the window' : 'widget on page (often invisible; may appear on submit)'}`);
  console.log(`filled ${r.results.filter((x) => x.ok).length}:`);
  printFill(r.results);
  if (r.prefilled.length) {
    console.log(`prefilled by the site (check against the profile; overwrite or clear if wrong):`);
    r.prefilled.forEach((f) => console.log(`  ${describe(f)}`));
  }
  console.log(r.open.length ? `open ${r.open.length} (* = required):` : 'open: none');
  r.open.forEach((f) => console.log(`  ${describe(f)}`));
  if (r.skipped.length) console.log(`left empty (optional, nothing in profile): ${r.skipped.map((f) => f.label).join(' · ')}`);
  const nexts = r.buttons.filter((b) => b.kind === 'next').map((b) => `"${b.text}" -> ${b.sel}`);
  console.log(`send control: ${r.send.map((x) => `"${x}"`).join(', ') || '(none visible)'}${nexts.length ? `  |  next page: ${nexts.join(', ')}` : ''}`);
}

/** Print where reachForm stopped and what to do about it. Returns true when the form is showing. */
function reportReach(r) {
  if (r.steps.length) console.log(`steps: ${r.steps.join(' · ')}`);
  const at = `${r.platform} (${r.kind || '?'}, script ${r.trust || 'draft'})`;
  const say = {
    form: `form on ${at}`,
    login: `SIGN-IN on ${at}: the user signs in or creates the account in the window; then \`reach\` again.`,
    captcha: `CAPTCHA on ${at}: the user solves it in the window; then \`reach\` again.`,
    closed: `CLOSED: ${at} says the posting is gone. node src/apply.mjs record Discarded --note "closed"`,
    applied: `ALREADY APPLIED on ${at}. node src/apply.mjs record Applied --note "applied earlier"`,
    'quick-apply': `ONE-CLICK APPLY on ${at}: pressing ${r.send?.map((t) => `"${t}"`).join(' / ')} sends the application at once. Ask the user; on yes: submit --yes --label "${r.send?.[0]}"`,
    contact: `NO FORM on ${at}: ${r.note || ''}${r.emails?.length ? `\nemails: ${r.emails.join(', ')}` : ''}${r.links?.length ? `\nlinks: ${r.links.join(' ')}` : ''}${r.text ? `\npost: ${r.text.slice(0, 600)}` : ''}`,
    blocked: `BLOCKED: ${r.platform} is never automated.`,
    choose: `SEVERAL ways in on ${at}: ${r.entries?.map((t) => `"${t}"`).join(', ')}. Pick one with fill [{"sel":"text=...","do":"click"}] then \`reach\`.`,
    'no-form': `NO FORM and no Apply button found on ${at}. Look with \`snapshot\`.`,
    stuck: `STUCK on ${at}: ${r.note || ''}. Look with \`snapshot\`.`,
    error: `ERROR on ${at}: ${r.note || ''}`,
  }[r.state] || `${r.state} on ${at}`;
  console.log(say);
  return r.state === 'form';
}

async function start(arg) {
  const profile = loadProfile(o.profile);
  let opened;
  try {
    opened = await openJob(arg, profile, { again: !!o.again });
  } catch (e) {
    if (e.code === 'CLOSED') return console.log(`CLOSED: ${e.message} Record it: npm run tracker -- track ${e.job?.id || '<id>'} Discarded`);
    throw e;
  }
  const { browser, page, key, job, url } = opened;
  try {
    console.log(`job ${key}: ${job ? `${job.company} | ${job.title} | ${job.location}` : url}  (profile: ${profile.name})  ${describeQuota(quota(profile.name))}`);
    if (o['no-fill']) return console.log(`opened ${key}: ${page.url()}`);
    const r = await reachForm(page);
    setJob(key, { platform: r.platform });
    if (reportReach(r)) await fillAndReport(page, profile, { label: '' });
  } finally { await browser.close(); }
}

async function withPage(fn) {
  const browser = await connect();
  try {
    const { page, key, job } = await pageFor(browser, o.job);
    return await fn(page, key, job);
  } finally { await browser.close(); }
}

function readPlan(src) {
  if (!src) throw new Error('fill needs a plan: JSON text, a file, or - for stdin');
  const text = src === '-' ? fs.readFileSync(0, 'utf8') : src.trim().startsWith('[') ? src : fs.readFileSync(src, 'utf8');
  const plan = JSON.parse(text);
  if (!Array.isArray(plan)) throw new Error('A plan is a JSON array of steps');
  const profile = loadProfile(readState().profile || o.profile);
  return plan.map((s) => (s.do === 'upload' && s.value === 'resume' ? { ...s, value: profile.resume } : s));
}

async function main() {
  if (!cmd) return console.log('Usage: node src/apply.mjs <pipeline-id|url> | ' + COMMANDS.join(' | '));
  if (!COMMANDS.includes(cmd)) return start(cmd);

  switch (cmd) {
    case 'profiles':
      return console.log(listProfiles().map((p) => { const x = loadProfile(p); return `${p}: ${x.candidate.full_name || '?'} | résumé ${x.resume ? path.basename(x.resume) : 'MISSING'} | ${x.answers.length} saved answers`; }).join('\n') || 'No profiles. Copy profiles/example/.');
    case 'fields':
      return withPage(async (page) => {
        const a = await adapterFor((await detectPage(page)).id);
        const info = await readFields(page, { combos: a.combos, adapter: a });
        console.log(`${info.url}${info.captcha ? `  captcha: ${info.captcha}` : ''}${info.login ? '  SIGN-IN PAGE' : ''}${info.closed ? '  CLOSED?' : ''}`);
        info.fields.filter((f) => o.all || !(f.value || f.options?.some((x) => x.checked))).forEach((f) => console.log(describe(f)));
        console.log(`send control: ${info.send.map((s) => `"${s}"`).join(', ') || '(none visible)'}`);
        if (o.all) console.log(describeButtons(info.buttons));
      });
    case 'fill':
      return withPage(async (page) => printFill(await runPlan(page, readPlan(o._[0]))));
    case 'autofill':
      return withPage((page, key) => fillAndReport(page, loadProfile(readState().profile), { label: `job ${key} (profile: ${readState().profile})` }));
    case 'shot':
      return withPage(async (page, key) => {
        const file = path.resolve(o._[0] || path.join(DATA, 'apply-shots', `${readState().profile}-${key}-${Date.now()}.png`));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        await page.screenshot({ path: file, fullPage: !o.viewport });
        console.log(file);
      });
    case 'submit':
      if (o.yes !== true) throw new Error('submit needs --yes, and only after the user said yes to this application in chat.');
      return withPage(async (page, key, job) => {
        const prof = readState().profile;
        const plat = await detectPage(page);
        assertQuota(prof, plat.id);
        const r = await submit(page, { label: o.label, shot: path.join(DATA, 'apply-shots', `${prof}-${key}-sent-${today()}.png`) });
        if (r.status !== 'not-sent') {
          recordSent({ profile: prof, platform: r.platform, company: job?.company, role: job?.role, url: job?.source || job?.url, via: 'submit', status: r.status });
          recordRun(r.platform, r.status === 'confirmed', r.status);
        }
        setJob(key, { status: r.status === 'confirmed' ? 'sent' : `submit:${r.status}` });
        console.log(`submit: ${r.status}${r.sent ? ` (pressed "${r.sent}")` : ''}  ${r.url || ''}`);
        if (r.detail) console.log(r.detail);
        if (r.errors?.length) console.log(`errors on page: ${r.errors.join(' · ')}`);
        if (r.status === 'captcha') console.log('A captcha appeared: the user solves it in the window, then presses the send button themself, or tells Claude to run submit --yes again.');
        if (r.status !== 'not-sent') console.log(`page says: ${r.snippet}\nscreenshot: ${r.shot}`);
        if (r.status === 'confirmed') console.log('Next: node src/apply.mjs record');
        console.log(describeQuota(quota(prof)));
      });
    case 'record': {
      const s = readState();
      const key = o.job || s.current;
      const job = s.jobs[key];
      if (!job) throw new Error('No current job to record.');
      const state = normalizeState(o._[0] || 'Applied');
      const note = [o.note, state === 'Applied' ? `applied via apply helper ${today()}` : ''].filter(Boolean).join(' | ');
      if (state === 'Applied' && !/earlier/i.test(o.note || '')) recordSent({ profile: s.profile, platform: job.platform || '', company: job.company, role: job.role, url: job.source || job.url, via: 'record' });
      if (job.pipelineId) {
        const app = trackFromPipeline(job.pipelineId, state, note, s.profile);
        console.log(`Tracked #${app.id}: ${app.company} | ${app.role} -> ${app.status} (${s.profile})`);
      } else {
        const apps = readTsv('applications');
        const app = { id: nextId(apps), date: today(), company: o.company || job.company || new URL(job.url).hostname, role: o.role || job.role || '', status: state, url: job.source || job.url, notes: note, updated: today(), profile: s.profile };
        apps.push(app);
        writeTsv('applications', apps);
        console.log(`Tracked #${app.id}: ${app.company} | ${app.role} -> ${state} (${s.profile})`);
      }
      return setJob(key, { status: state.toLowerCase() });
    }
    case 'tabs': {
      const s = readState();
      console.log(`profile: ${s.profile || '-'}  current: ${s.current || '-'}`);
      return Object.entries(s.jobs).forEach(([k, j]) => console.log(`${k === s.current ? '>' : ' '} ${k}  ${j.status.padEnd(14)} ${j.company || ''} ${j.role ? `| ${j.role}` : ''}  ${j.url}`));
    }
    case 'use': {
      const s = readState();
      if (!s.jobs[o._[0]]) throw new Error(`No job ${o._[0]} in the window. See: node src/apply.mjs tabs`);
      setJob(o._[0], { current: true });
      return withPage(async (page, key) => { await page.bringToFront(); console.log(`current: ${key} ${page.url()}`); });
    }
    case 'remember': {
      const [phrases, answer] = o._;
      if (!phrases || answer == null) throw new Error('remember "<phrase>|<phrase>" "<answer>"');
      const profile = loadProfile(o.profile || readState().profile || undefined);
      const e = saveAnswer(profile, phrases.split('|').map((p) => p.trim()).filter(Boolean), answer, o.note);
      return console.log(`saved for ${profile.name}: ${e.q.join(' | ')} -> ${e.a}`);
    }
    case 'reach':
      return withPage(async (page, key) => {
        const r = await reachForm(page);
        setJob(key, { platform: r.platform });
        if (reportReach(r)) await fillAndReport(page, loadProfile(readState().profile), { label: '' });
      });
    case 'detect':
      return withPage(async (page) => {
        const plat = await detectPage(page);
        const a = await adapterFor(plat.id);
        const st = readStats()[plat.id];
        console.log(`${plat.id} (${plat.kind}, found by ${plat.via})  script: ${trust(a)}${st ? `  runs: ${st.ok} ok, ${st.failed} failed` : ''}  file: src/apply/platforms/${fs.existsSync(path.join(ROOT, 'src/apply/platforms', `${plat.id}.mjs`)) ? `${plat.id}.mjs` : 'generic.mjs (no own script)'}`);
        console.log(`playbook: .claude/skills/job-apply/platforms/${plat.id}.md${fs.existsSync(path.join(ROOT, '.claude/skills/job-apply/platforms', `${plat.id}.md`)) ? '' : ' (none yet)'}`);
        const info = await readFields(page, { combos: a.combos, adapter: a });
        console.log(`${info.fields.length} fields${info.login ? ', SIGN-IN' : ''}${info.closed ? ', CLOSED?' : ''}${info.applied ? ', APPLIED' : ''}${info.captcha ? `, captcha ${info.captcha}` : ''}${info.frames.length ? `, embedded form: ${info.frames[0]}` : ''}`);
        console.log(describeButtons(info.buttons) || '(no apply/send/next buttons)');
      });
    case 'snapshot':
      return withPage(async (page) => console.log(await snapshot(page, { max: Number(o.max) || 160, links: !!o.links, full: !!o.full })));
    case 'run': {
      const src = o._[0];
      if (!src || !fs.existsSync(src)) throw new Error('run <script.mjs>: a file exporting default async ({ page, profile, log }) => {}');
      const dir = path.join(DATA, 'agent-scratch');
      fs.mkdirSync(dir, { recursive: true });
      const keep = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${path.basename(src)}`);
      fs.copyFileSync(src, keep);
      return withPage(async (page) => {
        const mod = await import(`file://${path.resolve(keep)}`);
        const out = await mod.default({ page, profile: loadProfile(readState().profile), log: (...a) => console.log(...a) });
        if (out !== undefined) console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1));
        console.log(`ran ${path.basename(src)} (kept as ${path.relative(ROOT, keep)})  now at ${page.url()}`);
      });
    }
    case 'note': {
      const [platform, ...text] = o._;
      if (!platform || !text.length) throw new Error('note <platform> "<what happened, what would fix it>"');
      if (!fs.existsSync(SUGGESTIONS)) fs.writeFileSync(SUGGESTIONS, '# Suggestions from apply runs\n\nOne line per problem, newest last. Written by agents with `node src/apply.mjs note`; read and cleared by the learning step.\n\n');
      const line = `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} [${platform}] ${text.join(' ').replace(/\s+/g, ' ').trim()}\n`;
      fs.appendFileSync(SUGGESTIONS, line);
      return console.log(`noted: ${line.trim()}`);
    }
    case 'quota': {
      const prof = o.profile || readState().profile || loadProfile().name;
      return console.log(describeQuota(quota(prof, o.platform || '')));
    }
    case 'login': {
      const profile = loadProfile(o.profile);
      const boards = o._.length ? o._ : Object.keys(SIGN_IN_PAGES).filter((b) => b !== 'indeed');
      const unknown = boards.filter((b) => !SIGN_IN_PAGES[b]);
      if (unknown.length) throw new Error(`No sign-in page for ${unknown.join(', ')}. Boards: ${Object.keys(SIGN_IN_PAGES).join(', ')}`);
      const browser = await ensureWindow(profile.name);
      try {
        const ctx = browser.contexts()[0];
        for (const b of boards) {
          const page = ctx.pages().find((p) => p.url() === 'about:blank') || (await ctx.newPage());
          await page.goto(SIGN_IN_PAGES[b], { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => console.log(`${b}: ${e.message.split('\n')[0]}`));
          console.log(`${b}: ${page.url()}`);
        }
      } finally { await browser.close(); }
      return console.log(`Opened in the apply window for ${profile.name}. Sign in (or create the account) yourself in each tab; the window keeps it.`);
    }
    case 'close': {
      const browser = await connect().catch(() => null);
      if (browser) { await browser.contexts()[0].close().catch(() => {}); await browser.close().catch(() => {}); }
      writeState({ profile: null, current: null, jobs: {} });
      return console.log('closed');
    }
  }
}

main().catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
