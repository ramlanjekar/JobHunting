#!/usr/bin/env node
// Dashboard server: serves dashboard/public and a JSON API over the project's scripts and data.
//   npm run dashboard   ->  http://localhost:4310   (listens on 127.0.0.1 only)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { readTsv, writeTsv, nextId, today, ROOT, DATA, useProfile, files, pipelineFiles } from '../src/lib/store.mjs';
import { listProfiles, loadProfile, saveAnswer, removeAnswer, loadSoftFilters, PROFILES } from '../src/lib/profile.mjs';
import { trackFromPipeline, normalizeState, STATES } from '../src/tracker.mjs';
import { regionOf } from '../src/lib/filters.mjs';
import { findAnswer } from '../src/apply/autoplan.mjs';
import crypto from 'node:crypto';
import { F, settings, saveSettings, subscribe, emit, log, activity, notes, setNote } from './lib/state.mjs';
import { fitScores as storedFits, needsScore, FIT_FILE } from '../src/lib/fit.mjs';
import { SKIP_REASONS, addSkips, cleanReason, readSkips, reasonText, removeSkips } from '../src/lib/skips.mjs';
import { CLOSED_FILE } from '../src/lib/closed.mjs';
import { searchRel } from '../src/lib/settings.mjs';
// A score from an older prompt, or a title-only one whose description a scan has since saved, is marked stale:
// it still shows, and the button scores it again.
const fitScores = (profile, pipeline, roles) => new Proxy(shareScores(storedFits(profile), pipeline, roles), { get: (o, url) => (o[url] && needsScore(o[url], url) ? { ...o[url], stale: true } : o[url]) });
import { roleIndex, shareScores, sameOpening, pageGone, SENT_STATES } from '../src/lib/roles.mjs';
import { allPlaces } from './public/js/group.js';
import * as scorer from './lib/score.mjs';
import { listJobs } from './lib/lists.mjs';
import { searchConfig, saveSearchConfig, sources, toggleSource, addCompany, setCandidate, filtersOffNow, saveFiltersOff } from './lib/configs.mjs';
import { hardFiltersFor } from '../src/lib/hardfilters.mjs';
import { filtersDir } from '../src/lib/custom-filters.mjs';
import { runScan, stopScan, scanState } from './lib/scan.mjs';
import * as runner from './lib/runner.mjs';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT || 4310);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };
const ACTIVE = ['queued', 'filling', 'needs'];
const changed = (what) => emit('changed', { what });

// ---------- the page's data ----------
function profileInfo(name) {
  if (!name) return null;
  const p = loadProfile(name);
  const stat = (f) => (f && fs.existsSync(f) ? fs.statSync(f) : null);
  const raw = fs.existsSync(p.answersPath) ? loadAnswersRaw(p.answersPath) : [];
  const FACTS = [['notice_period', 'Notice period', 'notice period'], ['current_ctc_lpa', 'Current CTC (LPA)', 'current ctc'], ['expected_ctc_lpa', 'Expected CTC (LPA)', 'expected ctc'], ['work_authorization', 'Work authorization', 'sponsorship']];
  const missing = FACTS.filter(([k, , q]) => !String(p.candidate[k] || '').trim() && !findAnswer(q, p.answers)).map(([key, label]) => ({ key, label }));
  const rs = stat(p.resume); const cs = stat(p.cvPath);
  const soft = loadSoftFilters(p);
  return {
    name, candidate: p.candidate, target: p.data.target || {}, blocklist: p.data.blocklist || [],
    resume: p.resume ? { file: path.basename(p.resume), mtime: rs?.mtime } : null,
    cv: cs ? { mtime: cs.mtime, size: cs.size } : null,
    answers: raw, missing,
    softFilters: { file: path.relative(ROOT, soft.path), exists: soft.exists, rules: soft.rules, errors: soft.errors },
  };
}
function loadAnswersRaw(file) {
  try {
    const list = YAML.parse(fs.readFileSync(file, 'utf8')) || [];
    return (Array.isArray(list) ? list : []).filter((e) => e && e.q != null).map((e) => ({ q: [].concat(e.q).map(String), a: e.a == null ? '' : String(e.a), note: e.note || '' }));
  } catch { return []; }
}

/** The jobs as the page shows them: listed, with their role, and with where each stands (view). */
function pageJobs(pipeline, apps, profile) {
  const nts = notes();
  const why = new Map();
  try { for (const e of readSkips(profile)) for (const u of e.urls || []) why.set(u, reasonText(e)); } catch { /* damaged file: the lists still show */ }
  const q = runner.queue();
  const activeByJob = Object.fromEntries(q.items.filter((i) => i.profile === profile && ACTIVE.includes(i.state)).map((i) => [i.jobId, i]));
  const roles = roleIndex(pipeline);
  const appByUrl = Object.fromEntries(apps.map((a) => [a.url, a]));
  // Applied to one posting = the whole role is done, for later scans' postings of it too (until REOPEN_DAYS).
  const sentByRole = new Map();
  for (const r of pipeline) { const a = appByUrl[r.url]; if (a && SENT_STATES.has(a.status) && !(sentByRole.get(roles.get(r.id))?.date > a.date)) sentByRole.set(roles.get(r.id), a); }
  return listJobs(pipeline, { profile, fits: fitScores(profile, pipeline, roles) }).map((j) => {
    const app = appByUrl[j.url];
    const qi = activeByJob[j.id];
    const role = roles.get(j.id);
    const sent = sentByRole.get(role);
    const via = sent && (sent === app || sameOpening(j, sent)) ? sent : null;
    const view = j.status === 'skipped' ? 'skipped' : qi ? 'queued' : via || (app && !['Evaluated', 'SoftFailed'].includes(app.status)) ? 'applied' : app ? 'evaluated' : 'new';
    return { ...j, role, gone: !role.startsWith('job:') && pageGone(j), note: nts[j.id] || '', skipWhy: view === 'skipped' ? why.get(j.url) || '' : '', view, queueState: qi?.state || null, app: app ? { id: app.id, status: app.status } : null, appliedVia: via && via !== app ? { status: via.status, location: via.location } : null };
  });
}

// The job list is the slow part (every row through every filter) and by far the biggest, while most updates (a log line, a
// queue step) don't touch it. So it is built again only when something it is made from changed.
let built = { key: '', jobs: [] };
const ownFilters = (profile) => { try { return fs.readdirSync(filtersDir(profile)).filter((f) => f.endsWith('.cjs')).sort().map((f) => path.join(filtersDir(profile), f)); } catch { return []; } };
function jobsNow(pipeline, apps, profile) {
  const at = (f) => { try { const s = fs.statSync(f); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };
  const inputs = [...Object.values(pipelineFiles()), files().applications, F.notes, path.join(path.dirname(F.notes), 'skip-reasons.json'), FIT_FILE, CLOSED_FILE, path.join(ROOT, 'config/scoring.yml'), path.join(ROOT, searchRel(profile || 'example', 'search.yml')), path.join(ROOT, searchRel('example', 'search.yml')), ...(profile ? [path.join(PROFILES, profile, 'profile.yml'), ...ownFilters(profile)] : [])];
  const queue = runner.queue().items.map((i) => [i.profile, i.jobId, i.state]);
  const key = crypto.createHash('sha1').update(JSON.stringify([profile, today(), jobsStale, inputs.map(at), queue])).digest('hex');
  if (key !== built.key) built = { key, jobs: pageJobs(pipeline, apps, profile) };
  return built;
}
let jobsStale = Date.now(); // new with every start of the server (the code may have changed) and raised when a scan ends (it may have saved descriptions only)

/** have: the job list version the page already holds; the list is left out when that is still the current one. */
function bootstrap({ have } = {}) {
  const st = settings();
  const profile = st.profile;
  const q = runner.queue();
  const pipeline = readTsv('pipeline');
  const byUrl = new Map(pipeline.map((r) => [r.url, r]));
  const apps = readTsv('applications')
    .filter((a) => !profile || !a.profile || a.profile === profile)
    .map((a) => ({ ...a, region: byUrl.get(a.url)?.region || regionOf({ location: a.location, source: '' }), pipelineId: byUrl.get(a.url)?.id || null }));
  const { key, jobs } = jobsNow(pipeline, apps, profile);
  const scan = scanState();
  return {
    today: today(), settings: st, profile, profiles: listProfiles(), states: STATES,
    jobsVersion: key, jobs: have === key ? undefined : jobs, apps, runs: readTsv('runs').reverse(), scan: { running: scan.running, lines: scan.lines.slice(-200), last: scan.last },
    search: searchConfig(), hardFilters: hardFiltersFor(profile), filtersOff: filtersOffNow(), skipReasons: SKIP_REASONS, sources: sources(scan.last),
    queue: q, window: runner.windowInfo(), activity: activity(300), profileInfo: profileInfo(profile), scoring: scorer.state(),
  };
}

// ---------- actions ----------
const pipelineSet = (ids, status) => {
  const rows = readTsv('pipeline');
  let n = 0;
  for (const r of rows) if (ids.map(String).includes(r.id)) { r.status = status; n++; }
  writeTsv('pipeline', rows);
  return n;
};
const need = (cond, msg) => { if (!cond) throw new Error(msg); };
const prof = () => { const p = settings().profile; need(p, 'No profile yet: create one on the Profile page'); return p; };

/** Jobs the page may still skip: not applied to, not in the queue (either can change while the Skip dialog is open). */
function skippable(pipeline, profile) {
  const apps = readTsv('applications').filter((a) => !a.profile || a.profile === profile);
  return new Set(jobsNow(pipeline, apps, profile).jobs.filter((j) => j.view === 'new' || j.view === 'evaluated').map((j) => j.id));
}

const ROUTES = {
  'GET /api/bootstrap': bootstrap,

  'POST /api/profile/select': ({ name }) => { need(listProfiles().includes(name), `No profile ${name}`); saveSettings({ profile: name }); useProfile(name); log('you', `Switched to profile ${name}`); changed('profile'); },
  'POST /api/profile/new': ({ name }) => {
    need(/^[a-z][a-z0-9_-]{1,30}$/.test(name || ''), 'Profile name: lower-case letters, digits, - or _');
    const dir = path.join(PROFILES, name);
    need(!fs.existsSync(dir), `profiles/${name} already exists`);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ['profile.yml', 'answers.yml', 'soft-filters.yml']) fs.copyFileSync(path.join(PROFILES, 'example', f), path.join(dir, f));
    fs.cpSync(path.join(PROFILES, 'example', 'search'), path.join(dir, 'search'), { recursive: true }); // their own search settings
    saveSettings({ profile: name });
    useProfile(name);
    log('you', `Created profile ${name}`);
    changed('profile');
  },
  'POST /api/candidate': ({ key, value }) => {
    const p = loadProfile(prof());
    need(/^[a-z_]+$/.test(key || ''), 'Bad field');
    setCandidate(p.dir, key, String(value ?? ''));
    log('you', `Updated ${key.replace(/_/g, ' ')} in profile ${p.name}`);
    changed('profile');
  },
  'POST /api/answers/save': ({ phrases, answer, old }) => {
    const p = loadProfile(prof());
    const list = [].concat(phrases || []).map(String).map((s) => s.trim()).filter(Boolean);
    need(list.length && String(answer ?? '').trim(), 'Give a question phrase and an answer');
    if (old?.length) removeAnswer(p, old);
    saveAnswer(p, list, String(answer).trim());
    log('you', `Saved answer for “${list.join(' | ')}”`);
    changed('answers');
  },
  'POST /api/answers/delete': ({ phrases }) => { removeAnswer(loadProfile(prof()), phrases); log('you', `Deleted saved answer “${[].concat(phrases).join(' | ')}”`); changed('answers'); },
  'POST /api/cv/extract': () => runCvExtract(prof()),

  // jobs: one list of posting ids per role. codes / note: why (src/lib/skips.mjs); both may be left out.
  'POST /api/jobs/skip': ({ jobs, codes, note }) => {
    need(Array.isArray(jobs) && jobs.length, 'Pick at least one job');
    const p = prof();
    const pipeline = readTsv('pipeline');
    const byId = new Map(pipeline.map((r) => [r.id, r]));
    const ok = skippable(pipeline, p);
    const roles = jobs.map((ids) => [].concat(ids).map(String).filter((id) => ok.has(id)).map((id) => byId.get(id))).filter((rows) => rows.length);
    need(roles.length, 'Nothing to skip: already skipped, applied or in the queue');
    const reason = cleanReason({ codes, note });
    if (reason) addSkips(p, roles, reason);
    pipelineSet(roles.flat().map((r) => r.id), 'skipped');
    log('you', `Skipped ${roles.length} job${roles.length === 1 ? '' : 's'} (${roles.slice(0, 5).map((rows) => rows[0].company).join(', ')}${roles.length > 5 ? '…' : ''})${reason ? `: ${reasonText(reason)}` : ''}`);
    changed('jobs');
    return { skipped: roles.length };
  },
  'POST /api/jobs/unskip': ({ ids }) => { const p = prof(); const back = new Set(ids.map(String)); removeSkips(p, readTsv('pipeline').filter((r) => back.has(r.id)).map((r) => r.url)); const n = pipelineSet(ids, 'new'); log('you', `Restored ${n} skipped job${n === 1 ? '' : 's'}`); changed('jobs'); },
  // Applied outside the dashboard: straight to Applications, out of the lists and the queue. Nothing is sent.
  // A grouped role comes as { id, ids: [every country's posting] }: one application that names all the countries.
  'POST /api/jobs/applied': ({ jobs }) => {
    need(jobs?.length, 'Pick at least one job');
    const p = prof();
    const pipeline = readTsv('pipeline');
    const byId = new Map(pipeline.map((r) => [r.id, r]));
    for (const j of jobs) need(byId.has(String(j.id)), `No job #${j.id}`);
    const roles = roleIndex(pipeline);
    const done = new Set(jobs.map((j) => roles.get(String(j.id))));
    runner.dropJobs(pipeline.filter((r) => done.has(roles.get(r.id))).map((r) => r.id), p);
    const sent = new Set(readTsv('applications').filter((a) => (a.profile || '') === p && SENT_STATES.has(a.status)).map((a) => a.url));
    const names = [];
    for (const { id, ids } of jobs) {
      const job = byId.get(String(id));
      if (sent.has(job.url)) continue; // already applied, or further on (Interview...): leave its status alone
      const places = ids?.length > 1 ? allPlaces(ids.map((x) => byId.get(String(x))).filter(Boolean)) : [];
      const app = trackFromPipeline(job.id, 'Applied', places.length > 1 ? 'marked Applied by you; which location not recorded' : 'marked Applied by you', p);
      if (places.length > 1) {
        const apps = readTsv('applications');
        apps.find((a) => a.id === String(app.id)).location = places.join(' · ');
        writeTsv('applications', apps);
      }
      names.push(job.company);
    }
    if (names.length) log('you', `Marked ${names.length} job${names.length === 1 ? '' : 's'} as Applied (${names.join(', ')})`);
    changed('jobs');
    return { applied: names.length };
  },
  'POST /api/jobs/note': ({ id, text }) => { setNote(String(id), String(text || '').trim()); changed('jobs'); },

  'POST /api/queue/add': ({ ids, confirm }) => { need(ids?.length, 'Pick at least one job'); const n = runner.addJobs(ids, prof(), !!confirm); changed('queue'); return { added: n }; },
  'POST /api/queue/confirm': ({ qids }) => { runner.confirm(qids || []); changed('queue'); },
  'POST /api/queue/pause': ({ paused }) => { runner.pause(paused); },
  'POST /api/queue/clear': () => { runner.clearFinished(); },
  'POST /api/queue/action': async ({ qid, action, answers }) => {
    switch (action) {
      case 'answer': await runner.answer(qid, answers || []); break;
      case 'continue': await runner.resume(qid); break;
      case 'went-through': runner.wentThrough(qid); break;
      case 'review-ok': await runner.reviewOk(qid); break;
      case 'skip': runner.skip(qid); break;
      case 'retry': runner.retry(qid); break;
      case 'remove': runner.remove(qid); break;
      case 'show': await runner.showWindow(qid); break;
      default: throw new Error(`Unknown action ${action}`);
    }
    changed('queue');
  },
  'POST /api/window/show': async () => { await runner.showWindow(); },
  'POST /api/window/close': async () => { await runner.closeWindow(); changed('queue'); },

  'POST /api/apps/status': ({ id, status, note }) => {
    const apps = readTsv('applications');
    const a = apps.find((x) => x.id === String(id));
    need(a, `No application #${id}`);
    const from = a.status;
    a.status = normalizeState(status);
    a.updated = today();
    if (note) a.notes = [a.notes, `${today()}: ${note}`].filter(Boolean).join(' | ');
    writeTsv('applications', apps);
    log('you', `${a.company} → ${a.status}${from !== a.status ? ` (was ${from})` : ''}`);
    changed('apps');
  },
  'POST /api/apps/update': ({ id, next, next_date, notes: n, status }) => {
    const apps = readTsv('applications');
    const a = apps.find((x) => x.id === String(id));
    need(a, `No application #${id}`);
    if (status && status !== a.status) { log('you', `${a.company} → ${normalizeState(status)} (was ${a.status})`); a.status = normalizeState(status); }
    if (next != null) a.next = next;
    if (next_date != null) a.next_date = next_date;
    if (n != null) a.notes = n;
    a.updated = today();
    writeTsv('applications', apps);
    changed('apps');
  },
  'POST /api/apps/add': ({ company, role, url, status, location, salary, note }) => {
    need(company && role, 'Company and role are required');
    const p = prof();
    const apps = readTsv('applications');
    need(!url || !apps.some((a) => a.url === url && (a.profile || '') === p), 'That URL is already tracked');
    apps.push({ id: nextId(apps), date: today(), company, role, status: normalizeState(status || 'Applied'), location: location || '', salary: salary || '', url: url || '', notes: note || '', updated: today(), profile: p });
    writeTsv('applications', apps);
    log('you', `Added ${company} · ${role} to applications`);
    changed('apps');
  },

  // Hard filters switched on or off from the Jobs page; the page reloads its lists with them ("Refresh list").
  'POST /api/filters/hard': ({ off }) => {
    const out = saveFiltersOff([].concat(off || []).map(String));
    const all = hardFiltersFor(settings().profile);
    const names = (keys) => keys.map((k) => all.find((f) => f.key === k)?.label || k).join(', ');
    log('you', out.length ? `Hard filters switched off: ${names(out)}` : 'All hard filters on');
    changed('filters');
    return { off: out };
  },
  'POST /api/search': (cfg) => { const out = saveSearchConfig(cfg); log('you', 'Saved scan filters (search.yml)'); changed('search'); return out; },

  // "Apply soft filtering": fit-score the jobs the panel shows (ids from the page) that have no score yet.
  'POST /api/score/run': ({ region, ids }) => scorer.start({ profile: prof(), region: region === 'world' ? 'world' : 'india', ids: [].concat(ids || []).map(String) }),
  'POST /api/score/stop': () => { scorer.stop(); },

  'POST /api/scan/run': (o) => { runScan(o, () => { jobsStale++; }); },
  'POST /api/scan/stop': () => { stopScan(); },
  'POST /api/sources/toggle': ({ id, on }) => { toggleSource(id, on); log('you', `${on ? 'Turned on' : 'Turned off'} source ${id.replace('board:', '')}`); changed('sources'); },
  'POST /api/companies/add': (c) => { addCompany(c); log('you', `Added ${c.name} to companies.yml`); changed('sources'); },
};

let cvRun = null;
function runCvExtract(name) {
  need(!cvRun, 'CV extraction is already running');
  cvRun = spawn(process.execPath, [path.join(ROOT, 'src/cv-extract.mjs'), '--profile', name], { cwd: ROOT });
  let out = '';
  cvRun.stdout.on('data', (d) => (out += d));
  cvRun.stderr.on('data', (d) => (out += d));
  return new Promise((resolve) => cvRun.on('close', (code) => {
    cvRun = null;
    log('system', code === 0 ? `Extracted CV text for ${name}` : `CV extraction failed for ${name}`);
    changed('profile');
    resolve({ code, output: out.slice(-4000) });
  }));
}

// ---------- http ----------
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body ?? { ok: true })); };

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  useProfile(settings().profile); // every request works on the selected person's settings and data
  // Only this page may call the API: refuse cross-site requests (another site in your browser).
  const origin = req.headers.origin;
  if (req.method !== 'GET' && origin && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return json(res, 403, { error: 'cross-origin request refused' });

  if (url.pathname === '/api/events') return subscribe(res);
  if (url.pathname === '/api/file') {
    const f = path.resolve(DATA, url.searchParams.get('p') || '');
    if (!f.startsWith(F.shots + path.sep) || !fs.existsSync(f)) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    return fs.createReadStream(f).pipe(res);
  }
  if (url.pathname === '/api/resume' && req.method === 'POST') {
    try {
      const p = loadProfile(prof());
      const name = path.basename(String(req.headers['x-filename'] || 'resume.pdf'));
      need(/\.pdf$/i.test(name), 'Upload a PDF');
      const buf = await readBody(req, 15e6);
      need(buf.slice(0, 4).toString() === '%PDF', 'That file is not a PDF');
      const target = p.resume || path.join(p.dir, 'resume.pdf');
      fs.writeFileSync(target, buf);
      if (!p.data.candidate?.resume_path) setCandidate(p.dir, 'resume_path', path.basename(target));
      log('you', `Replaced résumé for ${p.name} (${name})`);
      const r = await runCvExtract(p.name);
      return json(res, 200, r);
    } catch (e) { return json(res, 400, { error: e.message }); }
  }
  const route = ROUTES[`${req.method} ${url.pathname}`];
  if (route) {
    try {
      const body = req.method === 'POST' ? JSON.parse((await readBody(req)).toString() || '{}') : Object.fromEntries(url.searchParams);
      return json(res, 200, (await route(body)) ?? { ok: true });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }
  if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'no such endpoint' });

  const file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return json(res, 404, { error: 'not found' });
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => handle(req, res).catch((e) => json(res, 500, { error: e.message })))
  .listen(PORT, '127.0.0.1', () => console.log(`Dashboard on http://localhost:${PORT}`));
useProfile(settings().profile);
runner.start();

// applications.tsv also changes outside the dashboard (`npm run tracker`, the apply skill): refresh the page.
let watchT = null;
try {
  fs.mkdirSync(DATA, { recursive: true });
  fs.watch(DATA, { recursive: true }, (ev, name) => {
    if (!String(name || '').endsWith('applications.tsv')) return;
    clearTimeout(watchT);
    watchT = setTimeout(() => changed('apps'), 300);
  });
} catch (e) { console.error(`Not watching data/ for changes: ${e.message}`); }
