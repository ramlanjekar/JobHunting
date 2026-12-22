// Why the person skipped jobs: data/profiles/<name>/skip-reasons.json, one entry per skipped role, written by the
// dashboard's Skip dialog. Only stored for now (user's decision 2026-12-21): no filter and no scoring reads them.
import fs from 'node:fs';
import path from 'node:path';
import { profileDataDir } from './store.mjs';

export const SKIP_REASONS = [
  { code: 'pay', label: 'Pay too low' },
  { code: 'stack', label: 'Wrong tech stack' },
  { code: 'role', label: 'Not my kind of role' },
  { code: 'level', label: 'Wrong level' },
  { code: 'location', label: 'Location or time zone' },
  { code: 'company', label: 'Not this company' },
  { code: 'closed', label: 'Posting is closed' },
  { code: 'fake', label: 'Looks fake or spam' },
  { code: 'duplicate', label: 'Duplicate or already applied' },
];
const BY_CODE = new Map(SKIP_REASONS.map((r) => [r.code, r]));
const MAX_NOTE = 300;

const file = (profile) => path.join(profileDataDir(profile), 'skip-reasons.json');
const oneLine = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function readSkips(profile) {
  const f = file(profile);
  if (!fs.existsSync(f)) return [];
  const list = JSON.parse(fs.readFileSync(f, 'utf8')); // a damaged file fails here instead of being overwritten
  if (!Array.isArray(list)) throw new Error(`${f} is not a list`);
  return list;
}
function write(profile, list) {
  const f = file(profile);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(list, null, 1));
  fs.renameSync(`${f}.tmp`, f);
}

/** The reasons as given by the page: known codes once each, and a short one-line note. null when there is neither. */
export function cleanReason({ codes, note } = {}) {
  const c = [...new Set([].concat(codes || []).map(String))].filter((x) => BY_CODE.has(x));
  const n = oneLine(note, MAX_NOTE);
  return c.length || n ? { codes: c, note: n } : null;
}

/** roles: one list of pipeline rows per skipped role (every posting of it). A role skipped again gets the new reason. */
export function addSkips(profile, roles, reason, at = new Date().toISOString()) {
  const r = cleanReason(reason);
  if (!r || !roles.length) return 0;
  const gone = new Set(roles.flat().map((j) => j.url));
  const entries = roles.map((rows) => ({ at, ...r, company: rows[0].company, title: rows[0].title, location: rows[0].location, salary: rows[0].salary || '', urls: rows.map((j) => j.url) }));
  write(profile, [...readSkips(profile).filter((e) => !e.urls?.some((u) => gone.has(u))), ...entries]);
  return entries.length;
}

/** Restored: the person changed their mind, so the reason goes. */
export function removeSkips(profile, urls) {
  const back = new Set(urls);
  const list = readSkips(profile);
  const left = list.filter((e) => !e.urls?.some((u) => back.has(u)));
  if (left.length !== list.length) write(profile, left);
}

export const reasonText = (e) => [...(e.codes || []).map((c) => BY_CODE.get(c)?.label).filter(Boolean), e.note].filter(Boolean).join(' · ');
