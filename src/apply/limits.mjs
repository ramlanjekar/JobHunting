// Daily limit on applications, per person, over all platforms (config/apply.yml, default 20), plus an
// optional limit per platform. Every press of a send control is written to data/sent.jsonl, whatever the
// page said after it, and that file is what is counted: a send that may have gone through counts.
// The day is the computer's local day.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, loadYaml } from '../lib/store.mjs';

const FILE = () => path.join(DATA, 'sent.jsonl');

export function localDay(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function config() {
  const c = loadYaml('config/apply.yml', { optional: true }) || {};
  return { daily_limit: Number(c.daily_limit ?? 20), platforms: c.platforms || {} };
}

export function readSent() {
  if (!fs.existsSync(FILE())) return [];
  return fs.readFileSync(FILE(), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

/** Write one sent application. Same profile + URL on the same day is written once. */
export function recordSent({ profile, platform = '', company = '', role = '', url = '', via = '', status = '' }) {
  const day = localDay();
  if (url && readSent().some((e) => e.day === day && e.profile === profile && e.url === url)) return null;
  const e = { t: new Date().toISOString(), day, profile, platform, company, role, url, via, status };
  fs.mkdirSync(DATA, { recursive: true });
  fs.appendFileSync(FILE(), JSON.stringify(e) + '\n');
  return e;
}

/** Today's count for a profile, overall and for one platform, with the limits. */
export function quota(profile, platform = '') {
  const c = config();
  const day = localDay();
  const mine = readSent().filter((e) => e.day === day && e.profile === profile);
  const pLimit = platform && c.platforms[platform]?.daily_limit != null ? Number(c.platforms[platform].daily_limit) : null;
  const pUsed = platform ? mine.filter((e) => e.platform === platform).length : 0;
  return {
    day, used: mine.length, limit: c.daily_limit, left: Math.max(0, c.daily_limit - mine.length),
    platform, platformUsed: pUsed, platformLimit: pLimit, platformLeft: pLimit == null ? null : Math.max(0, pLimit - pUsed),
    byPlatform: mine.reduce((m, e) => ({ ...m, [e.platform || '?']: (m[e.platform || '?'] || 0) + 1 }), {}),
  };
}

/** Throws (code LIMIT) when no application may be sent today for this profile (and platform). */
export function assertQuota(profile, platform = '') {
  const q = quota(profile, platform);
  let msg = '';
  if (q.left <= 0) msg = `Daily limit reached: ${q.used} of ${q.limit} applications sent today (${q.day}) for ${profile}. Nothing more is sent until tomorrow; change daily_limit in config/apply.yml to raise it.`;
  else if (q.platformLeft === 0) msg = `Daily limit for ${platform} reached: ${q.platformUsed} of ${q.platformLimit} today. Other platforms may still be used.`;
  if (msg) throw Object.assign(new Error(msg), { code: 'LIMIT' });
  return q;
}

export const describeQuota = (q) => `today ${q.day}: ${q.used}/${q.limit} sent, ${q.left} left` +
  (q.platform && q.platformLimit != null ? ` | ${q.platform}: ${q.platformUsed}/${q.platformLimit}` : '') +
  (Object.keys(q.byPlatform).length ? ` | ${Object.entries(q.byPlatform).map(([k, v]) => `${k} ${v}`).join(', ')}` : '');
