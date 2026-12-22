// Title triage: before fit scoring a big list (the Rest of world panel has ~1,700 jobs), Claude reads only the
// DISTINCT job titles with how many jobs carry each (most common first), plus the profile, and picks the titles
// worth a full fit score. Code then keeps the picked titles in Claude's order while their job counts add up to
// at most max_jobs, so the run never grows past it. Only jobs with a picked title go on to scoring.
//
// Settings: config/scoring.yml `title_triage` (model, effort, max_jobs, regions).
// Last result per profile and region: data/profiles/<name>/title-triage-<region>.json (titles, counts, picks).
import fs from 'node:fs';
import path from 'node:path';
import { loadYaml, profileDataDir } from './store.mjs';
import { runClaude } from './claude.mjs';
import { profileBrief } from './fit.mjs';

const DEFAULTS = { model: 'haiku', effort: 'high', max_jobs: 500, regions: ['world'] };

export function triageConfig() {
  const c = { ...DEFAULTS, ...((loadYaml('config/scoring.yml', { optional: true }) || {}).title_triage || {}) };
  c.max_jobs = Math.max(1, Number(c.max_jobs) || DEFAULTS.max_jobs);
  c.regions = Array.isArray(c.regions) ? c.regions.map(String) : DEFAULTS.regions;
  return c;
}

const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Jobs -> distinct titles [{ n, title, count, jobs }], most jobs first (then A-Z). n is 1-based. */
export function titleGroups(jobs) {
  const m = new Map();
  for (const j of jobs) {
    const k = norm(j.title);
    if (!k) continue;
    if (!m.has(k)) m.set(k, { title: String(j.title).replace(/\s+/g, ' ').trim(), count: 0, jobs: [] });
    const g = m.get(k);
    g.count++;
    g.jobs.push(j);
  }
  return [...m.values()]
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
    .map((g, i) => ({ n: i + 1, ...g }));
}

export function buildTriagePrompt(brief, groups, maxJobs) {
  const total = groups.reduce((s, g) => s + g.count, 0);
  const list = groups.map((g) => `${g.n}. [${g.count}] ${g.title}`).join('\n');
  return `You shortlist job TITLES for one candidate. A later step reads each shortlisted job in full and scores it,
so here you only decide which titles are worth that closer look. Answer with JSON only.

## The candidate
${brief.facts}
${brief.prefs ? `\nPreferences:\n${brief.prefs}\n` : ''}
CV:
${brief.cv}

## The titles
${groups.length} distinct titles, ${total} jobs. Each line: number. [how many jobs have this title] title.
Most common titles come first.

${list}

## What to return
- Pick the titles of jobs this candidate could realistically be hired for and would want: their own stack and
  roles first, then close neighbours an employer could hire them for (same kind of work, transferable skills).
- Leave out titles from another field or function (sales, hardware, data science...), another main language or
  platform the candidate lacks, and roles far below or far above their level.
- When a title is generic (for example "Senior Software Engineer"), pick it only if most such jobs could fit.
- The [counts] of the titles you pick must add up to at most ${maxJobs} jobs. Do not fill up to ${maxJobs} for its
  own sake: fewer, better titles are right. If more good titles exist than fit, keep the best ones.
- Order the picks best first.

Return exactly: {"picks": [<title numbers, best first>], "note": "<one sentence on what you kept and left out>"}`;
}

/** The title numbers Claude picked, in its order: valid, 1..max, no repeats. */
export function parseTriage(text, max) {
  const s = String(text ?? '');
  const body = s.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? s;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('no JSON object in the answer');
  const o = JSON.parse(body.slice(a, b + 1));
  if (!Array.isArray(o.picks)) throw new Error('the answer has no "picks" list');
  const seen = new Set();
  const picks = [];
  for (const v of o.picks) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= max && !seen.has(n)) { seen.add(n); picks.push(n); }
  }
  return { picks, note: String(o.note || '').replace(/\s+/g, ' ').trim() };
}

/** Picked groups, in pick order, while their counts add up to at most maxJobs (a title that does not fit is skipped). */
export function capPicks(groups, picks, maxJobs) {
  const byN = new Map(groups.map((g) => [g.n, g]));
  const chosen = [];
  const over = [];
  let total = 0;
  for (const n of picks) {
    const g = byN.get(n);
    if (total + g.count <= maxJobs) { chosen.push(g); total += g.count; } else over.push(g);
  }
  return { chosen, over, total };
}

const fileFor = (region) => path.join(profileDataDir(), `title-triage-${region}.json`);
/**
 * Ask Claude which titles are worth scoring. Returns { jobs (those with a chosen title), chosen, groups, total,
 * note, over }. deps (tests): { run(prompt, opts) -> text, config }. Saves the result for this profile and region.
 */
export async function triageTitles(profile, jobs, { region = 'world', signal, deps = {} } = {}) {
  const cfg = { ...triageConfig(), ...(deps.config || {}) };
  const groups = titleGroups(jobs);
  const all = groups.reduce((s, g) => s + g.count, 0);
  if (all <= cfg.max_jobs) {
    return { jobs, chosen: groups, groups, total: all, over: [], note: `all ${all} jobs fit under ${cfg.max_jobs}: no triage needed`, skipped: true };
  }
  const run = deps.run || runClaude;
  const prompt = buildTriagePrompt(profileBrief(profile), groups, cfg.max_jobs);
  let parsed;
  let lastErr;
  for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
    try { parsed = parseTriage(await run(prompt, { model: cfg.model, effort: cfg.effort, ...(signal ? { signal } : {}) }), groups.length); } catch (e) { lastErr = e; if (e.message === 'stopped') throw e; }
  }
  if (!parsed) throw new Error(`Title triage failed: ${lastErr?.message || 'no answer'}`);
  const { chosen, over, total } = capPicks(groups, parsed.picks, cfg.max_jobs);
  const keep = new Set(chosen.flatMap((g) => g.jobs));
  const out = { jobs: jobs.filter((j) => keep.has(j)), chosen, groups, total, over, note: parsed.note };
  if (!deps.noSave) {
    fs.mkdirSync(path.dirname(fileFor(region)), { recursive: true });
    fs.writeFileSync(fileFor(region), JSON.stringify({
      at: new Date().toISOString(), region, model: cfg.model, effort: cfg.effort, max_jobs: cfg.max_jobs,
      titles: groups.length, jobs: all, picked_jobs: total, note: parsed.note,
      chosen: chosen.map((g) => ({ title: g.title, count: g.count })),
      over_limit: over.map((g) => ({ title: g.title, count: g.count })),
      left_out: groups.filter((g) => !chosen.includes(g) && !over.includes(g)).map((g) => ({ title: g.title, count: g.count })),
    }, null, 1));
  }
  return out;
}
