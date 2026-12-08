// Provider registry. Each provider turns a company entry into normalized jobs:
//   { company, title, url, location, workplace, salary, postedAt, source }
// workplace: 'remote' | 'hybrid' | 'onsite' | null
// salary: { min, max, currency, period: 'year' } | null
//
// Adapted from the zero-auth ATS providers in career-ops (MIT, see NOTICE.md).

import { greenhouse, lever, ashby, workable } from './ats.mjs';
import * as workday from './workday.mjs';

export const PROVIDERS = { greenhouse, lever, ashby, workable, workday };

/** Pick the provider from an explicit `provider:` or from the careers URL. */
export function detectProvider(entry) {
  if (entry.provider && PROVIDERS[entry.provider]) return entry.provider;
  const u = entry.careers_url || '';
  if (/greenhouse\.io/.test(u)) return 'greenhouse';
  if (/lever\.co/.test(u)) return 'lever';
  if (/ashbyhq\.com/.test(u)) return 'ashby';
  if (/workable\.com/.test(u)) return 'workable';
  if (/myworkdayjobs\.com/.test(u)) return 'workday';
  return null;
}

/** First path segment of the careers URL, or an explicit `slug:`. */
export function slugOf(entry) {
  if (entry.slug) return entry.slug;
  const u = new URL(entry.careers_url);
  if (u.hostname === 'boards-api.greenhouse.io') return u.pathname.split('/')[3];
  return u.pathname.split('/').filter(Boolean)[0];
}

const INTERVAL_TO_YEAR = { hour: 2080, day: 260, week: 52, month: 12, year: 1 };

/** Annualize a salary given an interval label like '1 YEAR', 'per-month', 'hourly'. */
export function annualize(min, max, currency, interval) {
  const key = String(interval || 'year').toLowerCase();
  const unit = Object.keys(INTERVAL_TO_YEAR).find((k) => key.includes(k)) || 'year';
  const mult = INTERVAL_TO_YEAR[unit];
  const n = (v) => (typeof v === 'number' && v > 0 ? Math.round(v * mult) : null);
  const lo = n(min);
  const hi = n(max);
  if (lo === null && hi === null) return null;
  return { min: lo ?? hi, max: hi ?? lo, currency: (currency || 'USD').toUpperCase(), period: 'year' };
}

export function normWorkplace(v) {
  const s = String(v || '').toLowerCase().replace(/[^a-z]/g, '');
  if (s.includes('remote')) return 'remote';
  if (s.includes('hybrid')) return 'hybrid';
  if (s.includes('onsite') || s.includes('office')) return 'onsite';
  return null;
}
