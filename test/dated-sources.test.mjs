import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeJob, fakeCheck } from '../src/lib/fakefilter.mjs';
import { isoDate, familyOf, dateFromHtml } from '../src/lib/realdate.mjs';
import { dateByNewIds, normalize } from '../src/boards/instahyre.mjs';
import { applyLinkFrom, inScope } from '../src/boards/landed.mjs';
import { chunksSince } from '../src/boards/aihawk.mjs';

const body = (s, n = 8) => Array(n).fill(s).join(' ');
const GOOD = body('About the role: you will build APIs. Requirements: 3 years of experience with Python and our team.');

test('fake filter: real job kept, scams and open applications dropped', () => {
  assert.equal(judgeJob({ url: 'https://jobs.lever.co/a/1', title: 'Backend Engineer', company: 'Acme', description: GOOD }).verdict, 'keep');
  const scam = judgeJob({ url: 'https://x.com/1', title: 'Data Entry', company: 'ABC', description: 'Selected candidates must pay a registration fee of Rs 1500 before joining. Send CV to hr.abc@gmail.com on WhatsApp.' });
  assert.equal(scam.verdict, 'drop');
  assert.ok(scam.reasons.includes('asks_for_money') && scam.reasons.includes('personal_contact'));
  assert.equal(judgeJob({ url: 'https://x.personio.de/job/1', title: 'Initiativbewerbung (m/w/d)', company: 'X', description: GOOD }).reasons[0], 'open_application');
  assert.equal(judgeJob({ url: 'https://x.com/1', title: 'General Application', company: 'X', description: GOOD }).verdict, 'drop');
  assert.equal(judgeJob({ url: '', title: 'Engineer', company: 'X', description: GOOD }).reasons[0], 'no_url');
  assert.deepEqual(fakeCheck({ url: '', title: 'x' }), { ok: false, reason: 'fake_no_url' });
});

test('fake filter: anti-fraud notices and job duties are not fee demands', () => {
  for (const s of [
    'We will never charge a candidate a registration fee, hiring fee, or any other fee.',
    'Guidehouse will not be obligated to pay a placement fee.',
    'These engagements may be an attempt to induce you to pay a fee for services related to recruitment.',
    'Accurately record and process all rent payments, application fees, and deposits.',
    'No recruitment agency working with us will ask candidates to pay a fee at any time.',
  ]) assert.equal(judgeJob({ url: 'https://a.com/j', title: 'Analyst', company: 'A', description: `${GOOD} ${s}` }).verdict, 'keep', s);
});

test('fake filter: one soft signal flags, two drop, no description alone is fine', () => {
  assert.equal(judgeJob({ url: 'https://a.com/j', title: 'Engineer', company: 'A', description: 'Short text about the role.' }).verdict, 'flag');
  assert.equal(judgeJob({ url: 'https://a.com/j', title: 'URGENT HIRING!!', company: '', description: '' }).verdict, 'drop');
  assert.equal(judgeJob({ url: 'https://a.com/j', title: 'Engineer', company: 'A' }).verdict, 'keep');
});

test('real date: parsing and routing', () => {
  assert.equal(isoDate('2026-12-01T10:00:00Z'), '2026-12-01');
  assert.equal(isoDate(1796898683), '2026-12-10');
  assert.equal(isoDate(1796898683000), '2026-12-10');
  assert.equal(isoDate('Tue Dec 01 00:00:00 UTC 2026'), '2026-12-01');
  assert.equal(isoDate('not a date'), null);
  assert.equal(isoDate('2099-01-01'), null);
  assert.deepEqual(familyOf('https://job-boards.greenhouse.io/acme/jobs/123'), ['greenhouse', 'acme']);
  assert.deepEqual(familyOf('https://jobs.lever.co/acme/0b2d4c1e-1111-2222-3333-444455556666'), ['lever', 'acme']);
  assert.deepEqual(familyOf('https://jobs.smartrecruiters.com/Freshworks/744000166313949'), ['smartrecruiters', 'Freshworks']);
  assert.deepEqual(familyOf('https://hcbt.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/123'), ['oracle', 'hcbt.fa.em2.oraclecloud.com|CX_1']);
  assert.equal(familyOf('https://accenture.wd103.myworkdayjobs.com/x/job/y')[0], 'skip');
  assert.deepEqual(familyOf('https://careers.ey.com/job/x/123'), ['html', 'careers.ey.com']);
});

test('real date: from job page HTML', () => {
  assert.deepEqual(dateFromHtml('<meta itemprop="datePosted" content="Tue Dec 01 00:00:00 UTC 2026">'), { date: '2026-12-01', method: 'html-itemprop' });
  assert.deepEqual(dateFromHtml('<script type="application/ld+json">{"@type":"JobPosting","datePosted":"2026-11-30"}</script>'), { date: '2026-11-30', method: 'html-datePosted' });
  assert.equal(dateFromHtml('<html>no date</html>').date, null);
});

test('instahyre: jobs dated by new ids, first scan returns nothing', () => {
  const feed = [{ id: 100 }, { id: 105 }, { id: 103 }];
  const first = dateByNewIds({ maxId: 0, firstSeen: {} }, feed, '2026-12-10');
  assert.equal(first.firstRun, true);
  assert.equal(first.jobs.length, 0);
  assert.equal(first.state.maxId, 105);
  const second = dateByNewIds(first.state, [{ id: 107 }, { id: 105 }, { id: 106 }], '2026-12-11');
  assert.deepEqual(second.jobs.map((j) => [j.id, j.postedAt]), [[107, '2026-12-11'], [106, '2026-12-11']]);
  // Seen again later: keeps its first-seen date; dropped from the state after max age.
  const third = dateByNewIds(second.state, [{ id: 107 }], '2026-12-20');
  assert.equal(third.jobs[0].postedAt, '2026-12-11');
  assert.equal(dateByNewIds(third.state, [{ id: 107 }], '2027-01-05', 14).jobs.length, 0);
  const j = normalize({ id: 1, title: 'ML Engineer', public_url: 'https://www.instahyre.com/job-1-x/', locations: 'Work From Home', keywords: ['Python', 'PyTorch'], employer: { company_name: 'Acme' }, postedAt: '2026-12-11' });
  assert.equal(j.workplace, 'remote');
  assert.match(j.description, /Skills: Python, PyTorch/);
});

test('landed: apply link from the job page', () => {
  const html = `<a href="https://www.landed.jobs/x">x</a><link href="https://fonts.gstatic.com/a.woff2">
    <a href="https://job-boards.greenhouse.io/razorpay/jobs/4761648005">Apply</a>`;
  assert.equal(applyLinkFrom(html), 'https://job-boards.greenhouse.io/razorpay/jobs/4761648005');
  assert.equal(applyLinkFrom('<a href="https://www.rippling.com/careers/open-roles/abc">Apply</a>', 'rippling.com'), 'https://www.rippling.com/careers/open-roles/abc');
  assert.equal(applyLinkFrom('<a href="https://www.landed.jobs/jobs/1">x</a>'), null);
});

test('aihawk: only files with jobs inside the window', () => {
  const m = { chunks: [
    { name: 'jobs_0.parquet', newest: '2026-12-10T11:00:00' },
    { name: 'jobs_1.parquet', newest: '2026-11-20T00:00:00' },
    { name: 'titles_0.parquet', newest: '2026-12-10T11:00:00', titles_only: true },
  ] };
  assert.deepEqual(chunksSince(m, new Date('2026-11-26T00:00:00Z')).map((c) => c.name), ['jobs_0.parquet']);
});

test('landed: India and non-US remote only', () => {
  assert.equal(inScope({ region: 'india', location: 'Bengaluru, India' }), true);
  assert.equal(inScope({ region: 'us', remote: 'hybrid', location: 'New York City, NY' }), false);
  assert.equal(inScope({ region: 'remote', remote: 'remote', location: '🌐 Remote (US)' }), false);
  assert.equal(inScope({ region: 'remote', remote: 'remote', location: 'Remote UK' }), true);
  assert.equal(inScope({ region: 'remote', remote: 'remote', location: 'Remote (US, India)' }), true);
});
