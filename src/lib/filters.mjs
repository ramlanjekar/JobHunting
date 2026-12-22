// Filters applied to every scanned job: title, location/workplace, salary, age.
// Each returns { ok: boolean, reason?: string } so the scan can report why a job was dropped.

// ---------- title ----------

export function keywordRegex(kw) {
  let k = String(kw).trim();
  let whole = false;
  if (k.startsWith('word:')) {
    whole = true;
    k = k.slice(5).trim();
  }
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s\\-_/]*');
  // Short keywords ("AI", "ML") only match as whole words so "AI" never fires inside "Maintenance".
  if (whole || k.replace(/\s/g, '').length <= 3) return new RegExp(`(^|[^A-Za-z0-9])${esc}($|[^A-Za-z0-9])`, 'i');
  return new RegExp(esc, 'i');
}

export function buildTitleFilter(cfg = {}) {
  const pos = (cfg.positive || []).map(keywordRegex);
  const neg = (cfg.negative || []).map(keywordRegex);
  return (title) => {
    if (neg.some((r) => r.test(title))) return { ok: false, reason: 'title_negative' };
    if (pos.length && !pos.some((r) => r.test(title))) return { ok: false, reason: 'title' };
    return { ok: true };
  };
}

// ---------- location ----------

// Tokens of 3 chars or fewer ("US", "EU", "UK") match case-sensitively on word boundaries.
function tokenRegex(t) {
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (t.length <= 3) return new RegExp(`(^|[^A-Za-z])${esc}($|[^A-Za-z])`);
  return new RegExp(`(^|[^A-Za-z])${esc}($|[^A-Za-z])`, 'i');
}

const REMOTE_RE = /\b(remote|anywhere|worldwide|work from home|wfh|distributed)\b/i;

export function buildLocationFilter(cfg = {}) {
  // location.any: true keeps every job whatever its location or workplace (no location filtering).
  if (cfg.any === true) return () => ({ ok: true, match: 'any' });
  const cities = (cfg.cities || []).map(tokenRegex);
  const r = cfg.remote || {};
  const allowRemote = r.allow !== false;
  const allowed = (r.allowed_regions || []).map(tokenRegex);
  const blocked = (r.blocked_regions || []).map(tokenRegex);
  const unspecified = r.unspecified_region !== 'reject';
  const keepUnknown = cfg.keep_unknown_location === true;

  return (job) => {
    const loc = job.location || '';
    if (!loc.trim() && !job.workplace) return keepUnknown ? { ok: true } : { ok: false, reason: 'location_missing' };
    if (cities.some((re) => re.test(loc))) return { ok: true, match: 'city' };

    const isRemote = job.workplace === 'remote' || REMOTE_RE.test(loc);
    if (!isRemote) return { ok: false, reason: 'location' };
    if (!allowRemote) return { ok: false, reason: 'remote_disabled' };
    if (allowed.some((re) => re.test(loc))) return { ok: true, match: 'remote_region' };
    if (blocked.some((re) => re.test(loc))) return { ok: false, reason: 'remote_region' };
    return unspecified ? { ok: true, match: 'remote_any' } : { ok: false, reason: 'remote_region' };
  };
}

// ---------- salary ----------

/** Annual salary in lakhs of INR (LPA), using the max of the range. null if unknown. */
export function toLpa(salary, fx = {}) {
  if (!salary) return null;
  const rate = salary.currency === 'INR' ? 1 : fx[salary.currency];
  if (!rate) return null;
  const top = salary.max ?? salary.min;
  // Nobody pays 3k USD, EUR or GBP a year: the site shortened or mislabelled the figure, so the salary is unknown.
  if (!(top > 0) || (salary.currency !== 'INR' && top * rate < 5e5)) return null;
  return Math.round(((top * rate) / 1e5) * 10) / 10;
}

/**
 * Salaries scraped from Indian job boards (Job Sites: Indeed, Naukri) often carry a monthly figure labelled
 * yearly ("166k-198k INR" = 2 LPA). A full-time role under 3 LPA a year is implausible there, so such a
 * figure is read as monthly (x12). Other sources keep their value (an Internshala "2 LPA" is real).
 */
export function plausibleLpa(lpa, source = '') {
  if (lpa == null || !(lpa > 0)) return lpa;
  return String(source).startsWith('jobspy:') && lpa < 3 ? Math.round(lpa * 12 * 10) / 10 : lpa;
}

const FOREIGN_PAY = /[€£$]\s?\d|\d\s?[€£]|\b(USD|EUR|GBP)\b/;
/**
 * Indeed and Naukri label a foreign salary as INR ("78k-108k INR" on a job that pays EUR 6,500-9,000 a month). An INR
 * figure too small for a yearly salary, on a job whose text gives its pay in another currency, says nothing.
 */
export const mislabelled = (lpa, source, text) => String(source).startsWith('jobspy:') && lpa > 0 && lpa < 3 && FOREIGN_PAY.test(text || '');

export function buildSalaryFilter(cfg = {}) {
  const min = Number(cfg.min_lpa || 0);
  const fx = cfg.fx_to_inr || {};
  const keepMissing = cfg.keep_missing !== false;
  return (job) => {
    if (job.salary?.currency === 'INR' && mislabelled(toLpa(job.salary, fx), job.source, job.description)) job.salary = null;
    const lpa = plausibleLpa(toLpa(job.salary, fx), job.source);
    job.lpa = lpa;
    if (lpa === null) return keepMissing ? { ok: true } : { ok: false, reason: 'salary_missing' };
    return lpa >= min ? { ok: true } : { ok: false, reason: 'salary' };
  };
}

// ---------- posting age ----------

export function buildAgeFilter(maxDays) {
  if (!maxDays) return () => ({ ok: true });
  const cutoff = Date.now() - maxDays * 86400000;
  return (job) => {
    const t = Date.parse(job.postedAt || '');
    if (Number.isNaN(t)) return { ok: true };
    return t >= cutoff ? { ok: true } : { ok: false, reason: 'too_old' };
  };
}

// ---------- region (which pipeline file a job goes to) ----------

const INDIA_RE =
  /\b(india|pune|bengaluru|bangalore|mumbai|navi mumbai|thane|delhi|new delhi|ncr|hyderabad|chennai|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi|cochin|jaipur|indore|chandigarh|mohali|coimbatore|thiruvananthapuram|trivandrum|nagpur|bhubaneswar|vadodara|surat|lucknow|mysore|mysuru|visakhapatnam|maharashtra|karnataka|telangana|tamil nadu|haryana|kerala|gujarat)\b/i;
// Remote roles open to these can be done from India.
const FROM_INDIA_RE = /\b(apac|asia|asia[\s-]pacific|global|globally|worldwide|anywhere)\b/i;
// Sites that only list Indian jobs.
const INDIA_SOURCES = new Set(['internshala', 'jobspy:naukri']); // jobspy:<site> = a Job Sites result

/**
 * 'india' if the job is in India or is remote and open to India/APAC/Asia/global;
 * otherwise 'world' (rest of the world: US, Europe..., and remote roles that name no region).
 * A job listing several places goes to India when one of them is in India.
 */
export function regionOf(job) {
  const loc = job.location || '';
  if (INDIA_SOURCES.has(job.source) || INDIA_RE.test(loc)) return 'india';
  const remote = job.workplace === 'remote' || REMOTE_RE.test(loc);
  if (remote && FROM_INDIA_RE.test(loc)) return 'india';
  return 'world';
}
