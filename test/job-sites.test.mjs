import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, normalize } from '../src/providers/job-sites.mjs';

test('jobspy request: defaults, google term, linkedin cap', () => {
  const r = buildRequest({
    defaults: { sites: ['linkedin', 'google'], results_wanted: 200 },
    searches: [{ term: 'AI Engineer', location: 'Pune, India' }, { term: 'GenAI', location: 'India', remote: true }],
  });
  assert.equal(r.defaults.country_indeed, 'India');
  assert.equal(r.defaults.hours_old, 168);
  assert.equal(r.searches[0].google_search_term, 'AI Engineer jobs in Pune, India');
  assert.equal(r.searches[1].google_search_term, 'GenAI jobs remote');
  assert.equal(r.searches[1].is_remote, true);
  assert.equal(r.searches[0].results_wanted, undefined); // other sites keep the default 200
  assert.equal(r.site_caps.linkedin, 50);
  assert.deepEqual(r.site_pace, { linkedin: { delay_seconds: 20 } });
  assert.equal(r.site_timeout, 60);
});

test('jobspy request: passthrough options and site_options', () => {
  const r = buildRequest({
    defaults: { sites: ['indeed', 'seek'], job_type: 'fulltime', easy_apply: false },
    site_options: { seek: { country_indeed: 'australia' } },
    searches: [{ term: 'AI', location: 'Sydney', distance: 25, linkedin_company_ids: [1] }],
  });
  assert.equal(r.defaults.job_type, 'fulltime');
  assert.equal(r.defaults.easy_apply, false);
  assert.deepEqual(r.defaults.site_name, ['indeed', 'seek']);
  assert.equal(r.site_options.seek.country_indeed, 'australia');
  assert.equal(r.searches[0].search_term, 'AI');
  assert.equal(r.searches[0].distance, 25);
  assert.deepEqual(r.searches[0].linkedin_company_ids, [1]);
  assert.equal(r.searches[0].is_remote, false);
});

test('jobspy normalize: direct url, remote, salary', () => {
  const j = normalize({
    site: 'linkedin', job_url: 'https://www.linkedin.com/jobs/view/1', job_url_direct: 'https://jobs.lever.co/x/1',
    title: ' AI Engineer ', company: 'Acme', location: 'India', is_remote: true,
    min_amount: 200000, max_amount: 300000, currency: 'INR', interval: 'monthly', date_posted: '2026-12-01',
  });
  assert.equal(j.url, 'https://jobs.lever.co/x/1');
  assert.equal(j.altUrl, 'https://www.linkedin.com/jobs/view/1');
  assert.equal(j.location, 'India · Remote');
  assert.equal(j.workplace, 'remote');
  assert.deepEqual(j.salary, { min: 2400000, max: 3600000, currency: 'INR', period: 'year' });
  assert.equal(j.source, 'jobspy:linkedin');
  const k = normalize({ site: 'naukri', job_url: 'https://www.naukri.com/j/2', title: 'GenAI Dev', company: null, location: 'Pune, Maharashtra, India' });
  assert.equal(k.url, 'https://www.naukri.com/j/2');
  assert.equal(k.company, '(unknown)');
  assert.equal(k.workplace, null);
  assert.equal(k.salary, null);
  const near = (loc, search, remote = false) => normalize({ site: 'indeed', job_url: 'https://x/1', title: 't', location: loc, search_location: search, search_remote: remote }).location;
  assert.equal(near('MH, India', 'Pune, India'), 'MH, India (near Pune)');
  assert.equal(near('Mumbai, MH, India', 'Pune, India'), 'Mumbai, MH, India');
  assert.equal(near('Pune, MH, India', 'Pune, India'), 'Pune, MH, India');
  assert.equal(near('India', 'India'), 'India');
  assert.equal(near('India', 'Pune, India', true), 'India');
});

test('normalize keeps the description (saved to data/jd-cache by the scan, never to the pipeline file)', async () => {
  const { normalize } = await import('../src/providers/job-sites.mjs');
  assert.equal(normalize({ site: 'naukri', job_url: 'https://x/1', title: 't', description: 'Requirements: Python' }).description, 'Requirements: Python');
  assert.equal('description' in normalize({ site: 'naukri', job_url: 'https://x/1', title: 't' }), false);
});
