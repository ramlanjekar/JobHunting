// Ashby public posting API (no auth).
// GET https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true
import { fetchJson } from '../lib/http.mjs';
import { slugOf, annualize, normWorkplace } from './index.mjs';

function salaryOf(job) {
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

export async function fetchJobs(entry) {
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
        salary: salaryOf(j),
        postedAt: j.publishedAt || null,
        source: 'ashby',
      };
    });
}
