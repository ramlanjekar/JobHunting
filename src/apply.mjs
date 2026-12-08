#!/usr/bin/env node
// Apply helper: Claude decides, this script acts, in a visible browser window that stays open.
// Used by the apply skill (.claude/skills/apply/SKILL.md); also works by hand.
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
//   node src/apply.mjs profiles | close
//
// Never sends on its own: `click` refuses send controls; `submit` needs --yes.

import fs from 'node:fs';
import path from 'node:path';
import { readTsv, writeTsv, nextId, today, DATA } from './lib/store.mjs';
import { loadProfile, listProfiles, saveAnswer } from './lib/profile.mjs';
import { trackFromPipeline, normalizeState } from './tracker.mjs';
import { siteFor } from './apply/sites.mjs';
import { openJob, autoFill } from './apply/flow.mjs';
import { readFields, describe } from './apply/page-fields.mjs';
import { runPlan, submit } from './apply/actions.mjs';
import { connect, pageFor, readState, writeState, setJob } from './apply/session.mjs';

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
const COMMANDS = ['fields', 'fill', 'autofill', 'shot', 'submit', 'record', 'tabs', 'use', 'remember', 'profiles', 'close'];

function printFill(results) {
  [...new Set(results.map((r) => r.line))].forEach((l) => console.log(`  ${l}`));
}

async function fillAndReport(page, profile, { label }) {
  const r = await autoFill(page, profile);
  if (r.closed) return console.log(`CLOSED: the posting looks closed or missing (${r.url}). Record it: node src/apply.mjs record Discarded --note "closed"`);
  if (r.login) console.log(`SIGN-IN: the page asks for a password (${siteFor(r.url).account ? `${r.site} needs an account per company` : 'login wall'}). The user creates the account or signs in in the window; then run \`fields\`.`);
  if (!r.fields.length) return console.log(`No form fields on ${r.url}. Look at it (shot) and click through to the form ("Apply" buttons are allowed while nothing is filled).`);
  console.log(label);
  console.log(`site: ${r.site}  |  ${r.url}`);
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
  console.log(`send control: ${r.send.map((x) => `"${x}"`).join(', ') || '(none visible: multi-page form? look for "Next")'}`);
}

async function start(arg) {
  const profile = loadProfile(o.profile);
  const { browser, page, key, job, url } = await openJob(arg, profile, { again: !!o.again });
  try {
    if (o['no-fill']) return console.log(`opened ${key}: ${page.url()}`);
    await fillAndReport(page, profile, { label: `job ${key}: ${job ? `${job.company} | ${job.title} | ${job.location}` : url}  (profile: ${profile.name})` });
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
        const info = await readFields(page, { combos: siteFor(page.url()).combos });
        console.log(`${info.url}${info.captcha ? `  captcha: ${info.captcha}` : ''}${info.login ? '  SIGN-IN PAGE' : ''}${info.closed ? '  CLOSED?' : ''}`);
        info.fields.filter((f) => o.all || !(f.value || f.options?.some((x) => x.checked))).forEach((f) => console.log(describe(f)));
        console.log(`send control: ${info.send.map((s) => `"${s}"`).join(', ') || '(none visible)'}`);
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
      return withPage(async (page, key) => {
        const r = await submit(page, { label: o.label, shot: path.join(DATA, 'apply-shots', `${readState().profile}-${key}-sent-${today()}.png`) });
        setJob(key, { status: r.status === 'confirmed' ? 'sent' : `submit:${r.status}` });
        console.log(`submit: ${r.status}${r.sent ? ` (pressed "${r.sent}")` : ''}  ${r.url || ''}`);
        if (r.detail) console.log(r.detail);
        if (r.errors?.length) console.log(`errors on page: ${r.errors.join(' · ')}`);
        if (r.status === 'captcha') console.log('A captcha appeared: the user solves it in the window, then presses the send button themself, or tells Claude to run submit --yes again.');
        if (r.status !== 'not-sent') console.log(`page says: ${r.snippet}\nscreenshot: ${r.shot}`);
        if (r.status === 'confirmed') console.log('Next: node src/apply.mjs record');
      });
    case 'record': {
      const s = readState();
      const key = o.job || s.current;
      const job = s.jobs[key];
      if (!job) throw new Error('No current job to record.');
      const state = normalizeState(o._[0] || 'Applied');
      const note = [o.note, state === 'Applied' ? `applied via apply helper ${today()}` : ''].filter(Boolean).join(' | ');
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
    case 'close': {
      const browser = await connect().catch(() => null);
      if (browser) { await browser.contexts()[0].close().catch(() => {}); await browser.close().catch(() => {}); }
      writeState({ profile: null, current: null, jobs: {} });
      return console.log('closed');
    }
  }
}

main().catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
