// Filters page: list rules, search rules, soft filters and the live preview.
import { $, RPILL, VIEWS, esc } from './core.js';
import { D, S, api } from './store.js';
import { preserve } from './render.js';
import { advKeys } from './jobs.js';

function ensureDrafts() {
  if (!S.draftLists) S.draftLists = structuredClone(D.lists);
  if (!S.draftSearch) S.draftSearch = structuredClone(D.search);
}
export const nodeAt = (r, kind, path) => path.reduce((g, i) => g.rules[i], S.draftLists[r][kind]);

function groupHtml(r, kind, g, path, nested = false) {
  const word = g.join === 'any' ? 'or' : 'and';
  const rows = g.rules.map((x, i) => {
    const p = [...path, i].join('.');
    const lead = `<span class="j">${i === 0 ? (nested ? '(' : 'if') : word}</span>`;
    if (x.rules) return `<div class="rrow nested">${lead}<div class="group" style="padding:6px 0 6px 10px">${groupHtml(r, kind, x, [...path, i], true)}</div></div>`;
    const f = D.fields[x.field];
    const ops = D.ops[f.type];
    const val = f.type === 'enum' ? `<select data-f="value" data-p="${p}" data-r="${r}" data-kind="${kind}">${f.values.map((v) => `<option ${v === x.value ? 'selected' : ''}>${v}</option>`).join('')}</select>`
      : `<input data-f="value" data-p="${p}" data-r="${r}" data-kind="${kind}" value="${esc(x.value)}" ${f.type === 'number' ? 'type="number"' : 'placeholder="value (a|b = either)"'}>`;
    return `<div class="rrow">${lead}<select data-f="field" data-p="${p}" data-r="${r}" data-kind="${kind}">${Object.entries(D.fields).map(([k, v]) => `<option value="${k}" ${k === x.field ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      <select data-f="op" data-p="${p}" data-r="${r}" data-kind="${kind}">${Object.entries(ops).map(([k, v]) => `<option value="${k}" ${k === x.op ? 'selected' : ''}>${v}</option>`).join('')}</select>${val}
      <button class="iconbtn" data-fa="del" data-p="${p}" data-r="${r}" data-kind="${kind}" title="Remove">×</button></div>`;
  }).join('');
  const P = path.join('.');
  return `<div style="display:flex;gap:8px;align-items:center;margin-bottom:4px"><select class="joinsel" data-f="join" data-p="${P}" data-r="${r}" data-kind="${kind}"><option value="all" ${g.join === 'all' ? 'selected' : ''}>MATCH ALL</option><option value="any" ${g.join === 'any' ? 'selected' : ''}>MATCH ANY</option></select><span class="note">${nested ? 'group' : g.rules.length ? '' : 'no rules'}</span></div>
    ${rows}<div style="display:flex;gap:6px"><button class="btn sm ghost" data-fa="add-rule" data-p="${P}" data-r="${r}" data-kind="${kind}">+ Rule</button>${nested ? '' : `<button class="btn sm ghost" data-fa="add-group" data-p="${P}" data-r="${r}" data-kind="${kind}">+ Group</button>`}</div>`;
}

const chipEditor = (key, neg) => `<div class="chips">${S.draftSearch[key].map((c, i) => `<span class="chip ${neg ? 'neg' : ''}">${esc(c)} <x data-chip-del="${key}:${i}">×</x></span>`).join('')}<input class="chipin" data-chip-add="${key}" placeholder="+ add, Enter"></div>`;

VIEWS.filters = () => {
  ensureDrafts();
  const s = S.draftSearch;
  const card = (r) => `<div class="card"><div class="card-h">${RPILL(r)}<h3>${r === 'india' ? 'India' : 'Rest of world'}</h3><div class="r"><span class="mono muted" id="pv-${r}"></span></div></div>
    <div class="card-b" style="display:flex;flex-direction:column;gap:14px">
      <div class="kicker" style="margin:0">Basic filter · decides the Basic list</div><div class="rb">${groupHtml(r, 'basic', S.draftLists[r].basic, [])}</div>
      <div class="kicker" style="margin:0">Advanced filter · applied on top of basic. Description rules apply to both lists${(D.filtersOff || []).filter((k) => advKeys().includes(k)).length ? ` (${(D.filtersOff || []).filter((k) => advKeys().includes(k)).length} off)` : ''} · <a href="#" data-view-link="jobs" data-region="${r}">switch them on the ${r === 'india' ? 'India' : 'World'} page</a></div><div class="rb ${S.draftLists[r].advanced.rules.length ? '' : 'draft'}">${groupHtml(r, 'advanced', S.draftLists[r].advanced, [])}
      ${S.draftLists[r].advanced.rules.length ? '' : '<div class="note">Not defined yet: the Advanced list stays empty. Fit score works once Claude scores jobs.</div>'}</div>
    </div></div>`;
  const tog = (k, l) => `<span class="toggle ${s[k] ? 'on' : ''}" data-st="${k}"><i></i>${l}</span>`;
  $('#v-filters').innerHTML = `
    <div class="ph"><div><div class="kicker">config/lists.yml · config/search.yml</div><h1>Filters</h1>
      <div class="sub">Three layers. The <b>scan filters</b> decide whether a job is kept at all (they apply on the next scan). The <b>basic</b> rule puts a kept job in its region’s Basic list. The <b>advanced</b> rule picks the short list from that.</div></div>
      <div class="acts"><span class="note" id="dirtyNote">${S.listsDirty || S.searchDirty ? 'Unsaved changes' : ''}</span><button class="btn" data-fa="discard">Discard changes</button><button class="btn primary" data-fa="save">Save filters</button></div></div>
    <div class="fcols">${card('india')}${card('world')}</div>
    <div class="card" style="margin-top:18px"><div class="card-h"><h3>Scan filters</h3><span class="mono muted">search.yml · title: what the scan stores · the rest: hard filters, applied to every stored job</span></div>
      <div class="card-b" style="display:flex;flex-direction:column;gap:18px">
        <div class="note">The scan stores every job whose title passes. Location, salary and posting age below are hard filters: saving them rebuilds your lists at once, old jobs included. Switch any hard filter off on a Jobs page.</div>
        <div class="field"><label>Title must contain one of</label>${chipEditor('titlePositive')}</div>
        <div class="field"><label>Title must not contain</label>${chipEditor('titleNegative', true)}</div>
        <div class="field"><label>Cities (any work mode)</label>${chipEditor('cities')}</div>
        <div class="formgrid">
          <div class="field"><label>Salary floor (LPA)</label><input data-sf="minLpa" type="number" value="${esc(s.minLpa)}"></div>
          <div class="field"><label>Max posting age (days)</label><input data-sf="maxAgeDays" type="number" value="${esc(s.maxAgeDays)}"></div>
          <div class="field"><label>Concurrency</label><input data-sf="concurrency" type="number" value="${esc(s.concurrency)}"></div>
        </div>
        <div style="display:flex;gap:22px;flex-wrap:wrap">${tog('remoteAllow', 'Allow remote')}${tog('keepMissingSalary', 'Keep jobs with no salary')}${tog('unspecifiedKeep', 'Keep remote with no region')}${tog('keepUnknownLocation', 'Keep jobs with no location')}</div>
        <div class="field"><label>Remote: allowed regions</label>${chipEditor('allowedRegions')}</div>
        <div class="field"><label>Remote: blocked regions</label>${chipEditor('blockedRegions', true)}</div>
      </div></div>
    ${softPanel()}`;
  updatePreviewCounts();
  schedulePreview();
};
function softPanel() {
  const sf = D.profileInfo?.softFilters;
  const body = !D.profileInfo ? '<span class="muted">No profile yet.</span>'
    : !sf.exists ? `<div class="note">No <span class="mono">${esc(sf.file)}</span> yet. Copy <span class="mono">profiles/example/soft-filters.yml</span> there and edit it.</div>`
    : `${sf.errors.length ? `<div class="note" style="color:var(--bad)">${sf.errors.map(esc).join('<br>')}</div>` : ''}
      <div class="tablewrap"><table class="jobs softrules"><thead><tr><th>Id</th><th>Rule</th><th>If the posting doesn’t say</th></tr></thead><tbody>${sf.rules.map((r) => `<tr><td class="mono">${esc(r.id)}</td><td>${esc(r.rule)}</td><td><span class="pill line">${esc(r.if_not_mentioned)}</span></td></tr>`).join('') || '<tr><td colspan="3" class="muted">No rules.</td></tr>'}</tbody></table></div>`;
  return `<div class="card" style="margin-top:18px"><div class="card-h"><h3>Your preferences (read by fit scoring)</h3><span class="mono muted">${esc(sf?.file || '')} · read-only here</span></div>
    <div class="card-b" style="display:flex;flex-direction:column;gap:12px"><div class="note"><span>When you press <b>Apply soft filtering</b> on a job list, Claude scores each job on three dimensions, 0-100 each: technical (required skills), experience (similar work done) and discrepancy (years, seniority, degree, visa, location, joining date, salary and these preferences; 100 = none). Code combines them into the 0-100 fit score with the weights in <span class="mono">config/scoring.yml</span>; a clear conflict with a preference caps the discrepancy at 10, which sinks the score. Nothing is dropped automatically: sort by fit and pick. Edit the rules in that file.</span></div>${body}</div></div>`;
}
export function updatePreviewCounts() {
  if (S.view !== 'filters') return;
  for (const r of ['india', 'world']) {
    const el = $('#pv-' + r);
    const p = S.preview?.[r];
    if (el) el.textContent = p ? `${p.total} found → ${p.basic} basic → ${p.advanced} advanced` : '…';
  }
  const dn = $('#dirtyNote'); if (dn) dn.textContent = S.listsDirty || S.searchDirty ? 'Unsaved changes' : '';
}
let pvT = null;
function schedulePreview() {
  clearTimeout(pvT);
  pvT = setTimeout(async () => { try { S.preview = await api('/api/lists/preview', S.draftLists); updatePreviewCounts(); } catch {} }, 350);
}
export function filtersChanged(structural, which = 'lists') {
  if (which === 'lists') S.listsDirty = true; else S.searchDirty = true;
  if (structural) preserve(() => VIEWS.filters()); else { updatePreviewCounts(); if (which === 'lists') schedulePreview(); }
}
