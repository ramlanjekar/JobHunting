// Plain TSV storage under data/ (git-ignored). Readable in any spreadsheet app.
//
// Each person has their own data folder: data/profiles/<name>/ (found jobs, applications, scan runs).
// Scripts call useProfile(name) once at the start; until then (tests) files sit in DATA itself.
// Also per person: the activity log and the dashboard's notes and last scan.
// Shared across people: data/jd-cache/ (job texts), data/fit-scores.json (keyed by profile).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// JH_DATA points the data folder elsewhere (tests use a temp folder).
export const DATA = process.env.JH_DATA ? path.resolve(process.env.JH_DATA) : path.join(ROOT, 'data');

let ACTIVE = null;
/** Make `name` the person whose data readTsv/writeTsv/appendTsv use. */
export function useProfile(name) {
  ACTIVE = name || null;
  return profileDataDir();
}
export const activeProfile = () => ACTIVE;
/** data/profiles/<name>/ for the active person (DATA itself when none is set). */
export const profileDataDir = (name = ACTIVE) => (name ? path.join(DATA, 'profiles', name) : DATA);

// Found jobs are kept in one file per region (india, world); they share one id sequence, and
// readTsv/writeTsv/appendTsv('pipeline') treat them as a single table.
export const REGIONS = ['india', 'world'];
export const pipelineFiles = () => ({
  india: path.join(profileDataDir(), 'pipeline-india.tsv'),
  world: path.join(profileDataDir(), 'pipeline-world.tsv'),
});
const regionFile = (r) => (r?.region === 'india' ? pipelineFiles().india : pipelineFiles().world);

export const files = () => ({
  runs: path.join(profileDataDir(), 'scan-runs.tsv'),
  applications: path.join(profileDataDir(), 'applications.tsv'),
});

export const COLUMNS = {
  pipeline: ['id', 'found', 'region', 'company', 'title', 'location', 'workplace', 'lpa', 'salary', 'posted', 'url', 'source', 'status'],
  runs: ['time', 'companies', 'errors', 'found', 'matched', 'new', 'dropped'],
  applications: ['id', 'date', 'company', 'role', 'status', 'location', 'salary', 'url', 'notes', 'updated', 'profile', 'next', 'next_date', 'soft_check', 'soft_reason'],
};

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();

export function readTsv(name) {
  if (name === 'pipeline') {
    return Object.values(pipelineFiles())
      .flatMap((f) => readFile(f, name))
      .map((r) => (r.region === 'india' ? r : { ...r, region: 'world' })) // older rows said 'us'
      .sort((a, b) => Number(a.id) - Number(b.id));
  }
  return readFile(files()[name], name);
}

function readFile(file, name) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const head = lines.shift()?.split('\t') || COLUMNS[name];
  return lines.map((l) => {
    const cells = l.split('\t');
    // Columns added later (missing from an older file's header) read as ''.
    return { ...Object.fromEntries(COLUMNS[name].map((c) => [c, ''])), ...Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])) };
  });
}

export function writeTsv(name, rows) {
  if (name === 'pipeline') {
    for (const f of Object.values(pipelineFiles())) writeFile(f, name, rows.filter((r) => regionFile(r) === f));
    return;
  }
  writeFile(files()[name], name, rows);
}

function writeFile(file, name, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const cols = COLUMNS[name];
  const body = rows.map((r) => cols.map((c) => clean(r[c])).join('\t'));
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, [cols.join('\t'), ...body].join('\n') + '\n');
  fs.renameSync(tmp, file);
}

export function appendTsv(name, rows) {
  if (name === 'pipeline') {
    for (const f of Object.values(pipelineFiles())) appendFile(f, name, rows.filter((r) => regionFile(r) === f));
    return;
  }
  appendFile(files()[name], name, rows);
}

function appendFile(file, name, rows) {
  if (!rows.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const cols = COLUMNS[name];
  if (!fs.existsSync(file)) fs.writeFileSync(file, cols.join('\t') + '\n');
  fs.appendFileSync(file, rows.map((r) => cols.map((c) => clean(r[c])).join('\t')).join('\n') + '\n');
}

/** Append one entry to the person's activity.jsonl (the dashboard's Activity log). who: you | runner | scan | claude | system */
export function logActivity(who, text, extra = {}) {
  const e = { t: new Date().toISOString(), who, text, ...extra };
  fs.mkdirSync(profileDataDir(), { recursive: true });
  fs.appendFileSync(path.join(profileDataDir(), 'activity.jsonl'), JSON.stringify(e) + '\n');
  return e;
}

export function nextId(rows) {
  return rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
}

export function loadYaml(rel, { optional = false } = {}) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) {
    if (optional) return null;
    throw new Error(`Missing ${rel}. See README.md (Setup).`);
  }
  return YAML.parse(fs.readFileSync(file, 'utf8')) || {};
}

export const today = () => new Date().toISOString().slice(0, 10);

export function fmtSalary(s) {
  if (!s) return '';
  const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  return s.min === s.max ? `${k(s.min)} ${s.currency}` : `${k(s.min)}-${k(s.max)} ${s.currency}`;
}
