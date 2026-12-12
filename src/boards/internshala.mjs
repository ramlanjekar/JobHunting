// Internshala jobs board (India). Public JSON endpoint, no login.
// Adapted from career-ops providers/internshala.mjs (MIT, see NOTICE.md).
//
//   GET https://internshala.com/jobs_ajax/<keyword>-jobs-in-<city>/page-N/
//   -> { internship_list_html: "<server-rendered job cards>" }
//
// Config (profiles/<name>/search/boards.yml):
//   internshala:
//     searches: [{ keyword: ai, location: pune }, { keyword: generative ai }]
//     max_pages: 3          # ~40 jobs per page; the walk also stops at the first empty page
import { fetchJson, sleep } from '../lib/http.mjs';
import { decodeEntities } from '../lib/html.mjs';

const ORIGIN = 'https://internshala.com';
const DEFAULT_PAGE_DELAY_MS = 1000; // robots.txt Crawl-delay is 1s (config/scan-settings.yml boards.internshala.page_delay_ms)

const slug = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, '-');

/** /jobs_ajax path for a keyword and/or city, as the site's own search builds it. */
export function listingUrl({ keyword, location } = {}, page = 1) {
  const kw = slug(keyword);
  const loc = slug(location);
  const base = kw ? `${encodeURIComponent(kw)}-jobs` : 'jobs';
  const path = loc ? `${base}-in-${encodeURIComponent(loc)}` : kw ? base : '';
  if (!path) return `${ORIGIN}/jobs_ajax/page-${page}`;
  return page <= 1 ? `${ORIGIN}/jobs_ajax/${path}/` : `${ORIGIN}/jobs_ajax/${path}/page-${page}/`;
}

/** "₹ 4,00,000 - 6,00,000 /year" -> annual INR range. Anything else -> null. */
export function parseSalaryText(text) {
  const raw = String(text ?? '').replace(/[₹₹]/g, '').trim();
  const m = raw.match(/^(\d[\d,]*)\s*(?:-\s*(\d[\d,]*))?\s*(?:\/\s*(year|month|hour))?$/i);
  if (!m) return null;
  const mult = { year: 1, month: 12, hour: 2080 }[(m[3] || 'year').toLowerCase()];
  const a = Number(m[1].replace(/,/g, '')) * mult;
  const b = Number((m[2] || m[1]).replace(/,/g, '')) * mult;
  return { min: Math.min(a, b), max: Math.max(a, b), currency: 'INR', period: 'year' };
}

/** "Just now", "Today", "3 days ago", "1 week ago", "2 months ago" -> ISO date. */
export function parseRelativeDate(text, now = Date.now()) {
  const t = String(text ?? '').toLowerCase();
  if (/just now|today|hour|minute/.test(t)) return new Date(now).toISOString();
  const m = t.match(/(\d+)\+?\s*(day|week|month)/);
  if (!m) return null;
  const days = Number(m[1]) * { day: 1, week: 7, month: 30 }[m[2]];
  return new Date(now - days * 86400000).toISOString();
}

const text = (html) => decodeEntities(String(html ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** One job card -> normalized job, or null. */
export function parseCard(card) {
  const href = card.match(/href="(\/job\/detail\/[^"]+)"/)?.[1];
  const title = text(card.match(/class="job-internship-name">\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1]);
  const company = text(card.match(/class="company-name">([\s\S]*?)<\/p>/)?.[1]);
  if (!href || !title || !company) return null;
  const locBlock = card.match(/class="row-1-item\s+locations">([\s\S]*?)<\/p>/)?.[1] ?? '';
  const locations = [...locBlock.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)].map((m) => text(m[1])).filter(Boolean);
  const remote = locations.some((l) => /work from home|remote/i.test(l));
  const salaryText = card.match(/ic-16-money[\s\S]*?<span class="desktop">([\s\S]*?)<\/span>/)?.[1];
  const posted = card.match(/ic-16-reschedule"><\/i>\s*<span>([\s\S]*?)<\/span>/)?.[1];
  const loc = locations.map((l) => (/work from home/i.test(l) ? 'Remote' : l));
  return {
    company,
    title,
    url: `${ORIGIN}${href}`,
    location: [...loc, ...(remote ? ['India'] : [])].join(' · '),
    workplace: remote ? 'remote' : null,
    salary: parseSalaryText(text(salaryText)),
    postedAt: parseRelativeDate(text(posted)),
    source: 'internshala',
  };
}

export function parsePayload(json) {
  const html = json?.internship_list_html;
  if (typeof html !== 'string') throw new Error('internshala: unexpected response (no internship_list_html)');
  const cards = html.split(/<div class="container-fluid individual_internship/).slice(1);
  if (!cards.length && /href="\/job\/detail\//.test(html)) throw new Error('internshala: page layout changed');
  return { jobs: cards.map(parseCard).filter(Boolean), rawCount: cards.length };
}

/** track(unit, ms, jobs): called once per page read, for the scan's time-per-source report. */
export async function fetchJobs(cfg = {}, track = () => {}) {
  const maxPages = Math.min(Number(cfg.max_pages) || 3, 50);
  const PAGE_DELAY_MS = Number(cfg.page_delay_ms) || DEFAULT_PAGE_DELAY_MS;
  const searches = cfg.searches?.length ? cfg.searches : [{}];
  const jobs = [];
  for (const s of searches) {
    for (let page = 1; page <= maxPages; page++) {
      const t0 = Date.now();
      const { jobs: rows } = parsePayload(await fetchJson(listingUrl(s, page), { gapMs: PAGE_DELAY_MS }));
      track('page', Date.now() - t0, rows.length);
      // Past the last job, Internshala pads the page with "similar internships" (not jobs): stop there.
      if (!rows.length) break;
      jobs.push(...rows);
      if (page < maxPages) await sleep(PAGE_DELAY_MS);
    }
  }
  return jobs;
}
