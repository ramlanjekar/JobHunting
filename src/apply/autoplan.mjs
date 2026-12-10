// Deterministic part of filling a form: map fields to the profile and saved answers.
// Everything it cannot fill with confidence goes to `open` for Claude (or the user) to decide.
// Pure functions: no browser, so they are unit-tested in test/autoplan.test.mjs.

export const norm = (s) => String(s || '').toLowerCase().replace(/[*✱:?()]/g, ' ').replace(/[^\p{L}\p{N}+@./ ]/gu, ' ').replace(/\s+/g, ' ').trim();

// Standard fields: matched only on short labels, so a long custom question
// ("How many years of experience managing projects...") is never filled from a generic value.
const PHONE_PART = /\bext(ension)?\b|country (phone )?code|dial(ling)? code|phone country/;
const STANDARD = [
  [/^(first|given) ?name|^forename/, 'first_name'],
  [/^(last|family) ?name|^surname/, 'last_name'],
  [/^(full |legal |your )?name$|^full name|^legal name|^candidate name/, 'full_name'],
  [/e ?mail/, 'email'],
  // Parts of a phone field that are not the number: "Phone Extension", "Country Phone Code", "Phone Device Type".
  [PHONE_PART, null],
  [/(phone )?(device|number) type|^phone type|type of phone/, 'phone_type'],
  [/phone|mobile|contact number/, 'phone'],
  [/linkedin/, 'linkedin'],
  [/github/, 'github'],
  [/^(website|portfolio|personal (site|website|url))/, 'portfolio'],
  [/^current (company|employer)|^(most )?recent employer|^company$|^organi[sz]ation$/, 'current_company'],
  [/^current (title|role|designation)|^job title|^title$/, 'current_title'],
  [/^(current )?location|^city|^where are you (based|located)|^current address/, 'location'],
  [/notice period/, 'notice_period'],
  [/^(total )?years of experience$|^experience in years|^total experience/, 'years_experience'],
  [/^current ctc|^current (salary|compensation)/, 'current_ctc_lpa'],
  [/^expected ctc|^expected (salary|compensation)/, 'expected_ctc_lpa'],
];
const SHORT = 48;

export function standardKey(label) {
  const l = norm(label);
  if (!l || l.length > SHORT) return null;
  return STANDARD.find(([re]) => re.test(l))?.[1] || null;
}

/** Saved answer whose phrase occurs in the label (longest phrase wins). */
export function findAnswer(label, answers = []) {
  const l = norm(label);
  let best = null;
  for (const e of answers) {
    for (const q of e.q) {
      const p = norm(q);
      if (p && l.includes(p) && (!best || p.length > best.len)) best = { a: e.a, len: p.length, q };
    }
  }
  return best;
}

/** Option whose text best matches the wanted answer; null when ambiguous or absent. */
export function pickOption(options, wanted) {
  const w = norm(wanted);
  if (!w) return null;
  const texts = options.map((o) => norm(typeof o === 'string' ? o : o.text));
  let i = texts.findIndex((t) => t === w);
  // "Yes"/"No" only ever picks an option that says exactly that: "Yes in pune" claims more than "Yes".
  if (/^(yes|no|true|false|y|n)$/.test(w)) return i >= 0 ? options[i] : null;
  if (i < 0) {
    const hits = texts.map((t, k) => (t.startsWith(w) || (w.length > 3 && t.includes(w)) ? k : -1)).filter((k) => k >= 0);
    if (hits.length === 1) i = hits[0];
  }
  if (i < 0) {
    const parts = w.split(/[ ,]+/).filter((p) => p.length > 2);
    const hits = texts.map((t, k) => (parts.length && parts.every((p) => t.includes(p)) ? k : -1)).filter((k) => k >= 0);
    if (hits.length === 1) i = hits[0];
  }
  return i >= 0 ? options[i] : null;
}

const isResume = (f) => /resume|cv\b|curriculum/i.test(`${f.label} ${f.sel}`) && !/cover/i.test(f.label);
const LINKISH = /twitter|portfolio|website|blog|\burl\b|dribbble|behance|stack ?overflow|kaggle|^x\b/i;

/**
 * fields: from readFields(). profile: from loadProfile().
 * Returns { plan, open, skipped, prefilled }.
 *  plan:      steps for runPlan, upload first (some ATS parse the résumé and prefill fields)
 *  open:      fields Claude/the user must decide (custom questions, unknown required fields)
 *  skipped:   optional standard fields with no value in the profile (e.g. Twitter URL)
 *  prefilled: fields the site filled by itself that we have no value for: check them
 */
export function buildPlan(fields, profile) {
  const c = { ...(profile.candidate || {}) };
  const plan = []; const open = []; const skipped = []; const prefilled = [];
  // Derived from the phone itself: an Indian mobile number (+91, then 6-9) is a mobile.
  if (!c.phone_type && /^\+?91[\s-]*[6-9]\d{9}$/.test(String(c.phone || '').replace(/[\s-]/g, ''))) c.phone_type = 'Mobile';
  // A form with its own country-code control wants the national number only (Workday rejects "+91 ...").
  if (c.phone && fields.some((f) => /country ?(phone )?code|countryphonecode|dial(ling)? ?code|phone country/i.test(`${f.label} ${f.sel}`)))
    c.phone = String(c.phone).replace(/^\s*\+\d{1,3}[\s-]*/, '');
  const valueFor = (label) => {
    const ans = findAnswer(label, profile.answers);
    if (ans) return { value: ans.a, from: `answer "${ans.q}"` };
    const key = standardKey(label);
    if (key && c[key] != null && String(c[key]).trim() !== '') return { value: String(c[key]), from: key };
    return key ? { value: '', from: key } : null;
  };

  for (const f of fields) {
    if (f.type === 'file') {
      if (isResume(f) && profile.resume) { if (!f.value) plan.unshift({ sel: f.sel, do: 'upload', value: profile.resume, label: 'résumé' }); }
      else if (f.required && !f.value) open.push(f);
      continue;
    }
    const v = valueFor(f.label);
    if (f.options && f.type !== 'select') { // radio / checkbox / buttons group
      if (f.options.some((o) => o.checked)) continue;
      const opt = v?.value ? pickOption(f.options, v.value) : null;
      if (opt) plan.push({ sel: opt.sel, do: f.type === 'buttons' ? 'click' : 'check', value: opt.text, label: f.label });
      else if (f.type === 'checkbox' && !f.required) skipped.push(f); // optional consent/marketing boxes stay unticked
      else open.push(f);
      continue;
    }
    if (f.type === 'select') {
      const opt = v?.value ? pickOption(f.options, v.value) : null;
      if (opt && opt !== f.value) plan.push({ sel: f.sel, do: 'select', value: opt, label: f.label });
      else if (!f.value && !opt) open.push(f);
      continue;
    }
    if (v?.value) {
      if (norm(f.value) !== norm(v.value)) plan.push({ sel: f.sel, do: f.type === 'combo' ? 'combo' : 'fill', value: v.value, label: f.label });
      continue;
    }
    if (f.value) { prefilled.push(f); continue; }
    if (!f.required && (v || LINKISH.test(f.label) || PHONE_PART.test(norm(f.label)))) { skipped.push(f); continue; }
    open.push(f);
  }
  return { plan, open, skipped, prefilled };
}
