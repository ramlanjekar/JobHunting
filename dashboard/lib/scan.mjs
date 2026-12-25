// Run `node src/scan.mjs` from the dashboard, show its output, keep a summary.
//
// The scan runs detached with its output going to a log file (data/profiles/<name>/scan-live.log), so it
// survives the dashboard closing or restarting. data/scan-live.json says which scan is running; a dashboard
// that starts while that process is still alive picks it up again (tails the log, writes the summary at the end).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { ROOT, DATA, activeProfile, useProfile, profileDataDir } from '../../src/lib/store.mjs';
import { F, readJson, writeJson, emit, log } from './state.mjs';

const LIVE = path.join(DATA, 'scan-live.json');
const MAX_AGE_MS = 12 * 3600 * 1000; // a "running" scan older than this is a reused pid, not ours

let running = null;

export const scanState = () => ({ running: !!running, lines: running?.lines || [], startedAt: running?.startedAt || null, last: readJson(F.scan, null) });

const parseCounts = (line) => Object.fromEntries(
  (line || '').split(', ').map((p) => { const i = p.lastIndexOf(' '); return [p.slice(0, i).trim(), Number(p.slice(i + 1))]; }).filter(([k, v]) => k && !isNaN(v)),
);

const alive = (pid) => {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

// Log the scan's messages in the activity log of the person it was run for.
function logFor(profile, who, text) {
  const cur = activeProfile();
  if (profile === undefined || profile === cur) return log(who, text);
  useProfile(profile);
  try { return log(who, text); } finally { useProfile(cur); }
}

/** Tail the scan's log file: read what was added since last time, emit each full line. */
function makeTail(run) {
  const decoder = new StringDecoder('utf8');
  let offset = 0;
  let buf = '';
  const read = () => {
    let fd;
    try { fd = fs.openSync(run.log, 'r'); } catch { return; }
    try {
      const size = fs.fstatSync(fd).size;
      while (offset < size) {
        const chunk = Buffer.alloc(Math.min(size - offset, 1 << 20));
        const n = fs.readSync(fd, chunk, 0, chunk.length, offset);
        if (n <= 0) break;
        offset += n;
        buf += decoder.write(chunk.subarray(0, n));
      }
    } finally { fs.closeSync(fd); }
    const parts = buf.split('\n');
    buf = parts.pop();
    for (const raw of parts) { const l = raw.replace(/\r$/, ''); run.lines.push(l); emit('scanline', { line: l }); }
  };
  const flush = () => { read(); buf += decoder.end(); if (buf) { run.lines.push(buf.replace(/\r$/, '')); emit('scanline', { line: buf }); buf = ''; } };
  return { read, flush };
}

function finish(run, code) {
  if (run.done) return;
  run.done = true;
  clearInterval(run.tailTimer);
  clearInterval(run.pidTimer);
  run.tail?.flush();
  const out = run.lines;
  const find = (re) => out.find((l) => re.test(l));
  if (code === undefined) code = find(/^Matched \d+, new \d+/) ? 0 : null; // reattached: exit code unknown
  const summary = {
    time: new Date().toISOString(), startedAt: run.startedAt, args: run.args, code, dryRun: run.dryRun,
    bySource: parseCounts(find(/^By source: /)?.replace(/^By source: /, '')),
    matchedBy: parseCounts(find(/^Matched by source: /)?.replace(/^Matched by source: /, '')),
    headline: find(/^Matched \d+, new \d+/) || '',
    region: find(/^Region: /) || '',
    timeBySource: find(/^Time by source: /)?.replace(/^Time by source: /, '') || '',
    errors: out.filter((l) => /^\s+- /.test(l)).map((l) => l.trim().slice(2)).slice(0, 50),
    output: out.slice(-400),
  };
  if (!run.dryRun || !readJson(run.scanFile, null)) writeJson(run.scanFile, summary);
  try { fs.unlinkSync(LIVE); } catch {}
  if (running === run) running = null;
  logFor(run.profile, 'scan', code === 0 ? `Scan finished: ${summary.headline || 'done'}` : `Scan failed (exit ${code}): ${out.slice(-3).join(' ')}`);
  run.onDone?.(summary);
  emit('scan', { running: false });
  emit('changed', { what: 'scan' });
}

function startTail(run) {
  run.tail = makeTail(run);
  run.tail.read();
  run.tailTimer = setInterval(() => run.tail.read(), 500);
}

export function runScan({ source = 'all', region = '', company = '', dryRun = false, why = false } = {}, onDone) {
  if (running) throw new Error('A scan is already running');
  const args = [path.join(ROOT, 'src/scan.mjs')];
  const profile = activeProfile();
  if (profile) args.push('--profile', profile);
  const scanFile = F.scan; // the person selected when the scan started
  if (company) args.push('--company', company);
  else if (source && source !== 'all') args.push('--source', source);
  if (region === 'india' || region === 'world') args.push('--region', region);
  if (dryRun) args.push('--dry-run');
  if (why) args.push('--why');
  const logFile = path.join(profileDataDir(profile), 'scan-live.log');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const fd = fs.openSync(logFile, 'w');
  let child;
  try {
    child = spawn(process.execPath, args, { cwd: ROOT, env: process.env, detached: true, windowsHide: true, stdio: ['ignore', fd, fd] });
  } finally { fs.closeSync(fd); }
  const run = { child, pid: child.pid, lines: [], startedAt: new Date().toISOString(), args: args.slice(1), dryRun, scanFile, log: logFile, profile, onDone };
  running = run;
  if (child.pid) {
    child.unref();
    writeJson(LIVE, { pid: child.pid, startedAt: run.startedAt, args: run.args, log: logFile, scanFile, dryRun, profile });
  }
  const desc = [company ? `company “${company}”` : `source ${source}`, region && (region === 'india' ? 'India only' : 'rest of world only'), dryRun && 'dry run'].filter(Boolean).join(', ');
  log('scan', `Scan started (${desc})`);
  emit('scan', { running: true });
  startTail(run);
  child.on('close', (code) => finish(run, code));
  // Only a process that never started is finished here; any other error is followed by 'close'.
  child.on('error', (e) => {
    if (child.pid !== undefined) return;
    run.tail.read();
    run.lines.push(`Could not start the scan: ${e.message}`);
    finish(run, null);
  });
}

export function stopScan() {
  if (!running) return false;
  const pid = running.pid;
  if (!pid) return false;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  else { try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch {} } }
  return true;
}

// A scan started by an earlier dashboard: pick it up again, or write its summary if it already ended.
function reattach() {
  const live = readJson(LIVE, null);
  if (!live?.pid || !live.log || !live.scanFile) { if (live) try { fs.unlinkSync(LIVE); } catch {} return; }
  const run = { child: null, pid: live.pid, lines: [], startedAt: live.startedAt, args: live.args || [], dryRun: !!live.dryRun, scanFile: live.scanFile, log: live.log, profile: live.profile ?? null };
  const tooOld = Date.now() - Date.parse(live.startedAt || 0) > MAX_AGE_MS;
  if (!alive(live.pid) || tooOld) {
    run.tail = makeTail(run);
    finish(run, undefined);
    return;
  }
  running = run;
  startTail(run);
  run.pidTimer = setInterval(() => { if (!alive(run.pid)) finish(run, undefined); }, 2000);
}
reattach();
