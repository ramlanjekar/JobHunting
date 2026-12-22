// Applications page: one table, whatever has a next step first.
import { $, RPILL, VIEWS, daysAgo, esc, ext, fmtDay } from './core.js';
import { D, S, act } from './store.js';
import { dialog } from './dialogs.js';

const upcoming = (a) => !!a.next_date && a.next_date >= D.today;
// The soonest next step (an interview, a deadline) on top, then the latest applications.
const order = (a, b) => upcoming(b) - upcoming(a) || (upcoming(a) ? a.next_date.localeCompare(b.next_date) : 0) || String(b.date).localeCompare(String(a.date)) || Number(b.id) - Number(a.id);

VIEWS.apps = () => {
  const apps = D.apps.filter((a) => a.status !== 'SKIP' && (!S.appsRegion || a.region === S.appsRegion)).sort(order);
  const counts = D.states.map((s) => [s, apps.filter((a) => a.status === s).length]).filter(([, n]) => n);
  const next = (a) => {
    if (!a.next && !a.next_date) return '';
    const soon = upcoming(a) && daysAgo(a.next_date) >= -7;
    return `<span class="${soon ? 'pill hot' : ''}">${a.next_date ? fmtDay(a.next_date) : ''}</span> ${esc(a.next)}`;
  };
  const region = (v, l) => `<button data-v="${v}" class="${S.appsRegion === v ? 'on' : ''}">${l}</button>`;
  $('#v-apps').innerHTML = `
    <div class="ph"><div><div class="kicker">${counts.map(([s, n]) => `${esc(s)} ${n}`).join(' · ')}</div><h1>Applications</h1>
      <div class="sub">Every job you applied to. Change its status here; press Edit to add the next step (an interview time, a deadline) or notes.</div></div>
      <div class="acts"><div class="seg" data-seg="appsRegion">${region('', 'All')}${region('india', 'India')}${region('world', 'World')}</div>
      <button class="btn" data-a="add-app">+ Add manually</button></div></div>
    <div class="tablewrap"><table class="jobs"><thead><tr><th>Company</th><th>Role</th><th>Region</th><th>Status</th><th>Applied</th><th>Next step</th><th>Notes</th><th></th></tr></thead><tbody>${apps.map((a) => `<tr>
      <td>${a.url ? `<a class="co" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.company)}${ext}</a>` : `<b>${esc(a.company)}</b>`}</td><td>${esc(a.role)}</td><td>${RPILL(a.region)}</td>
      <td><select class="sel" data-app-status="${a.id}">${[...new Set([a.status, ...D.states.filter((s) => s !== 'SKIP')])].map((s) => `<option ${s === a.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></td>
      <td class="mono">${fmtDay(a.date)}</td><td>${next(a)}</td><td class="why" style="max-width:260px">${esc(a.notes)}</td><td><button class="btn sm ghost" data-app="${a.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No applications yet.</td></tr>'}</tbody></table></div>`;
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
