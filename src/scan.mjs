#!/usr/bin/env node
// Job discovery: pull every tracked company's public ATS board, keep the jobs that
// pass your title / location / salary / age filters, and add new ones to data/pipeline.tsv.
// Zero LLM tokens, zero logins.
//
//   npm run scan                      # scan all enabled companies
//   npm run scan -- --dry-run         # show matches, write nothing
//   npm run scan -- --company sarvam  # only companies whose name contains "sarvam"
//   npm run scan -- --why             # also list a sample of dropped jobs with the reason

import { PROVIDERS, detectProvider } from './providers/index.mjs';
import { mapLimit } from './lib/http.mjs';
import { buildTitleFilter, buildLocationFilter, buildSalaryFilter, buildAgeFilter } from './lib/filters.mjs';
import { readTsv, appendTsv, loadYaml, nextId, today, fmtSalary } from './lib/store.mjs';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : null);

const search = loadYaml('config/search.yml');
const { companies = [] } = loadYaml('config/companies.yml');

const only = opt('--company')?.toLowerCase();
const targets = companies.filter((c) => c.enabled !== false && (!only || c.name.toLowerCase().includes(only)));
if (!targets.length) {
  console.error('No enabled companies match. Check config/companies.yml.');
  process.exit(1);
}

const titleOk = buildTitleFilter(search.title);
const locationOk = buildLocationFilter(search.location);
const salaryOk = buildSalaryFilter(search.salary);
const ageOk = buildAgeFilter(search.max_posting_age_days);

const errors = [];
const results = await mapLimit(targets, search.concurrency || 6, async (entry) => {
  const p = detectProvider(entry);
  if (!p) {
    errors.push(`${entry.name}: no provider for ${entry.careers_url}`);
    return [];
  }
  try {
    return await PROVIDERS[p].fetchJobs(entry);
  } catch (e) {
    errors.push(`${entry.name}: ${e.message}`);
    return [];
  }
});

const all = results.flat().filter((j) => j.title && j.url);
const dropped = {};
const droppedSamples = [];
const matched = [];
for (const job of all) {
  let verdict = { ok: true };
  for (const check of [(j) => titleOk(j.title), locationOk, salaryOk, ageOk]) {
    verdict = check(job);
    if (!verdict.ok) break;
  }
  if (verdict.ok) matched.push(job);
  else {
    dropped[verdict.reason] = (dropped[verdict.reason] || 0) + 1;
    if (verdict.reason !== 'title' && droppedSamples.length < 40) droppedSamples.push([verdict.reason, job]);
  }
}

// Dedup against what is already in the pipeline or the application tracker.
const pipeline = readTsv('pipeline');
const known = new Set([...pipeline.map((r) => r.url), ...readTsv('applications').map((r) => r.url)]);
const seenNow = new Set();
const fresh = matched.filter((j) => !known.has(j.url) && !seenNow.has(j.url) && seenNow.add(j.url));

let id = nextId(pipeline);
const rows = fresh.map((j) => ({
  id: id++,
  found: today(),
  company: j.company,
  title: j.title,
  location: j.location,
  workplace: j.workplace || '',
  lpa: j.lpa ?? '',
  salary: fmtSalary(j.salary),
  posted: (j.postedAt || '').slice(0, 10),
  url: j.url,
  source: j.source,
  status: 'new',
}));

if (!flag('--dry-run')) {
  appendTsv('pipeline', rows);
  appendTsv('runs', [
    {
      time: new Date().toISOString(),
      companies: targets.length,
      errors: errors.length,
      found: all.length,
      matched: matched.length,
      new: rows.length,
      dropped: Object.entries(dropped).map(([k, v]) => `${k}=${v}`).join(' '),
    },
  ]);
}

// ---------- report ----------
console.log(`\nScanned ${targets.length} companies, ${all.length} jobs.`);
console.log(`Matched ${matched.length}, new ${rows.length}${flag('--dry-run') ? ' (dry run, nothing written)' : ''}.`);
console.log(`Dropped: ${Object.entries(dropped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
if (errors.length) {
  console.log(`\n${errors.length} board(s) failed:`);
  for (const e of errors) console.log(`  - ${e}`);
}
const show = flag('--dry-run') ? matched.map((j) => ({ ...j, salary: fmtSalary(j.salary) })) : rows;
if (show.length) {
  console.log('\nNew matches:');
  for (const r of show) {
    const pay = r.lpa ? ` | ~${r.lpa} LPA` : '';
    console.log(`  ${r.id ? `#${r.id} ` : ''}${r.company} | ${r.title} | ${r.location}${pay}\n      ${r.url}`);
  }
}
if (flag('--why') && droppedSamples.length) {
  console.log('\nSample of dropped (non-title) jobs:');
  for (const [reason, j] of droppedSamples) console.log(`  [${reason}] ${j.company} | ${j.title} | ${j.location}`);
}
console.log('\nNext: `npm run tracker -- pipeline` to review, `npm run apply -- <id>` to open one.');
