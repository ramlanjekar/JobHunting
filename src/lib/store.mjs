// Plain TSV storage under data/ (git-ignored). Readable in any spreadsheet app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DATA = path.join(ROOT, 'data');

export const FILES = {
  pipeline: path.join(DATA, 'pipeline.tsv'),
  runs: path.join(DATA, 'scan-runs.tsv'),
  applications: path.join(DATA, 'applications.tsv'),
};

export const COLUMNS = {
  pipeline: ['id', 'found', 'company', 'title', 'location', 'workplace', 'lpa', 'salary', 'posted', 'url', 'source', 'status'],
  runs: ['time', 'companies', 'errors', 'found', 'matched', 'new', 'dropped'],
  applications: ['id', 'date', 'company', 'role', 'status', 'location', 'salary', 'url', 'notes', 'updated'],
};

const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();

export function readTsv(name) {
  const file = FILES[name];
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const head = lines.shift()?.split('\t') || COLUMNS[name];
  return lines.map((l) => {
    const cells = l.split('\t');
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
  });
}

export function writeTsv(name, rows) {
  fs.mkdirSync(DATA, { recursive: true });
  const cols = COLUMNS[name];
  const body = rows.map((r) => cols.map((c) => clean(r[c])).join('\t'));
  const tmp = `${FILES[name]}.tmp`;
  fs.writeFileSync(tmp, [cols.join('\t'), ...body].join('\n') + '\n');
  fs.renameSync(tmp, FILES[name]);
}

export function appendTsv(name, rows) {
  if (!rows.length) return;
  fs.mkdirSync(DATA, { recursive: true });
  const cols = COLUMNS[name];
  if (!fs.existsSync(FILES[name])) fs.writeFileSync(FILES[name], cols.join('\t') + '\n');
  fs.appendFileSync(FILES[name], rows.map((r) => cols.map((c) => clean(r[c])).join('\t')).join('\n') + '\n');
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
