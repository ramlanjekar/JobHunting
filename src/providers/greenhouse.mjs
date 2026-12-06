// Greenhouse public job board API (no auth).
// GET https://boards-api.greenhouse.io/v1/boards/{slug}/jobs
import { fetchJson } from '../lib/http.mjs';
import { slugOf, normWorkplace } from './index.mjs';

export async function fetchJobs(entry) {
  const slug = slugOf(entry);
  const json = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`);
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
    };
  });
}
