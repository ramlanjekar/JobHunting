// Dashboard data (D), UI state (S), the API calls and the live-update stream.
import { $ } from './core.js';
import { render } from './render.js';
import { renderScoring, rowsFor } from './jobs.js';

export let D = null;
export const S = {
  view: 'jobs', region: 'india', list: 'jobs', picked: new Set(), q: '', wp: '', src: '', sort: 'fit', newOnly: false,
  appsRegion: '', actFilter: '', busy: {}, scanLines: null,
  draftSearch: null, searchDirty: false,
  scanOpts: { source: 'all', region: '', company: '', dryRun: false, why: false }, editCand: null, editAns: null, cvOutput: null,
  drawerJob: null,
  hardDraft: null, // hard filters switched off on the Jobs page but not yet applied (Refresh list)
  hardOpen: false, // the filter switches are folded away until "Filters" is pressed
};

export async function api(path, body) {
  const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
export async function act(path, body, okMsg) {
  try { const r = await api(path, body); if (okMsg) toast(okMsg); await load(); return r; } catch (e) { toast(e.message, true); return null; }
}
export function toast(msg, err) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.style.opacity = 1;
  clearTimeout(t._h); t._h = setTimeout(() => (t.style.opacity = 0), err ? 5000 : 2200);
}

export async function load() {
  // The server leaves the job list out when the one here is still current.
  const next = await api(`/api/bootstrap?have=${D?.jobsVersion || ''}`);
  D = { ...next, jobs: next.jobs || D.jobs };
  render();
}
let loadT = null;
const reload = () => { clearTimeout(loadT); loadT = setTimeout(() => load().catch(() => {}), 250); };

export function connectEvents() {
  const es = new EventSource('/api/events');
  ['changed', 'queue', 'activity', 'scan'].forEach((t) => es.addEventListener(t, reload));
  es.addEventListener('score', (e) => {
    if (!D) return;
    D.scoring = JSON.parse(e.data);
    if (S.view === 'jobs') renderScoring(rowsFor());
    if (D.scoring.phase === 'scoring') reload(); // new scores show as each batch lands
  });
  es.addEventListener('scanline', (e) => {
    const { line } = JSON.parse(e.data);
    if (!S.scanLines) S.scanLines = [];
    S.scanLines.push(line);
    const pre = $('#scanLog');
    if (pre) { pre.textContent = S.scanLines.slice(-300).join('\n'); pre.scrollTop = pre.scrollHeight; }
  });
  es.onopen = () => { $('#liveServer').innerHTML = '<span class="pulse"></span>Dashboard connected'; };
  es.onerror = () => { $('#liveServer').innerHTML = '<span class="pulse" style="background:var(--warn)"></span>Reconnecting…'; };
}
