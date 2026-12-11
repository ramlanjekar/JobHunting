// Job boards searched by keyword/role rather than one company's ATS.
// Configured per person in profiles/<name>/search/boards.yml (limits in config/scan-settings.yml);
// each board returns normalized jobs:
//   { company, title, url, location, workplace, salary, postedAt, source, description? }
// AIHawk, Instahyre and Landed return only jobs with a confirmed posting date and an apply link.
import * as internshala from './internshala.mjs';
import * as hackernews from './hackernews.mjs';
import * as wellfound from './wellfound.mjs';
import * as aihawk from './aihawk.mjs';
import * as instahyre from './instahyre.mjs';
import * as landed from './landed.mjs';

export const BOARDS = { internshala, hackernews, wellfound, aihawk, instahyre, landed };

/**
 * Run every enabled board (in parallel: each is a different host with its own pacing).
 * Returns { jobs, errors, counts, timing, notes } where timing[board] = { units, unit, ms, wallMs }.
 * ctx.keep(job) -> boolean lets a board apply the person's title/location rules before its expensive
 * steps (AIHawk's date lookups, Landed's page reads); the scan applies them again afterwards anyway.
 */
export async function fetchAll(cfg = {}, only = null, ctx = {}) {
  const notes = [];
  const jobs = [];
  const errors = [];
  const counts = {};
  const timing = {};
  const active = Object.entries(BOARDS).filter(([name]) => {
    const c = cfg[name];
    return c && c.enabled !== false && (!only || only.includes(name));
  });
  await Promise.all(
    active.map(async ([name, board]) => {
      const t = (timing[name] = { unit: 'page', units: 0, ms: 0, wallMs: 0 });
      const t0 = Date.now();
      try {
        const rows = await board.fetchJobs(cfg[name], (unit, ms) => { t.unit = unit; t.units++; t.ms += ms; }, { ...ctx, report: (s) => notes.push(s) });
        jobs.push(...rows);
        counts[name] = rows.length;
      } catch (e) {
        errors.push(`${name}: ${e.message}`);
        counts[name] = 'error';
      }
      t.wallMs = Date.now() - t0;
      if (!t.units) Object.assign(t, { unit: 'request', units: 1, ms: t.wallMs }); // Hacker News: one read
    }),
  );
  return { jobs, errors, counts, timing, notes };
}
