// Closed postings, proven. A job hidden by mistake is a job never seen, so a dead link alone is never enough:
//   Greenhouse, Lever, Ashby   the company's live board, which this scan just read, has jobs on it but not this one,
//                              AND the page to apply on answers 404 (a job off the board whose form still opens is open)
//   Wellfound                  the page answers 410 AND says the listing was taken down
// Anything else (a company whose board the scan doesn't read, another site, an error, a timeout, an empty board) stays
// "unknown", and an unknown job is kept. No board is read for this alone (2026-12-21): a closed job that slips through
// is caught when it is applied to (src/apply/liveness.mjs).
//
// Proof is kept in data/closed.json by posting URL, checked again after a week, and dropped when the board lists the job
// once more. The "Closed posting" hard filter reads it.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './store.mjs';
import { fetchText, mapLimit, pace, BROWSER_UA } from './http.mjs';
import { detectProvider, slugOf } from '../providers/index.mjs';

export const CLOSED_FILE = path.join(DATA, 'closed.json');
const RECHECK_DAYS = 7;

let memo = { at: -1, map: {} };
/** { url: { at, proof } } of every posting proven closed. */
export function closedMap() {
  let at = 0;
  try { at = fs.statSync(CLOSED_FILE).mtimeMs; } catch { return {}; }
  if (at !== memo.at) {
    try { memo = { at, map: JSON.parse(fs.readFileSync(CLOSED_FILE, 'utf8')) }; } catch { return {}; } // unreadable: nothing is closed
  }
  return memo.map;
}
function save(map) {
  fs.mkdirSync(path.dirname(CLOSED_FILE), { recursive: true });
  fs.writeFileSync(`${CLOSED_FILE}.tmp`, JSON.stringify(map, null, 1));
  fs.renameSync(`${CLOSED_FILE}.tmp`, CLOSED_FILE);
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/**
 * Which board a posting is on: { ats, slug, id, eu } or null. A posting on the company's own site (stripe.com?gh_jid=1)
 * has only the id; its board comes from the person's companies.yml entry.
 */
export function boardOf(url, entry = null) {
  try { return findBoard(new URL(url), entry); } catch { return null; } // a malformed link or company entry: not judged
}
function findBoard(u, entry) {
  const parts = u.pathname.split('/').filter(Boolean);
  if (/(^|\.)greenhouse\.io$/i.test(u.hostname)) {
    const id = u.pathname.match(/\/jobs\/(\d+)/)?.[1];
    return id && parts[0] !== 'embed' ? { ats: 'greenhouse', slug: parts[0].toLowerCase(), id } : null;
  }
  if (/^jobs\.(eu\.)?lever\.co$/i.test(u.hostname)) {
    const id = parts[1]?.match(UUID)?.[0];
    return id ? { ats: 'lever', slug: parts[0], id, eu: /\.eu\./i.test(u.hostname) } : null;
  }
  if (/^jobs\.ashbyhq\.com$/i.test(u.hostname)) {
    const id = parts[1]?.match(UUID)?.[0];
    return id ? { ats: 'ashby', slug: decodeURIComponent(parts[0]), id } : null;
  }
  const id = u.searchParams.get('gh_jid');
  if (/^\d+$/.test(id || '') && entry && detectProvider(entry) === 'greenhouse') return { ats: 'greenhouse', slug: slugOf(entry), id };
  return null;
}

const keyOf = (b) => `${b.ats}${b.eu ? '-eu' : ''}/${b.slug.toLowerCase()}`;
/** Remember what a company's board listed just now: live is a Map(board -> Set of job ids) for checkClosed. */
export function noteBoard(live, jobs, entry) {
  for (const j of jobs) {
    const b = boardOf(j.url, entry);
    if (!b) continue;
    if (!live.has(keyOf(b))) live.set(keyOf(b), new Set());
    live.get(keyOf(b)).add(b.id);
  }
}

const enc = encodeURIComponent;
/**
 * The page a person applies on. Never the API: a company can take a job off its board and API and still take
 * applications by link (Lever, 2026-12-21: 10 of 43 jobs the API called "not found" still had a working form).
 */
const applyPage = (b, url) => (b.ats === 'greenhouse' ? `https://boards.greenhouse.io/embed/job_app?for=${enc(b.slug)}&token=${b.id}`
  : b.ats === 'lever' ? `https://jobs.${b.eu ? 'eu.' : ''}lever.co/${enc(b.slug)}/${b.id}`
    : url);
/** What that page says: 'closed' (404), 'open', or null when it could not be read. */
async function formState(b, url, text) {
  try { await text(applyPage(b, url)); return 'open'; } catch (e) { return e.status === 404 ? 'closed' : null; }
}

const TAKEN_DOWN = /job listing was (recently )?taken down|no longer available for applications/i;
/** Wellfound: 410 and its own "taken down" notice. */
async function wellfoundClosed(url, page) {
  const { status, text } = await page(url);
  return status === 410 && TAKEN_DOWN.test(text.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '));
}
async function readPage(url) {
  await pace(url, 500);
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': BROWSER_UA } });
  return { status: res.status, text: await res.text() };
}

/**
 * Check pipeline rows and update data/closed.json. companies: the person's companies.yml entries.
 * live: the boards the scan read (noteBoard). suspects(row): true when the row's page answered 410 (only those
 * Wellfound pages are opened). deps (tests): { text(url), page(url), map, file: false }.
 * Returns { closed, newly, reopened }.
 */
export async function checkClosed(rows, { companies = [], live = new Map(), suspects = () => false, now = Date.now(), deps = {} } = {}) {
  const text = deps.text || ((u) => fetchText(u, { headers: { 'user-agent': BROWSER_UA } }));
  const map = { ...(deps.map || closedMap()) };
  const before = new Set(Object.keys(map));
  const at = new Date(now).toISOString();
  const byName = new Map(companies.map((c) => [c.name, c]));
  await mapLimit(rows, 12, async (r) => {
    const known = map[r.url];
    // The company's entry counts only for jobs read from that entry's own board: another source may mean another board.
    const b = boardOf(r.url, r.source === 'greenhouse' ? byName.get(r.company) : null);
    const listed = b && live.get(keyOf(b));
    if (listed?.has(b.id)) { delete map[r.url]; return; }
    if (known && now - Date.parse(known.at) < RECHECK_DAYS * 86400000) return;
    if (b && (known || listed)) {
      const form = await formState(b, r.url, text);
      if (form === 'open') delete map[r.url];
      else if (form === 'closed') map[r.url] = { at, proof: listed ? `not among the ${listed.size} jobs on the company's live ${b.ats[0].toUpperCase()}${b.ats.slice(1)} board, and its application page answers 404` : known.proof };
    } else if (/^https:\/\/(www\.)?wellfound\.com\/jobs\//i.test(r.url) && (known || suspects(r))) {
      try {
        if (await wellfoundClosed(r.url, deps.page || readPage)) map[r.url] = { at, proof: 'Wellfound says the listing was taken down' };
        else delete map[r.url];
      } catch { /* unreadable: leave it as it was */ }
    }
  });
  // A posting still on the lists is checked every week, so an old entry belongs to one that is long gone.
  for (const u of Object.keys(map)) if (now - Date.parse(map[u].at) > 60 * 86400000) delete map[u];
  if (deps.file !== false) save(map);
  const urls = rows.map((r) => r.url);
  return {
    closed: urls.filter((u) => map[u]).length,
    newly: urls.filter((u) => map[u] && !before.has(u)).length,
    reopened: urls.filter((u) => !map[u] && before.has(u)).length,
    map,
  };
}
