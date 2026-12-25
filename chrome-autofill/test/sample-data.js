// An invented person for the test pages. The extension itself never loads this file.
export const SAMPLE_PROFILE = {
  first_name: 'Rohan',
  last_name: 'Sample',
  full_name: 'Rohan Sample',
  email: 'rohan.sample@example.com',
  country_code: '+91',
  phone: '5550100123',
  city: 'Bengaluru',
  state: 'Karnataka',
  country: 'India',
  pincode: '',
  address: '',
  linkedin: 'https://www.linkedin.com/in/example-profile',
  github: '',
  portfolio: '',
  years_experience: '11.6',
  exp_years: '11',
  exp_months: '6',
  notice_period: '30 days',
  notice_days: '30',
  current_ctc_lpa: '15.5',
  expected_ctc_lpa: '20',
  work_authorization: 'Indian citizen; authorized to work in India.',
  needs_sponsorship: 'No',
  willing_to_relocate: 'No',
  gender: 'Male',
  dob: '05/03/1990',
  open_to_shifts: 'No',
  willing_to_travel: 'No',
  skills: 'JavaScript, Python, SQL, REST APIs, Docker, Git',
  summary: 'I am a lead engineer with 11 years of experience building web applications.',
  why_change: 'Looking for a role with more responsibility.',
};

export const SAMPLE_ANSWERS = [
  { q: 'immediate joiner, join immediately, immediately available', a: 'No, my notice period is 30 days' },
  { q: 'open to hybrid, comfortable with hybrid, work from office', a: 'Yes, in Bengaluru' },
  { q: 'open to remote, comfortable working remotely', a: 'Yes' },
];

export const SAMPLE_JOBS = [
  {
    company: 'Example Software Pvt. Ltd.', title: 'Lead Engineer & Architect', location: 'Chennai',
    start: '06/2020', end: '', current: true,
    description: '- Lead a small team that builds an internal platform.\n- Review code and plan releases.',
  },
  {
    company: 'Sample Commerce Pvt. Ltd.', title: 'Senior Developer', location: '',
    start: '03/2017', end: '05/2020', current: false,
    description: '- Built an online shop.\n- Made its search faster.',
  },
  {
    company: 'Demo Apps Pvt. Ltd.', title: 'Developer', location: '',
    start: '11/2014', end: '02/2017', current: false,
    description: '- Built a booking application.',
  },
];

export const SAMPLE_EDUCATION = [
  { level: 'graduation', degree: 'B.E.', specialization: 'Computer Science', institute: 'Example College of Engineering', board: 'Example University', start: '07/2011', end: '06/2014', percentage: '71', cgpa: '' },
  { level: 'diploma', degree: 'Diploma', specialization: 'Electronics', institute: 'Example Polytechnic', board: '', start: '07/2008', end: '06/2011', percentage: '74', cgpa: '' },
  { level: '10th', degree: 'SSC', specialization: '', institute: 'Example High School', board: 'Example State Board', start: '', end: '03/2008', percentage: '82', cgpa: '' },
];
