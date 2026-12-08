// Job boards searched by keyword/role rather than one company's ATS.
// Configured in config/boards.yml; each board returns normalized jobs:
//   { company, title, url, location, workplace, salary, postedAt, source }
import * as internshala from './internshala.mjs';
import * as hackernews from './hackernews.mjs';
import * as wellfound from './wellfound.mjs';

export const BOARDS = { internshala, hackernews, wellfound };

/** Run every enabled board (in parallel: each is a different host with its own pacing). Returns { jobs, errors, counts }. */
export async function fetchAll(cfg = {}, only = null) {
  const jobs = [];
  const errors = [];
  const counts = {};
  const active = Object.entries(BOARDS).filter(([name]) => {
    const c = cfg[name];
    return c && c.enabled !== false && (!only || only.includes(name));
  });
  await Promise.all(
    active.map(async ([name, board]) => {
      try {
        const rows = await board.fetchJobs(cfg[name]);
        jobs.push(...rows);
        counts[name] = rows.length;
      } catch (e) {
        errors.push(`${name}: ${e.message}`);
        counts[name] = 'error';
      }
    }),
  );
  return { jobs, errors, counts };
}
