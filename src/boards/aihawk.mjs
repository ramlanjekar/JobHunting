// AIHawk jobs dataset (Hugging Face feder-cr/jobs): ~150k new jobs a day merged from public job
// datasets and company career sites, as parquet files of 50k rows, newest first.
//   https://huggingface.co/datasets/feder-cr/jobs
//
// What a scan does:
//  1. Read the manifest; download only the files whose newest job is inside the window
//     (14 days ~ 42 files, 1.3 GB; 6 at a time). Each is cut down at once by scripts/aihawk_fetch.py
//     to the jobs in India or remote abroad (not US-only), and the download is deleted. The cut-down
//     files are kept per dataset build in data/aihawk/<build>/, so a second scan on the same build
//     downloads nothing.
//  2. Keep the jobs that pass the person's scan rules (title, location) - before any web request.
//  3. Look up each one's real posting date on the employer's own site (src/lib/realdate.mjs).
//     AIHawk's own date is the day it first saw the job for most sources, so it is not used.
//     No real date, or a real date older than max_age_days: the job is left out.
//  4. Add the description from the dataset.
//
// Config (profiles/<name>/search/boards.yml):
//   aihawk:
//     enabled: true
//     max_age_days: 14          # real posting date at most this old
// Limits (config/scan-settings.yml boards.aihawk): date_check_seconds, per_host, max_per_host, workers.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { ROOT, DATA } from '../lib/store.mjs';
import { UA } from '../lib/http.mjs';
import { realDates } from '../lib/realdate.mjs';
import { pythonFor } from '../providers/job-sites.mjs';

const MANIFEST = 'https://huggingface.co/datasets/feder-cr/jobs/resolve/main/library/manifest.json';
const SCRIPT = path.join(ROOT, 'scripts', 'aihawk_fetch.py');
const DIR = path.join(DATA, 'aihawk');

function py(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonFor(), ['-I', SCRIPT, ...args], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let err = '';
    child.stdout.on('data', (b) => out.push(b));
    child.stderr.on('data', (b) => (err += b));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out).toString('utf8')) : reject(new Error(`aihawk_fetch.py ${args[0]}: ${err.trim().split('\n').at(-1)}`)),
    );
    child.stdin.end(input || '');
  });
}

const lines = (s) => s.split('\n').filter(Boolean).map((l) => JSON.parse(l));

async function download(url, file) {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${url}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(file));
}

/** Files of the manifest that hold jobs posted since `since` (Date). */
export function chunksSince(manifest, since) {
  return (manifest.chunks || []).filter(
    (c) => !c.titles_only && /^jobs_/.test(c.name) && c.newest && Date.parse(`${c.newest}Z`) >= since.getTime(),
  );
}

/** Make sure the cut-down files for the window exist; returns their folder. */
async function sync(days, tick, parallel = 6) {
  const t0 = Date.now();
  const r = await fetch(MANIFEST, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`manifest HTTP ${r.status}`);
  const m = await r.json();
  tick('request', Date.now() - t0);
  const since = new Date(Date.now() - days * 864e5);
  const dir = path.join(DIR, m.build);
  fs.mkdirSync(dir, { recursive: true });
  // Older builds are superseded (every build re-cuts all files): free the disk.
  for (const d of fs.readdirSync(DIR)) if (d !== m.build) fs.rmSync(path.join(DIR, d), { recursive: true, force: true });
  // The cut-down files remember the window they were cut with: a shorter window reuses them,
  // a longer one cuts every file again.
  const want = since.toISOString().slice(0, 19);
  const marker = path.join(dir, '.since');
  const had = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : null;
  if (had && had > want) for (const f of fs.readdirSync(dir)) if (f.startsWith('slim_')) fs.rmSync(path.join(dir, f));
  const cut = had && had <= want ? had : want;
  fs.writeFileSync(marker, cut);
  // Several files at a time (each ~25 MB from Hugging Face's CDN, then a few seconds of duckdb).
  const todo = chunksSince(m, since).filter((c) => !fs.existsSync(path.join(dir, `slim_${c.name}`)));
  const one = async (c) => {
    const slim = path.join(dir, `slim_${c.name}`);
    const raw = path.join(dir, `raw_${c.name}`);
    const t = Date.now();
    await download(`${m.base_url}/${c.name}`, raw);
    await py(['slim', raw, `${slim}.part`, cut]);
    fs.renameSync(`${slim}.part`, slim); // a stopped scan never leaves a half-written file behind
    fs.rmSync(raw, { force: true });
    tick('file', Date.now() - t);
  };
  await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, async () => {
    while (todo.length) await one(todo.shift());
  }));
  return dir;
}

/**
 * Jobs with a confirmed posting date inside the window.
 * ctx.keep(job) -> boolean: the scan's title/location rules, applied before any date lookup.
 */
export async function fetchJobs(cfg = {}, tick = () => {}, ctx = {}) {
  const days = Number(cfg.max_age_days || 14);
  const dir = await sync(days, tick, Number(cfg.parallel_downloads || 6));
  const rows = lines(await py(['rows', dir]));
  const cands = rows
    .map((r) => ({
      company: r.company || '',
      title: r.title || '',
      url: r.url,
      location: r.location || '',
      workplace: r.abroad ? 'remote' : '', // abroad rows were kept only because they are remote
      salary: null,
      postedAt: null,
      source: 'aihawk',
    }))
    .filter((j) => j.title && (!ctx.keep || ctx.keep(j)));
  const t = Date.now();
  const { dates, stats } = await realDates(
    cands.map((j) => j.url),
    { seconds: cfg.date_check_seconds ?? 600, perHost: cfg.per_host ?? 2, maxPerHost: cfg.max_per_host ?? 8, workers: cfg.workers ?? 48 },
  );
  tick('date check', Date.now() - t);
  const cutoff = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const jobs = cands.filter((j) => {
    const d = dates.get(j.url)?.date;
    if (!d || d < cutoff) return false;
    j.postedAt = d;
    return true;
  });
  const desc = new Map(lines(await py(['describe', dir], jobs.map((j) => j.url).join('\n'))).map((x) => [x.url, x.description]));
  for (const j of jobs) j.description = desc.get(j.url) || '';
  ctx.report?.(
    `aihawk: ${rows.length} rows in window, ${cands.length} pass title/location, ${stats.checked} looked up ` +
      `(${stats.cached} cached, ${stats.skipped} Workday skipped), ${dates.size} dated, ${jobs.length} posted in the last ${days} days` +
      `${stats.timedOut ? ' (date check hit its time limit)' : ''}` +
      `${Object.keys(stats.blockedHosts).length ? `; blocked: ${Object.entries(stats.blockedHosts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([h, n]) => `${h} ${n}`).join(', ')}` : ''}`,
  );
  return jobs;
}
