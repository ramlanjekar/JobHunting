// Fake, ghost and junk job check. Plain rules, no model. Run by the scan on every job.
//
// Hard signals drop a job: no apply URL, an open application / talent pool instead of a vacancy,
// a demand that the candidate pay, a "earn from home, no experience" pitch, or a personal email
// together with WhatsApp/Telegram as the way to apply.
// Soft signals only count in pairs: two of them drop the job, one is noted.
// Tuned on 146k AIHawk jobs (2026-12-10): companies' "we never charge a fee" notices and
// "we won't pay agency placement fees" lines must not count as fee demands.

const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const sentences = (d) => d.split(/(?<=[.!?;])\s+|\n/);

const FEE =
  /\b(you|candidates?|applicants?|selected|shortlisted)\b.{0,40}\b(must|need to|needs to|have to|has to|should|will|are required to|is required to|required to)\b.{0,20}\b(pay|deposit|transfer)\b.{0,40}\b(fee|fees|charges?|deposit|amount|rs\.?|inr|₹|\$)|\b(registration|processing|training|joining|interview|verification|document(ation)?)\s+(fee|fees|charges?)\b.{0,25}(rs\.?|inr|₹|\$)\s?\d|\brefundable (fee|deposit|amount)\b|\bpurchase (a |the )?(starter )?kit\b/i;
const NEGATED = /\b(never|not|no|won't|will not|does not|doesn't|do not|don't|without|free of|at no cost|neither|nor)\b/i;
const WARNING = /\b(agenc|placement|unsolicited|headhunter|recruiter|third[- ]party|scam|fraud|beware|caution|fictitious|induce|attempt|policy|be aware|impersonat|phishing)/i;
const OPEN_APPLICATION =
  /\b(general|open|spontaneous|unsolicited|speculative) application|talent (pool|community|network|pipeline)|future (opportunit|opening|role)|expression of interest|initiativbewerbung|initiativbewerber|candidature spontan|candidatura espont|join our talent|register your interest|not (currently )?hiring for/i;
const FREE_MAIL = /[a-z0-9._%+-]+@(gmail|yahoo|hotmail|outlook|rediffmail|ymail|aol|proton(mail)?|icloud)\.(com|in|co\.in|me)\b/i;
const isEnglish = (d) => (d.slice(0, 2000).match(/\b(the|and|you|with|our|will|for|are)\b/gi) || []).length >= 15;

const HARD = [
  ['no_url', (j) => !/^https?:\/\/[^\s/]+\.[^\s/]+/.test(j.url || '')],
  ['open_application', (j) => OPEN_APPLICATION.test(j.title || '')],
  ['asks_for_money', (j, d) => sentences(d).some((s) => FEE.test(s) && !NEGATED.test(s) && !WARNING.test(s))],
  [
    'scam_pitch',
    (j, d) =>
      /\b(no (experience|qualification|interview) (needed|required))\b.{0,80}\b(earn|income|payout)\b|\bdaily payout\b|\bmlm\b|\bnetwork marketing\b|\bcrypto (trading|investment) (opportunity|job)|\bwork from home\b.{0,40}\bearn (rs\.?|inr|₹|\$)\s?[\d,]+ (per|a) day/i.test(d),
  ],
  ['personal_contact', (j, d) => FREE_MAIL.test(d) && /\b(whats ?app|telegram|wa\.me\/|t\.me\/)/i.test(d)],
];
const SOFT = [
  ['short_description', (j, d) => d.length > 0 && d.length < 400],
  ['free_email', (j, d) => FREE_MAIL.test(d)],
  ['chat_app_contact', (j, d) => /\b(whats ?app|telegram)\b.{0,40}(\+?\d[\d\s-]{8,}|number|contact|message)/i.test(d)],
  ['shouting_title', (j) => /!{2,}|\b(urgent(ly)? (hiring|requirement|opening)|hurry|limited seats)\b/i.test(j.title || '')],
  ['no_company', (j) => !String(j.company || '').trim() || /^(confidential|hidden|undisclosed|company)$/i.test(String(j.company).trim())],
  ['generic_text', (j, d) => d.length >= 400 && isEnglish(d) && !/\b(responsib|requirement|qualif|experience|skills?|you will|what you|about the role|role|duties)\b/i.test(d)],
];

/** { verdict: 'keep' | 'flag' | 'drop', reasons: [...] } for one job { url, title, company, description }. */
export function judgeJob(job) {
  const d = strip(job.description);
  const hard = HARD.filter(([, f]) => f(job, d)).map(([n]) => n);
  const soft = SOFT.filter(([, f]) => f(job, d)).map(([n]) => n);
  const verdict = hard.length || soft.length >= 2 ? 'drop' : soft.length ? 'flag' : 'keep';
  return { verdict, reasons: [...hard, ...soft] };
}

/** Scan filter form: { ok, reason } with reason "fake_<first reason>". */
export const fakeCheck = (job) => {
  const r = judgeJob(job);
  return r.verdict === 'drop' ? { ok: false, reason: `fake_${r.reasons[0]}` } : { ok: true };
};
