// Per-ATS facts the code needs. Prose notes for Claude live in .claude/skills/apply/sites/*.md.

export const SITES = [
  { name: 'lever', hosts: ['jobs.lever.co', 'jobs.eu.lever.co'], applyPath: '/apply', combos: ['#location-input'] },
  { name: 'ashby', hosts: ['jobs.ashbyhq.com'], applyPath: '/application' },
  { name: 'greenhouse', hosts: ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'job-boards.eu.greenhouse.io', 'boards.eu.greenhouse.io'] },
  { name: 'workable', hosts: ['apply.workable.com'], applyPath: '/apply' },
  { name: 'workday', hosts: ['myworkdayjobs.com', 'myworkdaysite.com'], account: true },
  { name: 'smartrecruiters', hosts: ['jobs.smartrecruiters.com'] },
];

// Job-site listings need the user's own login to apply; we never automate those.
const JOB_SITES = /(^|\.)(linkedin\.com|naukri\.com|indeed\.com|glassdoor\.[a-z.]+|ziprecruiter\.com|internshala\.com|wellfound\.com|instahyre\.com)$/i;

export const isJobSite = (url) => JOB_SITES.test(new URL(url).hostname);

export function siteFor(url) {
  const host = new URL(url).hostname;
  return SITES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) || { name: 'generic', hosts: [] };
}

/** The form's own URL, where the ATS has a predictable one. */
export function formUrl(url) {
  const u = new URL(url);
  const { applyPath } = siteFor(url);
  if (applyPath && !u.pathname.replace(/\/$/, '').endsWith(applyPath)) u.pathname = u.pathname.replace(/\/$/, '') + applyPath;
  return u.href;
}
