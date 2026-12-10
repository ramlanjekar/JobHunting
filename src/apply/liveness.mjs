// Is a posting still open? One plain request before the browser opens it. About 1 posting in 6 has
// closed by the time it is applied to; this answers in under a second on the vendors below, each by the
// sign the site itself gives. Only a clear sign counts as closed; anything else (a block, a 429, a
// timeout, another vendor) is 'unclear' and the application goes on.
//
// Ported from AIHawk's src/aihawk/liveness.py (MIT, see NOTICE.md), with career-ops' Workday note:
// a direct /apply link can 404 while the posting is live, so /apply is stripped before asking.
import { detect } from './platforms/index.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT = 8000;
const GREENHOUSE_BOARDS = ['boards.greenhouse.io', 'job-boards.greenhouse.io'];

const titleOf = (t) => (t.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();

export function workdayApi(url) {
  const u = new URL(url);
  const host = u.hostname.toLowerCase();
  if (!host.endsWith('.myworkdayjobs.com')) return '';
  const m = u.pathname.replace(/\/(apply|applyManually)\/?$/, '').match(/^\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)\/job\/(.+)$/);
  return m ? `https://${host}/wday/cxs/${host.split('.')[0]}/${m[1]}/job/${m[2]}` : '';
}

export function greenhouseApi(url) {
  const u = new URL(url);
  const m = u.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/);
  return m && GREENHOUSE_BOARDS.includes(u.hostname.toLowerCase()) ? `https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}` : '';
}

/** 'open' | 'closed' | 'unclear' for one answer. */
export function classify(check, status, finalUrl, text = '') {
  const final = finalUrl.split('#')[0];
  const fu = new URL(final);
  const p = fu.pathname.replace(/\/$/, '');
  switch (check) {
    case 'lever': return status === 404 ? 'closed' : status === 200 ? 'open' : 'unclear';
    case 'ashby': return status === 404 ? (titleOf(text) === 'Jobs' ? 'closed' : 'unclear') : status === 200 ? 'open' : 'unclear';
    case 'greenhouse': return final.includes('error=true') ? 'closed' : status === 200 && !text.includes('page_title') ? 'open' : 'unclear';
    case 'greenhouse_api': return status === 404 ? 'closed' : status === 200 ? 'open' : 'unclear';
    case 'workable': return fu.hostname === 'apply.workable.com' && p === '/oops' ? 'closed' : status === 200 ? 'open' : 'unclear';
    case 'paylocity': return /\/recruiting\/jobs\/jobnotfound/i.test(final) ? 'closed' : status === 200 ? 'open' : 'unclear';
    case 'workday': {
      if (status === 200 && text.includes('jobPostingInfo')) return 'open';
      let code = '';
      try { code = String(JSON.parse(text).errorCode || ''); } catch { /* not JSON */ }
      return status === 403 && code === 'S22' ? 'closed' : 'unclear';
    }
    default: return 'unclear';
  }
}

/** The one request to make, or null for a vendor with no sure sign. */
export function plan(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const { id } = detect(url);
  if (id === 'workday') { const api = workdayApi(url); return api ? ['workday', api] : null; }
  if (['lever', 'ashby', 'greenhouse', 'workable', 'paylocity'].includes(id)) return [id, url];
  return null;
}

async function ask(check, target, fetchFn) {
  const r = await fetchFn(target, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.5', 'Accept-Language': 'en-US,en;q=0.9' } });
  const text = (await r.text()).slice(0, 20000);
  return classify(check, r.status, r.url || target, text);
}

/** 'open' | 'closed' | 'unclear'. Never throws. */
export async function liveness(url, { fetchFn = fetch } = {}) {
  try {
    const made = plan(url);
    if (!made) return 'unclear';
    let v = await ask(made[0], made[1], fetchFn);
    const api = made[0] === 'greenhouse' && v === 'unclear' ? greenhouseApi(url) : '';
    if (api) v = await ask('greenhouse_api', api, fetchFn);
    return v;
  } catch {
    return 'unclear';
  }
}
