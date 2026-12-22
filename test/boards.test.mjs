import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as internshala from '../src/boards/internshala.mjs';
import * as hn from '../src/boards/hackernews.mjs';
import * as wellfound from '../src/boards/wellfound.mjs';
import * as workday from '../src/providers/workday.mjs';
import { greenhouseText, leverText, ashbyText } from '../src/lib/ats-text.mjs';
import { detectProvider } from '../src/providers/index.mjs';

const NOW = Date.parse('2026-12-07T00:00:00Z');

test('internshala: url, salary, date, card', () => {
  assert.equal(internshala.listingUrl({ keyword: 'generative ai', location: 'pune' }), 'https://internshala.com/jobs_ajax/generative-ai-jobs-in-pune/');
  assert.equal(internshala.listingUrl({ keyword: 'ai' }, 2), 'https://internshala.com/jobs_ajax/ai-jobs/page-2/');
  assert.deepEqual(internshala.parseSalaryText('₹ 4,00,000 - 6,00,000 /year'), { min: 400000, max: 600000, currency: 'INR', period: 'year' });
  assert.equal(internshala.parseSalaryText('₹ 30,000 - 40,000 /month').max, 480000);
  assert.equal(internshala.parseSalaryText('Competitive salary'), null);
  assert.equal(internshala.parseRelativeDate('1 week ago', NOW).slice(0, 10), '2026-11-30');
  const card = `" data-href='/job/detail/x'> <h2 class="job-internship-name"> <a href="/job/detail/ai-engineer-at-acme123456">AI &amp; ML Engineer</a> </h2>
    <p class="company-name"> Acme </p> <p class="row-1-item locations"> <i></i> <span> <a>Work from home</a> </span> </p>
    <div class="row-1-item"> <i class="ic-16-money"></i> <span class="desktop"> ₹ 8,00,000 - 12,00,000 /year </span></div>
    <div class="status-inactive"><i class="ic-16-reschedule"></i><span>3 days ago</span></div>`;
  const j = internshala.parseCard(card);
  assert.equal(j.title, 'AI & ML Engineer');
  assert.equal(j.company, 'Acme');
  assert.equal(j.location, 'Remote · India');
  assert.equal(j.workplace, 'remote');
  assert.equal(j.salary.max, 1200000);
  assert.equal(j.url, 'https://internshala.com/job/detail/ai-engineer-at-acme123456');
});

test('hackernews: thread id and comment', () => {
  assert.equal(hn.latestThreadId({ hits: [{ objectID: '1', title: 'Ask HN: Who wants to be hired?' }, { objectID: '2', title: 'Ask HN: Who is hiring? (December 2026)' }] }), '2');
  const j = hn.parseComment('Acme | Senior AI Engineer | REMOTE (India) | Full-time<p>Apply: <a href="https://jobs.lever.co/acme/1">x</a>', 'https://news.ycombinator.com/item?id=9');
  assert.equal(j.company, 'Acme');
  assert.equal(j.title, 'Acme | Senior AI Engineer | REMOTE (India) | Full-time');
  assert.equal(j.location, 'REMOTE (India) · Full-time');
  assert.equal(j.workplace, 'remote');
  assert.equal(j.url, 'https://jobs.lever.co/acme/1');
  assert.equal(hn.parseComment('Is anyone hiring juniors?', 'u'), null);
});

test('wellfound: paths, compensation, board parse', () => {
  assert.deepEqual(wellfound.boardPaths({ roles: ['ai-engineer'], locations: ['india'], remote: true }), ['/role/l/ai-engineer/india', '/role/r/ai-engineer']);
  assert.deepEqual(wellfound.parseCompensation('₹15L – ₹40L • No equity'), { min: 1500000, max: 4000000, currency: 'INR', period: 'year' });
  assert.equal(wellfound.parseCompensation('$120k – $180k • 0.1%').max, 180000);
  assert.equal(wellfound.parseCompensation('No equity'), null);
  const data = {
    ROOT_QUERY: { talent: { 'seoLandingPageJobSearchResults({"page":1})': { pageCount: 2, startups: [{ __ref: 'StartupResult:1' }] } } },
    'StartupResult:1': { name: 'Acme', highlightedJobListings: [{ __ref: 'JobListingSearchResult:5' }] },
    'JobListingSearchResult:5': { id: '5', slug: 'ai-engineer', title: 'AI Engineer', locationNames: ['Pune'], remoteConfig: { kind: 'ONSITE' }, compensation: '₹20L – ₹30L', liveStartAt: 1796451790 },
  };
  const { jobs, pageCount } = wellfound.parseBoard(data);
  assert.equal(pageCount, 2);
  assert.equal(jobs[0].url, 'https://wellfound.com/jobs/5-ai-engineer');
  assert.equal(jobs[0].workplace, 'onsite');
  assert.equal(jobs[0].salary.max, 3000000);
});

test('workday: endpoint, posted date, detection', () => {
  const ep = workday.endpoint('https://db.wd3.myworkdayjobs.com/en-US/DBWebsite');
  assert.equal(ep.api, 'https://db.wd3.myworkdayjobs.com/wday/cxs/db/DBWebsite/jobs');
  assert.equal(ep.jobBase, 'https://db.wd3.myworkdayjobs.com/en-US/DBWebsite');
  assert.equal(workday.endpoint('https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite').api, 'https://nvidia.wd5.myworkdayjobs.com/wday/cxs/nvidia/NVIDIAExternalCareerSite/jobs');
  assert.equal(workday.postedOn('Posted 5 Days Ago', NOW).slice(0, 10), '2026-12-02');
  assert.equal(workday.postedOn('Posted 30+ Days Ago', NOW), null);
  assert.equal(detectProvider({ careers_url: 'https://db.wd3.myworkdayjobs.com/en-US/DBWebsite' }), 'workday');
});

test('wellfound: with no roles or locations the error names the person\'s own boards.yml', async () => {
  const { useProfile } = await import('../src/lib/store.mjs');
  useProfile('asha');
  try {
    await assert.rejects(wellfound.fetchJobs({}), /profiles\/asha\/search\/boards\.yml/);
  } finally {
    useProfile(null);
  }
});

test('hackernews: the post is the description, unless the link is one job\'s own page', () => {
  const post = (link) => hn.parseComment(`Acme | Engineer | REMOTE | ${link}<p>We need Node and React.`, 'https://news.ycombinator.com/item?id=9').description;
  assert.match(post('https://acme.com'), /We need Node and React/);
  assert.match(post('https://acme.com/careers'), /We need Node and React/);
  assert.match(post(''), /We need Node and React/);
  assert.equal(post('https://jobs.lever.co/acme/1'), undefined);
});

test('hiring boards: the description from each public API', () => {
  assert.equal(greenhouseText({ content: '&lt;p&gt;R&amp;amp;D &amp;amp; Node&lt;/p&gt;&lt;li&gt;3 years&lt;/li&gt;' }), 'R&D & Node\n3 years');
  assert.equal(leverText({ descriptionPlain: 'About us', lists: [{ text: 'You have', content: '<li>Node</li><li>SQL</li>' }], additionalPlain: '' }), 'About us\n\nYou have\nNode\nSQL');
  assert.equal(ashbyText({ descriptionHtml: '<p>Hi</p>' }), 'Hi');
  for (const f of [greenhouseText, leverText, ashbyText]) assert.equal(f({}), '');
});
