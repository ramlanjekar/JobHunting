// Public, no-auth ATS job-board APIs: Greenhouse, Lever, Ashby, Workable.
// Each returns a company's whole board in one request, normalized to
//   { company, title, url, location, workplace, salary, postedAt, source, description }
// The description comes in the same answer; the scan saves it for the jobs it keeps (data/jd-cache), so fit scoring
// has it even after the posting closes.
// Adapted from the zero-auth ATS providers in career-ops (MIT, see NOTICE.md).
//
// Workday (paged, firewalled) and JobSpy (keyword search) keep their own files.
import { fetchJson } from '../lib/http.mjs';
import { greenhouseText, leverText, ashbyText } from '../lib/ats-text.mjs';
import { slugOf, annualize, normWorkplace } from './index.mjs';

// ---------- Greenhouse ----------
// GET https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true
export const greenhouse = {
  async fetchJobs(entry) {
    const slug = slugOf(entry);
    const json = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`);
    return (json.jobs || []).map((j) => {
      const location = j.location?.name || '';
      return {
        company: entry.name,
        title: (j.title || '').trim(),
        url: j.absolute_url || '',
        location,
        workplace: normWorkplace(/remote/i.test(location) ? 'remote' : /hybrid/i.test(location) ? 'hybrid' : ''),
        salary: null, // not in the list endpoint
        postedAt: j.first_published || j.updated_at || null,
        source: 'greenhouse',
        description: greenhouseText(j),
      };
    });
  },
};

// ---------- Lever ----------
// GET https://api.lever.co/v0/postings/{slug}?mode=json   (EU: api.eu.lever.co)
export const lever = {
  async fetchJobs(entry) {
    const slug = slugOf(entry);
    const host = /jobs\.eu\.lever\.co/.test(entry.careers_url || '') ? 'api.eu.lever.co' : 'api.lever.co';
    const json = await fetchJson(`https://${host}/v0/postings/${encodeURIComponent(slug)}?mode=json`);
    return (Array.isArray(json) ? json : []).map((j) => {
      const cats = j.categories || {};
      const locs = [...new Set([...(cats.allLocations || []), cats.location].filter(Boolean))];
      const workplace = normWorkplace(j.workplaceType);
      const location = locs.join('; ') + (workplace === 'remote' && !/remote/i.test(locs.join(' ')) ? '; Remote' : '');
      const r = j.salaryRange;
      return {
        company: entry.name,
        title: (j.text || '').trim(),
        url: j.hostedUrl || '',
        location,
        workplace,
        salary: r ? annualize(r.min, r.max, r.currency, r.interval) : null,
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
        source: 'lever',
        description: leverText(j),
      };
    });
  },
};

// ---------- Ashby ----------
// GET https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true
function ashbySalary(job) {
  const c = job.compensation;
  if (!c) return null;
  const comps = [
    ...(c.summaryComponents || []),
    ...(c.compensationTiers || []).flatMap((t) => t.components || []),
  ].filter((x) => String(x?.compensationType || '').toLowerCase() === 'salary');
  for (const x of comps) {
    const s = annualize(x.minValue, x.maxValue, x.currencyCode, x.interval);
    if (s) return s;
  }
  return null;
}

export const ashby = {
  async fetchJobs(entry) {
    const slug = slugOf(entry);
    const json = await fetchJson(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
    );
    return (json.jobs || [])
      .filter((j) => j.isListed !== false)
      .map((j) => {
        const locs = [j.location, ...(j.secondaryLocations || []).map((s) => s.location)].filter(Boolean);
        const country = j.address?.postalAddress?.addressCountry;
        if (country && !locs.includes(country)) locs.push(country);
        const workplace = normWorkplace(j.workplaceType) || (j.isRemote ? 'remote' : null);
        if (workplace === 'remote' && !locs.some((l) => /remote/i.test(l))) locs.push('Remote');
        return {
          company: entry.name,
          title: (j.title || '').trim(),
          url: j.jobUrl || '',
          location: locs.join(' · '),
          workplace,
          salary: ashbySalary(j),
          postedAt: j.publishedAt || null,
          source: 'ashby',
          description: ashbyText(j),
        };
      });
  },
};

// ---------- Workable ----------
// GET https://apply.workable.com/api/v1/widget/accounts/{slug}
export const workable = {
  async fetchJobs(entry) {
    const slug = slugOf(entry);
    const json = await fetchJson(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}`, {
      headers: { referer: `https://apply.workable.com/${slug}/` },
    });
    return (json.jobs || []).map((j) => {
      const place = [j.city || j.state, j.country].filter(Boolean).join(', ');
      const workplace = j.telecommuting ? 'remote' : normWorkplace(j.workplace);
      return {
        company: entry.name,
        title: (j.title || '').trim(),
        url: j.url || (j.shortcode ? `https://apply.workable.com/${slug}/j/${j.shortcode}/` : ''),
        location: [place, workplace === 'remote' ? 'Remote' : ''].filter(Boolean).join(' · '),
        workplace,
        salary: null,
        postedAt: j.published_on || j.created_at || null,
        source: 'workable',
      };
    });
  },
};
