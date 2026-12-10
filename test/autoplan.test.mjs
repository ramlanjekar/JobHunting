import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, standardKey, findAnswer, pickOption } from '../src/apply/autoplan.mjs';
import { normalizeAnswers } from '../src/lib/profile.mjs';
import { formUrl, isJobSite, siteFor } from '../src/apply/sites.mjs';

const profile = {
  candidate: { full_name: 'Asha Rao', first_name: 'Asha', last_name: 'Rao', email: 'asha@example.com', phone: '+91 90000 00000', location: 'Pune, Maharashtra', linkedin: 'https://linkedin.com/in/asha', github: 'https://github.com/asha', current_company: '' },
  resume: '/tmp/resume.pdf',
  answers: normalizeAnswers([
    { q: ['notice period'], a: 'Immediate' },
    { q: 'expected ctc', a: '20 LPA' },
    { q: ['relocat'], a: 'Yes' },
    { q: ['which location are you applying'], a: 'Pune' },
  ]),
};

// Shape of the real Lever form (Mindtickle, Dec 2026), trimmed.
const lever = [
  { sel: '[name="opportunityLocationId"]', type: 'select', label: 'Which location are you applying for?', required: false, options: ['Pune, Maharashtra', 'Bengaluru, Karnataka'], value: '' },
  { sel: '#resume-upload-input', type: 'file', label: 'ATTACH RESUME/CV', required: false, value: '' },
  { sel: '[name="name"]', type: 'text', label: 'Full name ✱', required: true, value: '' },
  { sel: '[name="email"]', type: 'email', label: 'Email ✱', required: true, value: '' },
  { sel: '[name="phone"]', type: 'text', label: 'Phone ✱', required: true, value: '' },
  { sel: '#location-input', type: 'combo', label: 'Current location', required: false, value: '' },
  { sel: '[name="org"]', type: 'text', label: 'Current company', required: false, value: 'Wells Fargo' },
  { sel: '[name="urls[Twitter]"]', type: 'text', label: 'Twitter URL', required: false, value: '' },
  { sel: '[name="urls[GitHub]"]', type: 'text', label: 'GitHub URL', required: false, value: '' },
  { sel: '[name="c0"]', type: 'textarea', label: 'How many years of experience do you have in managing multiple projects simultaneously?', required: false, value: '' },
  { sel: '[name="c1"]', type: 'textarea', label: 'What is your official notice period?*', required: true, value: '' },
  { sel: '[name="c2"]', type: 'textarea', label: 'What is your expected CTC?*', required: true, value: '' },
  { sel: '[name="c3"]', type: 'textarea', label: 'What is your current CTC? Please share the breakup as well.*', required: true, value: '' },
  { type: 'radio', label: 'Are you based of Pune? If not open to relocate?', required: false, options: [
    { sel: '#r1', text: 'Yes in pune', checked: false }, { sel: '#r2', text: 'No, Open to relocate', checked: false }, { sel: '#r3', text: 'No, Not open to relocate', checked: false }] },
  { type: 'checkbox', label: 'Yes, Mindtickle can contact me about future job opportunities', required: false, options: [{ sel: '#c', text: 'Yes, contact me', checked: false }] },
];

test('fills standard fields, uploads first, leaves the rest open', () => {
  const { plan, open, skipped, prefilled } = buildPlan(lever, profile);
  const by = Object.fromEntries(plan.map((s) => [s.sel, s]));
  assert.equal(plan[0].do, 'upload');
  assert.equal(by['[name="name"]'].value, 'Asha Rao');
  assert.equal(by['[name="email"]'].value, 'asha@example.com');
  assert.equal(by['#location-input'].do, 'combo');
  assert.equal(by['[name="urls[GitHub]"]'].value, 'https://github.com/asha');
  assert.equal(by['[name="opportunityLocationId"]'].value, 'Pune, Maharashtra');
  assert.equal(by['[name="c1"]'].value, 'Immediate');
  assert.equal(by['[name="c2"]'].value, '20 LPA');
  // Long custom question is not filled from a generic value; current CTC has no answer.
  const openSels = open.map((f) => f.sel || f.label);
  assert.ok(openSels.includes('[name="c0"]'));
  assert.ok(openSels.includes('[name="c3"]'));
  // Radio with ambiguous "Yes" answer stays open rather than guessing.
  assert.ok(open.some((f) => f.type === 'radio'));
  assert.ok(skipped.some((f) => f.label === 'Twitter URL'));
  assert.ok(skipped.some((f) => f.type === 'checkbox'), 'optional consent box stays unticked');
  assert.deepEqual(prefilled.map((f) => f.label), ['Current company']);
});

test('standard keys only match short labels', () => {
  assert.equal(standardKey('Email ✱'), 'email');
  assert.equal(standardKey('First Name*'), 'first_name');
  assert.equal(standardKey('LinkedIn Profile'), 'linkedin');
  assert.equal(standardKey('How many years of experience do you have working with a SaaS firm?'), null);
  assert.equal(standardKey('Are you open to relocating to Pune?'), null);
});

test('answers: longest matching phrase wins', () => {
  const answers = normalizeAnswers([{ q: ['ctc'], a: 'A' }, { q: ['expected ctc'], a: 'B' }]);
  assert.equal(findAnswer('What is your expected CTC?', answers).a, 'B');
  assert.equal(findAnswer('Current CTC?', answers).a, 'A');
  assert.equal(findAnswer('Notice?', answers), null);
});

test('pickOption is strict', () => {
  assert.equal(pickOption(['Yes', 'No'], 'yes'), 'Yes');
  assert.equal(pickOption(['Pune, Maharashtra', 'Bengaluru, Karnataka'], 'Pune'), 'Pune, Maharashtra');
  assert.equal(pickOption(['Yes in pune', 'No, Open to relocate', 'No, Not open to relocate'], 'No'), null);
  assert.equal(pickOption(['India', 'Indonesia'], 'Ind'), null);
});

test('sites: form URLs and job-site guard', async () => {
  assert.equal(await formUrl('https://jobs.lever.co/acme/123'), 'https://jobs.lever.co/acme/123/apply');
  assert.equal(await formUrl('https://jobs.lever.co/acme/123/apply'), 'https://jobs.lever.co/acme/123/apply');
  assert.equal(await formUrl('https://jobs.ashbyhq.com/acme/abc'), 'https://jobs.ashbyhq.com/acme/abc/application');
  assert.equal(await formUrl('https://job-boards.greenhouse.io/acme/jobs/1'), 'https://job-boards.greenhouse.io/acme/jobs/1');
  assert.equal(siteFor('https://acme.wd5.myworkdayjobs.com/en-US/x').name, 'workday');
  assert.ok(isJobSite('https://www.linkedin.com/jobs/view/1'));
  assert.ok(!isJobSite('https://jobs.lever.co/acme/1'));
});

test('click guard: never sends, never signs in elsewhere', async () => {
  const { clickRefusal } = await import('../src/apply/actions.mjs');
  for (const t of ['SUBMIT APPLICATION', 'Submit', 'Send application', 'Apply', 'Submit my application', 'Complete application'])
    assert.ok(clickRefusal(t, true), `${t} with a filled form`);
  assert.ok(clickRefusal('Submit application', false));
  assert.ok(clickRefusal('Apply with LinkedIn', false));
  assert.equal(clickRefusal('Apply', false), null, 'opening the form is fine');
  assert.equal(clickRefusal('Apply for this job', false), null);
  assert.equal(clickRefusal('Next', true), null);
  assert.equal(clickRefusal('Save and continue', true), null);
});

// Shape of Workday's "My Information" page (Deutsche Bank, Dec 2026), trimmed: the country code is its own
// control, the extension is not the number, and the device type is a "Select One" dropdown.
test('phone parts: national number beside a country code, no number in the extension, mobile type', () => {
  const workday = [
    { sel: '#phoneNumber--countryPhoneCode', type: 'combo', label: 'Country Phone Code*', required: true, value: 'India (+91)' },
    { sel: '#phoneNumber--phoneNumber', type: 'text', label: 'Phone Number*', required: true, value: '' },
    { sel: '#phoneNumber--extension', type: 'text', label: 'Phone Extension', required: false, value: '' },
    { sel: '#phoneNumber--phoneType', type: 'combo', label: 'Phone Device Type*', required: true, value: '' },
  ];
  const { plan, open, skipped } = buildPlan(workday, profile);
  assert.deepEqual(plan.map((s) => [s.sel, s.do, s.value]), [
    ['#phoneNumber--phoneNumber', 'fill', '90000 00000'],
    ['#phoneNumber--phoneType', 'combo', 'Mobile'],
  ]);
  assert.deepEqual(skipped.map((f) => f.sel), ['#phoneNumber--extension']);
  assert.equal(open.length, 0);
  // Without a country-code control the number keeps its +91; a non-Indian number gets no device type.
  assert.equal(buildPlan([workday[1]], profile).plan[0].value, '+91 90000 00000');
  const us = { ...profile, candidate: { ...profile.candidate, phone: '+1 415 555 0100' } };
  assert.deepEqual(buildPlan([workday[3]], us).open.map((f) => f.sel), ['#phoneNumber--phoneType']);
  assert.equal(standardKey('Phone Extension'), null);
  assert.equal(standardKey('Mobile Phone'), 'phone');
});
