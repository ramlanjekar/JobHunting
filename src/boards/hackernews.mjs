// Hacker News "Ask HN: Who is hiring?" (latest monthly thread), via the public Algolia API.
// Adapted from career-ops providers/hackernews.mjs (MIT, see NOTICE.md).
//
// Each top-level comment is one employer; the convention is a first line like
//   "Company | Role(s) | Location | REMOTE | https://..."
// The whole first line becomes the title so the title filter sees every role named in it.
import { fetchJson } from '../lib/http.mjs';
import { htmlToText } from '../lib/html.mjs';

const SEARCH_URL = 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10';
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;
const ATS_RE = /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|myworkdayjobs\.com|smartrecruiters\.com|bamboohr\.com|recruitee\.com|teamtailor\.com|breezy\.hr|jobvite\.com|rippling\.com|wellfound\.com|ycombinator\.com\/companies/i;

const urls = (t) => (t.match(URL_RE) || []).map((u) => u.replace(/[.,;!?)]+$/, ''));
const looksLikeJob = (u) => {
  try {
    const x = new URL(u);
    return ATS_RE.test(x.hostname + x.pathname) || /\/(careers?|jobs)(\/|$)/i.test(x.pathname);
  } catch {
    return false;
  }
};

export function latestThreadId(search) {
  const hit = (search?.hits || []).find((h) => /ask\s+hn[:\s]+who\s+is\s+hiring/i.test(h.title || ''));
  return hit?.objectID || null;
}

/** The page of one job (an ATS posting, /careers/some-role), not a homepage or a careers index. */
const oneJobPage = (u) => { try { const x = new URL(u); return x.hostname !== 'news.ycombinator.com' && x.pathname.split('/').filter(Boolean).length > 1; } catch { return false; } };

/** One top-level comment -> normalized job, or null. */
export function parseComment(html, fallbackUrl, createdAt = null) {
  const lines = htmlToText(html).split('\n').filter(Boolean);
  const first = lines[0];
  if (!first || !first.includes('|')) return null; // not a job post (a question, a reply...)
  const parts = first.split('|').map((p) => p.trim());
  const company = parts[0].replace(URL_RE, '').replace(/\(\s*\)/g, '').trim();
  const title = first.replace(URL_RE, '').replace(/\s{2,}/g, ' ').trim();
  // Part 2 is usually the role, so location is everything after it (minus links).
  const location = parts.slice(parts.length >= 3 ? 2 : 1).filter((p) => !/https?:\/\//.test(p)).join(' · ');
  const all = urls(lines.join('\n'));
  const url = urls(parts.slice(1).join(' '))[0] || all.find(looksLikeJob) || fallbackUrl;
  return {
    company: company || 'HN Who is hiring',
    title,
    url,
    location,
    workplace: /\bremote\b/i.test(first) ? 'remote' : null,
    salary: null,
    postedAt: createdAt,
    source: 'hackernews',
    // Many posts link to the company's homepage, which says nothing about the job: the post itself is the description.
    // A link to the job's own page says more than the post, so that page is read instead (when the job is scored).
    ...(oneJobPage(url) ? {} : { description: lines.join('\n') }),
  };
}

export async function fetchJobs() {
  const id = latestThreadId(await fetchJson(SEARCH_URL));
  if (!id) throw new Error('hackernews: no "Ask HN: Who is hiring?" thread found');
  const item = await fetchJson(`https://hn.algolia.com/api/v1/items/${id}`, { timeoutMs: 60000 });
  return (item.children || [])
    .filter((c) => c && c.text && !c.deleted && !c.dead)
    .map((c) => parseComment(c.text, `https://news.ycombinator.com/item?id=${c.id}`, c.created_at || null))
    .filter(Boolean);
}
