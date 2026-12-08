// Plain TSV storage under data/ (git-ignored). Readable in any spreadsheet app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// JH_DATA points the data folder elsewhere (tests use a temp folder).
export const DATA = process.env.JH_DATA ? path.resolve(process.env.JH_DATA) : path.join(ROOT, 'data');

// Found jobs are kept in one file per region; they share one id sequence, and
// readTsv/writeTsv/appendTsv('pipeline') treat them as a single table.
export const PIPELINE_FILES = {
  india: path.join(DATA, 'pipeline-india.tsv'),
  us: path.join(DATA, 'pipeline-us.tsv'),
};
const regionFile = (r) => PIPELINE_FILES[r?.region] || PIPELINE_FILES.india;

export const FILES = {
  pipeline: path.join(DATA, 'pipeline.tsv'), // pre-split file; scripts/split-pipeline.mjs migrates it
  runs: path.join(DATA, 'scan-runs.tsv'),
  applications: path.join(DATA, 'applications.tsv'),
};

export const COLUMNS = {
  pipeline: ['id', 'found', 'region', 'company', 'title', 'location', 'workplace', 'lpa', 'salary', 'posted', 'url', 'source', 'status'],
  runs: ['time', 'companies', 'errors', 'found', 'matched', 'new', 'dropped'],
  applications: ['id', 'date', 'company', 'role', 'status', 'location', 'salary', 'url', 'notes', 'updated', 'profile', 'next', 'next_date', 'soft_check', 'soft_reason'],
};

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();

export function readTsv(name) {
  if (name === 'pipeline') {
    if (fs.existsSync(FILES.pipeline))
      throw new Error('data/pipeline.tsv is from before the India/US split. Run `node scripts/split-pipeline.mjs` once.');
    return Object.values(PIPELINE_FILES)
      .flatMap((f) => readFile(f, name))
      .sort((a, b) => Number(a.id) - Number(b.id));
  }
  return readFile(FILES[name], name);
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
    for (const f of Object.values(PIPELINE_FILES)) writeFile(f, name, rows.filter((r) => regionFile(r) === f));
    return;
  }
  writeFile(FILES[name], name, rows);
}

function writeFile(file, name, rows) {
  fs.mkdirSync(DATA, { recursive: true });
  const cols = COLUMNS[name];
  const body = rows.map((r) => cols.map((c) => clean(r[c])).join('\t'));
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, [cols.join('\t'), ...body].join('\n') + '\n');
  fs.renameSync(tmp, file);
}

export function appendTsv(name, rows) {
  if (name === 'pipeline') {
    for (const f of Object.values(PIPELINE_FILES)) appendFile(f, name, rows.filter((r) => regionFile(r) === f));
    return;
  }
  appendFile(FILES[name], name, rows);
}

function appendFile(file, name, rows) {
  if (!rows.length) return;
  fs.mkdirSync(DATA, { recursive: true });
  const cols = COLUMNS[name];
  if (!fs.existsSync(file)) fs.writeFileSync(file, cols.join('\t') + '\n');
  fs.appendFileSync(file, rows.map((r) => cols.map((c) => clean(r[c])).join('\t')).join('\n') + '\n');
}

/** Append one entry to data/activity.jsonl (the dashboard's Activity log). who: you | runner | scan | claude | system */
export function logActivity(who, text, extra = {}) {
  const e = { t: new Date().toISOString(), who, text, ...extra };
  fs.mkdirSync(DATA, { recursive: true });
  fs.appendFileSync(path.join(DATA, 'activity.jsonl'), JSON.stringify(e) + '\n');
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
  return yaml.load(fs.readFileSync(file, 'utf8')) || {};
}

export const today = () => new Date().toISOString().slice(0, 10);

export function fmtSalary(s) {
  if (!s) return '';
  const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  return s.min === s.max ? `${k(s.min)} ${s.currency}` : `${k(s.min)}-${k(s.max)} ${s.currency}`;
}
