#!/usr/bin/env node
// Application tracker over data/pipeline-{india,us}.tsv (found jobs) and data/applications.tsv (your applications).
//
//   npm run tracker                               # applications + counts by status
//   npm run tracker -- pipeline [--all]           # jobs found by scan (default: status=new)
//   npm run tracker -- skip <pipeline-id...>      # hide jobs you don't want
//   npm run tracker -- track <pipeline-id> [State]  # move a found job into the tracker (default Evaluated)
//   npm run tracker -- add --company X --role Y --url U [--status Applied] [--location L] [--note N]
//   npm run tracker -- status <app-id> <State> [--note "text"]
//   --profile <name> on list / track / add: whose application it is (see profiles/)
//   npm run tracker -- stats

import { readTsv, writeTsv, nextId, today, logActivity, useProfile } from './lib/store.mjs';
import { listProfiles, resolveProfileName } from './lib/profile.mjs';

export const STATES = ['Evaluated', 'Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected', 'Discarded', 'SoftFailed', 'SKIP'];
// SoftFailed: kept for records from the old per-job soft check (removed 2026-12-08); nothing sets it now.

export function normalizeState(s) {
  const hit = STATES.find((x) => x.toLowerCase() === String(s || '').toLowerCase());
  if (!hit) throw new Error(`Unknown status "${s}". Use one of: ${STATES.join(', ')}`);
  return hit;
}

/** Move a pipeline job into applications.tsv (or update its status if already tracked). */
export function trackFromPipeline(pipelineId, state = 'Evaluated', note = '', profile = '') {
  const pipeline = readTsv('pipeline');
  const job = pipeline.find((r) => r.id === String(pipelineId));
  if (!job) throw new Error(`No pipeline job #${pipelineId}`);
  const apps = readTsv('applications');
  let app = apps.find((a) => a.url === job.url && (a.profile || '') === profile);
  if (app) {
    app.status = state;
    app.updated = today();
    if (note) app.notes = [app.notes, note].filter(Boolean).join(' | ');
  } else {
    app = {
      id: nextId(apps),
      date: today(),
      company: job.company,
      role: job.title,
      status: state,
      location: job.location,
      salary: job.salary || (job.lpa ? `${job.lpa} LPA` : ''),
      url: job.url,
      notes: note,
      updated: today(),
      profile,
    };
    apps.push(app);
  }
  job.status = 'tracked';
  writeTsv('applications', apps);
  writeTsv('pipeline', pipeline);
  return app;
}

function table(rows, cols) {
  if (!rows.length) return console.log('  (none)');
  const w = cols.map((c) => Math.min(48, Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length))));
  const line = (r) => cols.map((c, i) => String(r[c] ?? '').slice(0, w[i]).padEnd(w[i])).join('  ');
  console.log(line(Object.fromEntries(cols.map((c) => [c, c.toUpperCase()]))));
  rows.forEach((r) => console.log(line(r)));
}

function opts(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    } else o._.push(argv[i]);
  }
  return o;
}

function stats() {
  const apps = readTsv('applications');
  const counts = Object.fromEntries(STATES.map((s) => [s, 0]));
  apps.forEach((a) => (counts[a.status] = (counts[a.status] || 0) + 1));
  const pending = readTsv('pipeline').filter((r) => r.status === 'new').length;
  console.log(`Applications: ${apps.length}  |  New jobs waiting in pipeline: ${pending}`);
  console.log(Object.entries(counts).filter(([, n]) => n).map(([s, n]) => `${s} ${n}`).join('  ·  ') || 'No applications yet.');
}

function main() {
  const [cmd = 'list', ...rest] = process.argv.slice(2);
  const o = opts(rest);
  // Each person has their own job lists and applications (data/profiles/<name>/).
  o.profile = resolveProfileName(typeof o.profile === 'string' ? o.profile : undefined);
  useProfile(o.profile);

  switch (cmd) {
    case 'list': {
      let apps = readTsv('applications');
      if (o.status) apps = apps.filter((a) => a.status.toLowerCase() === String(o.status).toLowerCase());
      if (o.profile) apps = apps.filter((a) => a.profile === o.profile);
      table(apps, ['id', 'date', 'profile', 'company', 'role', 'status', 'location', 'updated']);
      console.log();
      stats();
      break;
    }
    case 'pipeline': {
      const rows = readTsv('pipeline').filter((r) => o.all || r.status === 'new');
      table(rows, ['id', 'found', 'company', 'title', 'location', 'lpa', 'posted']);
      break;
    }
    case 'skip': {
      const pipeline = readTsv('pipeline');
      for (const id of o._) {
        const r = pipeline.find((x) => x.id === id);
        if (r) r.status = 'skipped';
        else console.error(`No pipeline job #${id}`);
      }
      writeTsv('pipeline', pipeline);
      console.log(`Skipped ${o._.join(', ')}`);
      break;
    }
    case 'track': {
      const app = trackFromPipeline(o._[0], normalizeState(o._[1] || 'Evaluated'), o.note || '', o.profile || '');
      console.log(`Tracked #${app.id}: ${app.company} | ${app.role} -> ${app.status}`);
      break;
    }
    case 'add': {
      if (!o.company || !o.role) throw new Error('add needs --company and --role');
      const apps = readTsv('applications');
      if (o.url && apps.some((a) => a.url === o.url && (a.profile || '') === (o.profile || ''))) throw new Error('That URL is already tracked. Use `status` instead.');
      const app = {
        id: nextId(apps),
        date: today(),
        company: o.company,
        role: o.role,
        status: normalizeState(o.status || 'Applied'),
        location: o.location || '',
        salary: o.salary || '',
        url: o.url || '',
        notes: o.note || '',
        updated: today(),
        profile: o.profile || '',
      };
      apps.push(app);
      writeTsv('applications', apps);
      console.log(`Added #${app.id}: ${app.company} | ${app.role} -> ${app.status}`);
      break;
    }
    case 'status': {
      const [id, state] = o._;
      const apps = readTsv('applications');
      const app = apps.find((a) => a.id === id);
      if (!app) throw new Error(`No application #${id}`);
      app.status = normalizeState(state);
      app.updated = today();
      if (o.note) app.notes = [app.notes, `${today()}: ${o.note}`].filter(Boolean).join(' | ');
      writeTsv('applications', apps);
      console.log(`#${id} ${app.company} -> ${app.status}`);
      break;
    }
    case 'stats':
      stats();
      break;
    default:
      console.log('Commands: list [--status S] | pipeline [--all] | skip <ids> | track <id> [State] | add ... | status <id> <State> [--note] | stats');
  }
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}
