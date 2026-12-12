// Applications page.
import { $, RPILL, VIEWS, daysAgo, esc, ext, fmtDay } from './core.js';
import { D, S, act } from './store.js';
import { BOARD } from './derive.js';
import { dialog } from './dialogs.js';

VIEWS.apps = () => {
  const apps = D.apps.filter((a) => !S.appsRegion || a.region === S.appsRegion);
  const card = (a, col) => {
    const soon = a.next_date && a.next_date >= D.today && daysAgo(a.next_date) >= -7;
    return `<div class="ac" draggable="true" data-app="${a.id}" style="--c:${col}"><div class="h">${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.company)}</a>` : `<b>${esc(a.company)}</b>`}${RPILL(a.region)}</div><div class="role">${esc(a.role)}</div>
      ${a.next ? `<div class="next ${soon ? 'hot' : ''}">${esc(a.next)}${a.next_date ? ` · ${fmtDay(a.next_date)}` : ''}</div>` : ''}
      <div class="meta"><span>applied ${fmtDay(a.date)}</span><span>${daysAgo(a.updated || a.date)}d</span></div></div>`;
  };
  const list = (title, st, pill) => {
    const xs = apps.filter((a) => a.status === st);
    return `<div class="card"><div class="card-h"><h3>${title}</h3><span class="pill ${pill}">${xs.length}</span></div>${xs.map((a) => `<div class="row" data-app="${a.id}" style="cursor:pointer"><b>${esc(a.company)}</b><span class="rr">${esc(a.role)}</span>${st === 'Evaluated' && a.pipelineId ? `<button class="btn sm" data-apply-job="${a.pipelineId}" style="margin-left:auto">Apply</button>` : `<span class="mono">${fmtDay(a.updated || a.date)}</span>`}</div>`).join('') || '<div class="row muted">None</div>'}</div>`;
  };
  $('#v-apps').innerHTML = `
    <div class="ph"><div><div class="kicker">data/applications.tsv · profile ${esc(D.profile || '—')}</div><h1>Applications</h1>
      <div class="sub">Every job you applied to, by status. Drag a card to another column to change its status; click it to add the next step (an interview time, a deadline) or notes.</div></div>
      <div class="acts"><div class="seg" data-seg="appsView"><button data-v="board" class="${S.appsView === 'board' ? 'on' : ''}">Board</button><button data-v="table" class="${S.appsView === 'table' ? 'on' : ''}">Table</button></div>
      <div class="seg" data-seg="appsRegion"><button data-v="" class="${!S.appsRegion ? 'on' : ''}">All</button><button data-v="india" class="${S.appsRegion === 'india' ? 'on' : ''}">India</button><button data-v="world" class="${S.appsRegion === 'world' ? 'on' : ''}">World</button></div>
      <button class="btn" data-a="add-app">+ Add manually</button></div></div>
    ${S.appsView === 'board' ? `<div class="board">${BOARD.map(([s, col]) => { const xs = apps.filter((a) => a.status === s); return `<div class="col" data-col-status="${s}"><div class="col-h"><i style="background:${col}"></i><b>${s}</b><span class="n">${xs.length}</span></div>${xs.map((a) => card(a, col)).join('') || '<div class="note" style="padding:10px;justify-content:center;border:1px dashed var(--rule);border-radius:6px">Nothing yet</div>'}</div>`; }).join('')}</div>`
      : `<div class="tablewrap"><table class="jobs"><thead><tr><th>Company</th><th>Role</th><th>Region</th><th>Status</th><th>Applied</th><th>Next step</th><th>Notes</th><th></th></tr></thead><tbody>${apps.filter((a) => a.status !== 'SKIP').map((a) => `<tr><td>${a.url ? `<a class="co" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.company)}${ext}</a>` : esc(a.company)}</td><td>${esc(a.role)}</td><td>${RPILL(a.region)}</td>
        <td><select class="sel" data-app-status="${a.id}">${D.states.filter((s) => s !== 'SKIP').map((s) => `<option ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td class="mono">${fmtDay(a.date)}</td><td>${esc(a.next)}${a.next_date ? ` <span class="mono muted">${fmtDay(a.next_date)}</span>` : ''}</td><td class="why" style="max-width:260px">${esc(a.notes)}</td><td><button class="btn sm ghost" data-app="${a.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No applications yet.</td></tr>'}</tbody></table></div>`}
    <div class="closed" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr))">${list('Evaluated', 'Evaluated', 'line')}${list('Soft filter failed', 'SoftFailed', 'softf')}${list('Rejected', 'Rejected', 'bad')}${list('Discarded', 'Discarded', 'line')}</div>`;
};

export function appDialog(id) {
  const a = D.apps.find((x) => x.id === String(id));
  if (!a) return;
  dialog({
    kicker: `application #${a.id} · applied ${fmtDay(a.date)}`, title: `${esc(a.company)}`,
    body: `<div class="muted" style="margin-top:-8px">${esc(a.role)}${a.url ? ` · <a href="${esc(a.url)}" target="_blank" rel="noopener">posting ↗</a>` : ''}</div>
      <div class="dlg-form">
        <div class="field"><label>Status</label><select id="adStatus">${D.states.map((s) => `<option ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="field"><label>Next step date</label><input type="date" id="adDate" value="${esc(a.next_date)}"></div>
        <div class="field full"><label>Next step</label><input id="adNext" value="${esc(a.next)}" placeholder="e.g. Round 2 · 15:00 with hiring manager"></div>
        <div class="field full"><label>Notes</label><textarea rows="4" id="adNotes">${esc(a.notes)}</textarea></div>
      </div>`,
    actions: [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', onClick: (m) => act('/api/apps/update', { id: a.id, status: $('#adStatus', m).value, next: $('#adNext', m).value, next_date: $('#adDate', m).value, notes: $('#adNotes', m).value }, 'Saved') }],
  });
}
export function addAppDialog() {
  dialog({
    kicker: `profile ${esc(D.profile)}`, title: 'Add an application',
    body: `<div class="dlg-form"><div class="field"><label>Company *</label><input id="naCo"></div><div class="field"><label>Role *</label><input id="naRole"></div>
      <div class="field full"><label>Posting URL</label><input id="naUrl" placeholder="https://"></div><div class="field"><label>Location</label><input id="naLoc"></div>
      <div class="field"><label>Status</label><select id="naSt">${D.states.filter((s) => s !== 'SKIP').map((s) => `<option ${s === 'Applied' ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field full"><label>Note</label><input id="naNote"></div></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Add', cls: 'primary', onClick: async (m) => (await act('/api/apps/add', { company: $('#naCo', m).value.trim(), role: $('#naRole', m).value.trim(), url: $('#naUrl', m).value.trim(), location: $('#naLoc', m).value.trim(), status: $('#naSt', m).value, note: $('#naNote', m).value.trim() }, 'Added')) ? undefined : false }],
  });
}
