// Field lists and first-run values. The values are blank on purpose: enter your details in the popup, which keeps
// them in chrome.storage on this computer. Don't write personal data in this file: it is committed to git.

export const PROFILE_FIELDS = [
  ['first_name', 'First name'],
  ['last_name', 'Last name'],
  ['full_name', 'Full name'],
  ['email', 'Email'],
  ['country_code', 'Phone country code'],
  ['phone', 'Phone (10 digits, no code)'],
  ['city', 'City'],
  ['state', 'State'],
  ['country', 'Country'],
  ['pincode', 'Pincode / ZIP'],
  ['address', 'Address'],
  ['linkedin', 'LinkedIn URL'],
  ['github', 'GitHub URL'],
  ['portfolio', 'Portfolio / website'],
  ['years_experience', 'Total experience (years, e.g. 5.5)'],
  ['exp_years', 'Experience: years part'],
  ['exp_months', 'Experience: months part'],
  ['notice_period', 'Notice period (text)'],
  ['notice_days', 'Notice period (days)'],
  ['current_ctc_lpa', 'Current CTC (LPA)'],
  ['expected_ctc_lpa', 'Expected CTC (LPA)'],
  ['work_authorization', 'Work authorization'],
  ['needs_sponsorship', 'Needs visa sponsorship? (Yes/No)'],
  ['willing_to_relocate', 'Willing to relocate? (Yes/No)'],
  ['gender', 'Gender'],
  ['dob', 'Date of birth (DD/MM/YYYY)'],
  ['open_to_shifts', 'Open to shift work? (Yes/No)'],
  ['willing_to_travel', 'Willing to travel? (Yes/No)'],
  ['skills', 'Key skills (comma separated)'],
  ['summary', 'About yourself / summary'],
  ['why_change', 'Why are you looking for a change?'],
];

export const DEFAULT_PROFILE = {
  first_name: '',
  last_name: '',
  full_name: '',
  email: '',
  country_code: '',
  phone: '',
  city: '',
  state: '',
  country: '',
  pincode: '',
  address: '',
  linkedin: '',
  github: '',
  portfolio: '',
  years_experience: '',
  exp_years: '',
  exp_months: '',
  notice_period: '',
  notice_days: '',
  current_ctc_lpa: '',
  expected_ctc_lpa: '',
  work_authorization: '',
  needs_sponsorship: '',
  willing_to_relocate: '',
  gender: '',
  dob: '',
  open_to_shifts: '',
  willing_to_travel: '',
  skills: '',
  summary: '',
  why_change: '',
};

// Extra question -> answer pairs. q = comma-separated phrases; any one appearing in the question matches.
export const DEFAULT_ANSWERS = [];

// Work history, most recent first. Dates as MM/YYYY.
export const JOB_FIELDS = [
  ['company', 'Company'],
  ['title', 'Job title'],
  ['location', 'Location'],
  ['start', 'Start (MM/YYYY)'],
  ['end', 'End (MM/YYYY)'],
  ['current', 'I currently work here', 'checkbox'],
  ['description', 'Description / responsibilities', 'textarea'],
];

export const DEFAULT_JOBS = [];

// Education, highest first. level: 10th | 12th | diploma | graduation | pg (used for "10th percentage" style questions).
export const EDU_FIELDS = [
  ['level', 'Level', 'select', ['graduation', 'pg', 'diploma', '12th', '10th']],
  ['degree', 'Degree / course'],
  ['specialization', 'Specialization / stream'],
  ['institute', 'College / school'],
  ['board', 'University / board'],
  ['start', 'Start (MM/YYYY)'],
  ['end', 'End / passing (MM/YYYY)'],
  ['percentage', 'Percentage'],
  ['cgpa', 'CGPA'],
];

export const DEFAULT_EDUCATION = [];
