// Run `node src/scan.mjs` from the dashboard, stream its output, keep a summary.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT, activeProfile, useProfile } from '../../src/lib/store.mjs';
import { F, readJson, writeJson, emit, log } from './state.mjs';

let running = null;

export const scanState = () => ({ running: !!running, lines: running?.lines || [], startedAt: running?.startedAt || null, last: readJson(F.scan, null) });

const parseCounts = (line) => Object.fromEntries(
  (line || '').split(', ').map((p) => { const i = p.lastIndexOf(' '); return [p.slice(0, i).trim(), Number(p.slice(i + 1))]; }).filter(([k, v]) => k && !isNaN(v)),
);

export function runScan({ source = 'all', company = '', dryRun = false, why = false } = {}, onDone) {
  if (running) throw new Error('A scan is already running');
  const args = [path.join(ROOT, 'src/scan.mjs')];
  if (activeProfile()) args.push('--profile', activeProfile());
  const scanFile = F.scan; // the person selected when the scan started
  if (company) args.push('--company', company);
  else if (source && source !== 'all') args.push('--source', source);
  if (dryRun) args.push('--dry-run');
  if (why) args.push('--why');
  const child = spawn(process.execPath, args, { cwd: ROOT, env: process.env });
  running = { child, lines: [], startedAt: new Date().toISOString() };
  const desc = [company ? `company “${company}”` : `source ${source}`, dryRun && 'dry run'].filter(Boolean).join(', ');
  log('scan', `Scan started (${desc})`);
  emit('scan', { running: true });
  let buf = '';
  const onData = (d) => {
    buf += d;
    const parts = buf.split('\n');
    buf = parts.pop();
    for (const l of parts) { running.lines.push(l); emit('scanline', { line: l }); }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    if (buf) running.lines.push(buf);
    const out = running.lines;
    const find = (re) => out.find((l) => re.test(l));
    const summary = {
      time: new Date().toISOString(), startedAt: running.startedAt, args: args.slice(1), code, dryRun,
      bySource: parseCounts(find(/^By source: /)?.replace(/^By source: /, '')),
      matchedBy: parseCounts(find(/^Matched by source: /)?.replace(/^Matched by source: /, '')),
      headline: find(/^Matched \d+, new \d+/) || '',
      region: find(/^Region: /) || '',
      timeBySource: find(/^Time by source: /)?.replace(/^Time by source: /, '') || '',
      errors: out.filter((l) => /^\s+- /.test(l)).map((l) => l.trim().slice(2)).slice(0, 50),
      output: out.slice(-400),
    };
    if (!dryRun || !readJson(scanFile, null)) writeJson(scanFile, summary);
    running = null;
    log('scan', code === 0 ? `Scan finished: ${summary.headline || 'done'}` : `Scan failed (exit ${code}): ${out.slice(-3).join(' ')}`);
    emit('scan', { running: false });
    emit('changed', { what: 'scan' });
    onDone?.(summary);
  });
}

export function stopScan() {
  if (!running) return false;
  running.child.kill('SIGTERM');
  return true;
}

// Optional daily scan while the dashboard is running.
export function startAutoScan(getSettings) {
  let lastDay = null;
  setInterval(() => {
    const s = getSettings().autoScan || {};
    if (!s.on || !s.at) return;
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const day = now.toDateString();
    if (hm === s.at && lastDay !== day && !running) {
      lastDay = day;
      try { useProfile(getSettings().profile); runScan({ source: 'all' }); } catch {}
    }
  }, 30000).unref();
}
