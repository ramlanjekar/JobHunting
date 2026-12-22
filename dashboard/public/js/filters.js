// Filters page: your search rules (search.yml) and the preferences soft filtering reads.
import { $, VIEWS, esc } from './core.js';
import { D, S } from './store.js';
import { preserve } from './render.js';

const chipEditor = (key, neg) => `<div class="chips">${S.draftSearch[key].map((c, i) => `<span class="chip ${neg ? 'neg' : ''}">${esc(c)} <x data-chip-del="${key}:${i}">×</x></span>`).join('')}<input class="chipin" data-chip-add="${key}" placeholder="+ add, Enter"></div>`;

VIEWS.filters = () => {
  S.draftSearch ||= structuredClone(D.search);
  const s = S.draftSearch;
  const tog = (k, l) => `<span class="toggle ${s[k] ? 'on' : ''}" data-st="${k}"><i></i>${l}</span>`;
  $('#v-filters').innerHTML = `
    <div class="ph"><div><h1>Filters</h1>
      <div class="sub"><b>Hard filters</b> decide which jobs you see. Saving these rules rebuilds your lists at once, and the next scan saves only jobs that pass them. <b>Soft filtering</b> then scores what is left; it never removes a job.</div></div>
      <div class="acts"><span class="note" id="dirtyNote">${S.searchDirty ? 'Unsaved changes' : ''}</span><button class="btn" data-fa="discard">Discard changes</button><button class="btn primary" data-fa="save">Save filters</button></div></div>
    <div class="card"><div class="card-h"><h3>Your search rules</h3><span class="mono muted">hard filters, both regions</span></div>
      <div class="card-b" style="display:flex;flex-direction:column;gap:18px">
        <div class="note">A rejected job is not saved. If you loosen a rule, the jobs it rejected come back with the next scan that finds them. The other hard filters (description, fake and closed postings) are switches behind the Filters button on the job lists.</div>
        <div class="field"><label>Title must contain one of</label>${chipEditor('titlePositive')}</div>
        <div class="field"><label>Title must not contain</label>${chipEditor('titleNegative', true)}</div>
        <div class="field"><label>Title must not name (unless it also names a word below)</label>${chipEditor('titleDrop', true)}</div>
        <div class="field"><label>...always kept when the title names</label>${chipEditor('titleKeepIf')}</div>
        <div class="field"><label>Cities (any work mode)</label>${chipEditor('cities')}</div>
        <div class="formgrid">
          <div class="field"><label>Salary floor (LPA)</label><input data-sf="minLpa" type="number" value="${esc(s.minLpa)}"></div>
          <div class="field"><label>Max posting age (days)</label><input data-sf="maxAgeDays" type="number" value="${esc(s.maxAgeDays)}"></div>
        </div>
        <div style="display:flex;gap:22px;flex-wrap:wrap">${tog('remoteAllow', 'Allow remote')}${tog('keepMissingSalary', 'Keep jobs with no salary')}${tog('unspecifiedKeep', 'Keep remote with no region')}${tog('keepUnknownLocation', 'Keep jobs with no location')}</div>
        <div class="field"><label>Remote: allowed regions</label>${chipEditor('allowedRegions')}</div>
        <div class="field"><label>Remote: blocked regions</label>${chipEditor('blockedRegions', true)}</div>
      </div></div>
    ${softPanel()}`;
};
function softPanel() {
  const sf = D.profileInfo?.softFilters;
  const body = !D.profileInfo ? '<span class="muted">No profile yet.</span>'
    : !sf.exists ? `<div class="note">No <span class="mono">${esc(sf.file)}</span> yet. Copy <span class="mono">profiles/example/soft-filters.yml</span> there and edit it.</div>`
    : `${sf.errors.length ? `<div class="note" style="color:var(--bad)">${sf.errors.map(esc).join('<br>')}</div>` : ''}
      <div class="tablewrap"><table class="jobs softrules"><thead><tr><th>Id</th><th>Rule</th><th>If the posting doesn’t say</th></tr></thead><tbody>${sf.rules.map((r) => `<tr><td class="mono">${esc(r.id)}</td><td>${esc(r.rule)}</td><td><span class="pill line">${esc(r.if_not_mentioned)}</span></td></tr>`).join('') || '<tr><td colspan="3" class="muted">No rules.</td></tr>'}</tbody></table></div>`;
  return `<div class="card" style="margin-top:18px"><div class="card-h"><h3>Your preferences (read by fit scoring)</h3><span class="mono muted">read-only here</span></div>
    <div class="card-b" style="display:flex;flex-direction:column;gap:12px"><div class="note"><span>When you press <b>Apply soft filtering</b> on a job list, Claude scores each job on three dimensions, 0-100 each: technical (required skills), experience (similar work done) and discrepancy (years, seniority, degree, visa, location, joining date, salary and these preferences; 100 = none). Code combines them into the 0-100 fit score with the weights in <span class="mono">config/scoring.yml</span>; a clear conflict with a preference caps the discrepancy at 10, which sinks the score. Nothing is dropped automatically: sort by fit and pick. Edit the rules in <span class="mono">${esc(sf?.file || 'soft-filters.yml')}</span>.</span></div>${body}</div></div>`;
}
export function showDirty() { const n = $('#dirtyNote'); if (n) n.textContent = S.searchDirty ? 'Unsaved changes' : ''; }
export function filtersChanged(structural) {
  S.searchDirty = true;
  if (structural) preserve(() => VIEWS.filters()); else showDirty();
}
