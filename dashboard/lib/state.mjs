// Dashboard-only state under data/ (git-ignored): settings (which person is selected) and the apply
// queue are shared; the activity log, notes and last scan are the selected person's (data/profiles/<name>/).
// Also the live event stream the page listens to.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, logActivity, profileDataDir } from '../../src/lib/store.mjs';
import { listProfiles } from '../../src/lib/profile.mjs';

export const F = {
  settings: path.join(DATA, 'dashboard.json'),
  get activity() { return path.join(profileDataDir(), 'activity.jsonl'); },
  get notes() { return path.join(profileDataDir(), 'dashboard-notes.json'); },
  queue: path.join(DATA, 'dashboard-queue.json'),
  get scan() { return path.join(profileDataDir(), 'dashboard-scan.json'); },
  shots: path.join(DATA, 'apply-shots'),
};

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

// ---------- settings ----------
const DEFAULTS = { profile: null, autoScan: { on: false, at: '09:00' }, scoreAfterScan: false };
export function settings() {
  const s = { ...DEFAULTS, ...readJson(F.settings, {}) };
  const all = listProfiles();
  if (!s.profile || !all.includes(s.profile)) s.profile = all[0] || null;
  return s;
}
export function saveSettings(patch) {
  const s = { ...settings(), ...patch };
  writeJson(F.settings, s);
  return s;
}

// ---------- events (Server-Sent Events) ----------
const clients = new Set();
export function subscribe(res) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  res.write('retry: 2000\n\n');
  clients.add(res);
  res.on('close', () => clients.delete(res));
}
export function emit(type, data = {}) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(msg);
}
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25000).unref();

// ---------- activity log ----------
/** who: you | runner | scan | claude | system */
export function log(who, text, extra = {}) {
  const e = logActivity(who, text, extra);
  emit('activity', e);
  return e;
}
export function activity(limit = 300) {
  if (!fs.existsSync(F.activity)) return [];
  const lines = fs.readFileSync(F.activity, 'utf8').trim().split('\n').filter(Boolean);
  return lines.slice(-limit).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
}

// ---------- notes ----------
export const notes = () => readJson(F.notes, {});
export function setNote(id, text) {
  const n = notes();
  if (text) n[id] = text; else delete n[id];
  writeJson(F.notes, n);
}
