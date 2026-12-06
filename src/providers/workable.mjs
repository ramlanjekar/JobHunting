// Workable public widget API (no auth).
// GET https://apply.workable.com/api/v1/widget/accounts/{slug}
import { fetchJson } from '../lib/http.mjs';
import { slugOf, normWorkplace } from './index.mjs';

export async function fetchJobs(entry) {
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
}
