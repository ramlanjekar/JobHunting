// Pipeline rows -> the jobs the dashboard shows. A job is on its region's list when it passes every hard filter that is
// on (src/lib/hardfilters.mjs); the others go to "Filtered out" with the reason.
import { activeProfile } from '../../src/lib/store.mjs';
import { plausibleLpa } from '../../src/lib/filters.mjs';
import { searchConfig } from '../../src/lib/settings.mjs';
import { personOf } from '../../src/lib/profile.mjs';
import { buildHardFilter, customFilters, filtersOff, active, saveVerdicts } from '../../src/lib/hardfilters.mjs';

const daysSince = (d) => (d && !isNaN(Date.parse(d)) ? Math.floor((Date.now() - Date.parse(d)) / 86400000) : null);

/** Pipeline row + derived fields the page uses. */
export function enrich(row, fit) {
  const loc = row.location || '';
  let wp = String(row.workplace || '').toLowerCase().replace(/[^a-z]/g, '');
  if (wp === 'onsite' || wp === 'office' || wp === 'inoffice') wp = 'onsite';
  if (!wp) wp = /remote/i.test(loc) ? 'remote' : /hybrid/i.test(loc) ? 'hybrid' : 'unknown';
  return {
    ...row,
    region: row.region === 'india' ? 'india' : 'world',
    workplace: wp,
    salary_lpa: row.lpa === '' || row.lpa == null || isNaN(Number(row.lpa)) ? null : plausibleLpa(Number(row.lpa), row.source),
    posted_days: daysSince(row.posted),
    found_days: daysSince(row.found),
    fit: fit?.dims ? fit.score : null, // 0-100 from src/lib/fit.mjs; older 1-10 scores count as not scored
    fitInfo: fit || null,
  };
}

/** hard: every filter the job fails, switched off or not. listed: it fails none that is on. */
export function listJobs(rows, { profile = activeProfile(), fits = {}, search = searchConfig(profile), deps } = {}) {
  const custom = customFilters(profile);
  const hardOf = buildHardFilter(search, { profile, person: personOf(profile), custom, ...deps });
  const off = filtersOff(search, custom.map((c) => c.key));
  const jobs = rows.map((r) => { const hard = hardOf(r); return { ...enrich(r, fits[r.url]), hard, listed: !active(hard, off).length }; });
  saveVerdicts();
  return jobs;
}
