// Lever public postings API (no auth).
// GET https://api.lever.co/v0/postings/{slug}?mode=json   (EU: api.eu.lever.co)
import { fetchJson } from '../lib/http.mjs';
import { slugOf, annualize, normWorkplace } from './index.mjs';

export async function fetchJobs(entry) {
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
    };
  });
}
