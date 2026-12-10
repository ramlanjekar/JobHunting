// Search settings, split in two:
//   profiles/<name>/search/*.yml  what ONE person searches for (they edit these; onboarding fills them in)
//     search.yml     title keywords, location, salary floor, max age   (the scan rules)
//     companies.yml  company job boards (ATS) to read
//     job-sites.yml  Job Sites keyword searches (Indeed, Naukri, LinkedIn; powered by JobSpy)
//     boards.yml     Internshala keywords, Wellfound roles, Hacker News on/off
//     lists.yml      the dashboard's Basic / Advanced list rules
//   config/*.yml                  shared technical settings nobody needs to touch
//     scan-settings.yml  pacing, retries, parallel requests, page limits, currency rates
//     job-sites.yml      Job Sites defaults per site (result counts, timeouts...)
// A file missing from a profile falls back to profiles/example/search/.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadYaml } from './store.mjs';

export const SEARCH_FILES = ['search.yml', 'companies.yml', 'job-sites.yml', 'boards.yml', 'lists.yml'];

/** Path of one of a person's search files, relative to the project (for editing in place). */
export const searchRel = (profile, file) => path.join('profiles', profile, 'search', file);

/** The parsed search file of a person, or the example's when they have none. */
export function profileSearch(profile, file) {
  for (const rel of [profile && searchRel(profile, file), searchRel('example', file)].filter(Boolean)) {
    if (fs.existsSync(path.join(ROOT, rel))) return loadYaml(rel) || {};
  }
  return {};
}

/** config/scan-settings.yml, with safe defaults. */
export function scanSettings() {
  const s = loadYaml('config/scan-settings.yml', { optional: true }) || {};
  return {
    http: { retries: 2, gap_ms: 250, timeout_ms: 20000, ...(s.http || {}) },
    ats: { concurrency: 6, ...(s.ats || {}) },
    boards: s.boards || {},
    fx_to_inr: s.fx_to_inr || { USD: 88, EUR: 100, GBP: 117, INR: 1 },
  };
}

/** The scan rules for a person: their search.yml + the shared currency rates and parallel requests. */
export function searchConfig(profile) {
  const p = profileSearch(profile, 'search.yml');
  const s = scanSettings();
  return { ...p, salary: { ...(p.salary || {}), fx_to_inr: s.fx_to_inr }, concurrency: s.ats.concurrency };
}

export const companiesFor = (profile) => profileSearch(profile, 'companies.yml').companies || [];

/** Job Sites: the shared technical config/job-sites.yml + the person's enabled flag, sites and searches. */
export function jobSitesConfig(profile) {
  const shared = loadYaml('config/job-sites.yml', { optional: true }) || {};
  const p = profileSearch(profile, 'job-sites.yml');
  return {
    ...shared,
    enabled: p.enabled ?? shared.enabled ?? false,
    defaults: { ...(shared.defaults || {}), ...(p.sites ? { sites: p.sites } : {}) },
    searches: p.searches || [],
  };
}

/** Boards: the person's boards.yml, each board merged over its shared limits (max pages, page delay). */
export function boardsConfig(profile) {
  const p = profileSearch(profile, 'boards.yml');
  const limits = scanSettings().boards;
  return Object.fromEntries(Object.entries(p).map(([b, c]) => [b, { ...(limits[b] || {}), ...(c || {}) }]));
}
