#!/usr/bin/env node
// One-time migration: split data/pipeline.tsv into data/pipeline-india.tsv and
// data/pipeline-us.tsv (same ids, statuses kept). The old file is kept as pipeline.tsv.bak.
//
//   node scripts/split-pipeline.mjs
import fs from 'node:fs';
import { FILES, PIPELINE_FILES, writeTsv } from '../src/lib/store.mjs';
import { regionOf } from '../src/lib/filters.mjs';

const old = FILES.pipeline;
if (!fs.existsSync(old)) {
  console.log('No data/pipeline.tsv: nothing to migrate.');
  process.exit(0);
}
if (Object.values(PIPELINE_FILES).some((f) => fs.existsSync(f))) {
  console.error('pipeline-india.tsv / pipeline-us.tsv already exist; not overwriting them. Merge by hand.');
  process.exit(1);
}

const lines = fs.readFileSync(old, 'utf8').split('\n').filter(Boolean);
const head = lines.shift().split('\t');
const rows = lines.map((l) => {
  const cells = l.split('\t');
  const r = Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
  return { ...r, region: r.region || regionOf(r) };
});

writeTsv('pipeline', rows);
fs.renameSync(old, `${old}.bak`);
const n = (reg) => rows.filter((r) => r.region === reg).length;
console.log(`Split ${rows.length} jobs: India ${n('india')}, US & other ${n('us')}. Old file kept as data/pipeline.tsv.bak.`);
