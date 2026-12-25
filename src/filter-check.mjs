#!/usr/bin/env node
// A person's own hard filters (profiles/<name>/filters/, see src/lib/custom-filters.mjs).
//   npm run filter -- list --profile <name>                      every filter this person has, and its state
//   npm run filter -- check <key> --profile <name> [--show N]    its test postings, then every saved posting: what it would drop
// `check` changes nothing. It ends with exit code 1 when the filter is not safe to use yet.
import fs from 'node:fs';
import path from 'node:path';
import { readTsv, useProfile } from './lib/store.mjs';
import { personOf, resolveProfileName } from './lib/profile.mjs';
import { profileSearch } from './lib/settings.mjs';
import { JD_DIR, readJd } from './lib/jd.mjs';
import { checkFilter, filtersDir, readFilter, listCustom } from './lib/custom-filters.mjs';
import { HARD_KEYS, active, buildHardFilter, customFilters, detectLang, filtersOff, hardFiltersFor } from './lib/hardfilters.mjs';

const args = process.argv.slice(2);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
const fail = (msg) => { console.error(msg); process.exit(1); };
const wanted = opt('--profile');
let profile;
try { profile = wanted === 'example' ? 'example' : resolveProfileName(wanted); } catch (e) { fail(e.message); }
const [cmd, key] = args;

if (cmd === 'list') {
  const custom = listCustom(profile, HARD_KEYS);
  const off = filtersOff(profileSearch(profile, 'search.yml'), custom.map((c) => c.key));
  for (const f of hardFiltersFor(profile)) console.log(`${off.includes(f.key) ? 'off' : 'on '}  ${f.key.padEnd(20)} ${f.label}: ${f.hint}`);
  for (const c of custom) {
    if (c.error) console.log(`BROKEN, not used  ${c.key}: ${c.error}`);
    else if (c.filter.reviewed !== true) console.log(`not reviewed yet, not used  ${c.key}: ${c.filter.label}`);
  }
  process.exit(0);
}
if (cmd !== 'check' || !key || key.startsWith('--')) fail('Use: npm run filter -- list | check <key>  --profile <name>');

const file = path.join(filtersDir(profile), `${key}.cjs`);
if (!fs.existsSync(file)) fail(`No filter ${path.relative(process.cwd(), file)}`);
const f = readFilter(file, HARD_KEYS);
if (f.error) fail(`${key}: ${f.error}`);
let cases = null;
try { cases = JSON.parse(fs.readFileSync(file.replace(/\.cjs$/, '.cases.json'), 'utf8')); } catch (e) { fail(`${key}.cases.json: ${e.message}`); }

// Real postings: this person's saved jobs, then every other saved description (text only, shared by all profiles).
useProfile(profile);
const person = personOf(profile);
const rows = profile === 'example' ? [] : readTsv('pipeline');
const seen = new Set(rows.map((r) => r.url));
const asJob = (row, text) => ({ text, title: row.title || '', company: row.company || '', location: row.location || '', workplace: row.workplace || '', region: row.region || 'world', lang: detectLang(text), lpa: Number(row.lpa) > 0 ? Number(row.lpa) : null, posted: row.posted || '', url: row.url, mine: row });
const jobs = rows.map((r) => asJob(r, readJd(r.url)?.text || ''));
for (const n of fs.existsSync(JD_DIR) ? fs.readdirSync(JD_DIR) : []) {
  let d; try { d = JSON.parse(fs.readFileSync(path.join(JD_DIR, n), 'utf8')); } catch { continue; }
  if (d.text && !seen.has(d.url)) jobs.push({ ...asJob({ url: d.url }, d.text), mine: null });
}

const r = checkFilter(f.filter, cases, jobs, person);
console.log(`${key}: ${r.keep} keep cases, ${r.drop} drop cases, ${r.real} saved postings (${rows.length} of ${profile}).`);
// The drops that matter most: jobs now on the person's list, which this filter alone would take away.
const search = profileSearch(profile, 'search.yml');
const others = customFilters(profile).filter((c) => c.key !== key);
const hard = buildHardFilter(search, { person, custom: others });
const off = filtersOff(search, others.map((c) => c.key));
const listed = r.dropped.filter((d) => d.job.mine && !active(hard(d.job.mine), off).length);
const rest = r.dropped.filter((d) => !listed.includes(d));
const show = Number(opt('--show') || 40);
const print = (list) => { for (const d of list.slice(0, show)) console.log(`  - ${[d.job.title, d.job.company].filter(Boolean).join(' | ') || d.job.url}\n      ${d.why}: "${d.evidence.slice(0, 300)}"`); if (list.length > show) console.log(`  ... ${list.length - show} more (--show ${list.length})`); };
console.log(`\nWould leave ${profile}'s list: ${listed.length}. Read every one: each must be a job they can't or won't take.`);
print(listed);
console.log(`\nOther postings it drops: ${rest.length}`);
print(rest);
if (r.problems.length) {
  console.log(`\nNOT SAFE YET, ${r.problems.length} problem(s):`);
  for (const p of r.problems.slice(0, 60)) console.log(`  x ${p}`);
  process.exit(1);
}
console.log(`\nAll cases pass.${f.filter.reviewed === true ? '' : ' Not used until its second review sets reviewed: true.'}`);
