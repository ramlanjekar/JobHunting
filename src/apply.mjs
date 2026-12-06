#!/usr/bin/env node
// Apply assistant: opens the application form in a fresh, visible Chromium window, fills the
// standard fields (name, email, phone, links, location, resume upload) from config/profile.yml,
// and then hands the window to you. It NEVER clicks Submit. You review, answer the custom
// questions, submit yourself, close the window, and it records the outcome in the tracker.
//
//   npm run apply -- <pipeline-id>
//   npm run apply -- https://jobs.ashbyhq.com/acme/1234
//   npm run apply -- <id> --check     # headless dry run: report what would be filled, then exit
//
// Uses a throwaway browser profile: no saved logins, no cookies, nothing from your own browser.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { readTsv, writeTsv, loadYaml, ROOT, nextId, today } from './lib/store.mjs';
import { trackFromPipeline } from './tracker.mjs';

const arg = process.argv[2];
const CHECK = process.argv.includes('--check');
if (!arg) {
  console.error('Usage: npm run apply -- <pipeline-id | url>');
  process.exit(1);
}

const profile = loadYaml('config/profile.yml');
const c = profile.candidate || {};
const pipeline = readTsv('pipeline');
const job = /^\d+$/.test(arg) ? pipeline.find((r) => r.id === arg) : pipeline.find((r) => r.url === arg);
const url = job?.url || arg;
if (!/^https:\/\//.test(url)) {
  console.error(`Not a pipeline id or https URL: ${arg}`);
  process.exit(1);
}

// Blocklist: companies you never want to apply to.
const blocked = (profile.blocklist || []).map((s) => s.toLowerCase());
if (job && blocked.some((b) => job.company.toLowerCase().includes(b))) {
  console.error(`${job.company} is on your blocklist in config/profile.yml. Remove it there to continue.`);
  process.exit(1);
}

// Go straight to the form page where the ATS has a predictable one.
function formUrl(u) {
  const x = new URL(u);
  if (x.hostname === 'jobs.ashbyhq.com' && !x.pathname.endsWith('/application')) x.pathname += '/application';
  else if (/jobs(\.eu)?\.lever\.co$/.test(x.hostname) && !x.pathname.endsWith('/apply')) x.pathname += '/apply';
  return x.href;
}

const [first, ...restName] = String(c.full_name || '').split(' ');
const VALUES = [
  [/first.?name|given.?name|forename/i, c.first_name || first],
  [/last.?name|surname|family.?name/i, c.last_name || restName.join(' ')],
  [/^(full.?)?name$|full.?name|your name|legal name/i, c.full_name],
  [/e-?mail/i, c.email],
  [/phone|mobile|contact number/i, c.phone],
  [/linkedin/i, c.linkedin],
  [/github/i, c.github],
  [/website|portfolio|personal (site|url)/i, c.portfolio],
  [/current (company|employer)|(most )?recent employer|^company$|organi[sz]ation/i, c.current_company],
  [/current (title|role)|job title/i, c.current_title],
  [/location|city|where are you based|current address/i, c.location],
  [/notice period/i, c.notice_period],
  [/years of experience|experience \(years\)|total experience/i, c.years_experience],
];

const resume = c.resume_path ? path.resolve(ROOT, c.resume_path) : null;

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('Playwright is not installed. Run: npm install && npx playwright install chromium');
  process.exit(1);
}

const browser = await chromium.launch({ headless: CHECK });
const page = await (await browser.newContext()).newPage();
console.log(`Opening ${formUrl(url)}`);
await page.goto(formUrl(url), { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(2500);

// Describe every visible text field with the best label we can find.
const fields = await page.evaluate(() => {
  const out = [];
  const els = document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]), textarea');
  els.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    if (el.type !== 'file' && (r.width === 0 || r.height === 0)) return;
    el.setAttribute('data-jh-idx', String(i));
    const lab =
      (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText) ||
      el.closest('label')?.innerText ||
      el.getAttribute('aria-label') ||
      el.closest('[class*=field], [class*=question], fieldset, li, div')?.querySelector('label, legend')?.innerText ||
      '';
    const role = el.getAttribute('role') || '';
    if (role === 'combobox' || el.getAttribute('aria-autocomplete') || el.closest('[class*=select__]')) return; // dropdowns: leave to the user
    out.push({
      idx: i,
      type: el.type,
      labelText: lab.replace(/\s+/g, ' ').replace(/[*✱]/g, '').trim(),
      label: [lab, el.name, el.placeholder, el.id].filter(Boolean).join(' | ').slice(0, 200),
      required: el.required || el.getAttribute('aria-required') === 'true' || /\*/.test(lab),
      empty: !el.value,
    });
  });
  return out;
});

const filled = [];
const leftover = [];
for (const f of fields) {
  const loc = page.locator(`[data-jh-idx="${f.idx}"]`);
  if (f.type === 'file') {
    if (resume && fs.existsSync(resume) && /resume|cv/i.test(f.label)) {
      await loc.setInputFiles(resume).then(() => filled.push(`resume <- ${path.basename(resume)}`)).catch(() => {});
    } else leftover.push(f);
    continue;
  }
  if (!f.empty) continue;
  // Match on the visible label; fall back to name/placeholder/id only when there is no label.
  const labelHead = f.labelText || f.label;
  const hit = VALUES.find(([re, v]) => v && re.test(labelHead));
  if (hit) {
    await loc.fill(String(hit[1])).then(() => filled.push(`${labelHead.slice(0, 40)} <- ${hit[1]}`)).catch(() => leftover.push(f));
  } else if (f.required) leftover.push(f);
}

console.log(`\nFilled ${filled.length} field(s):`);
filled.forEach((x) => console.log(`  ✓ ${x}`));
if (leftover.length) {
  console.log('\nStill for you (custom or required questions):');
  leftover.forEach((f) => console.log(`  • ${f.labelText || f.label || `(unlabelled ${f.type} field)`}${f.required ? ' (required)' : ''}`));
console.log('  • plus any dropdowns / yes-no questions on the page');
}
if (CHECK) {
  console.log('\n--check: nothing submitted, nothing recorded.');
  await browser.close();
  process.exit(0);
}
console.log('\nReview everything in the browser window. Nothing has been submitted.');
console.log('Submit it yourself if you want to apply, then close the browser window.\n');

await new Promise((resolve) => browser.on('disconnected', resolve));

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ans = (await rl.question('Did you submit the application? [y/N] ')).trim().toLowerCase();
if (ans === 'y' || ans === 'yes') {
  if (job) {
    const app = trackFromPipeline(job.id, 'Applied');
    console.log(`Tracked #${app.id}: ${app.company} | ${app.role} -> Applied`);
  } else {
    const company = (await rl.question('Company: ')).trim();
    const role = (await rl.question('Role: ')).trim();
    const apps = readTsv('applications');
    const app = { id: nextId(apps), date: today(), company, role, status: 'Applied', url, updated: today() };
    apps.push(app);
    writeTsv('applications', apps);
    console.log(`Tracked #${app.id}: ${company} | ${role} -> Applied`);
  }
  rl.close();
} else {
  rl.close();
  console.log('Not recorded. Run `npm run tracker -- track <id>` later if you want to keep it.');
}
