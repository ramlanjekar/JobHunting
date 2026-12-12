// Every DOM event handler for the page, plus global search.
import { $, $$, RPILL, VIEWS, esc, plural } from './core.js';
import { D, S, act, load, toast } from './store.js';
import { jobPill, myQueue, selectable } from './derive.js';
import { preserve, render, show } from './render.js';
import { exportCsv, hardDraft, refreshHard, rowsFor, startScoring, syncBulk } from './jobs.js';
import { closeAll, closeMenus, confirmApply, renderDrawer } from './dialogs.js';
import { confirmQueued, queueAction } from './queue.js';
import { addAppDialog, appDialog } from './apps.js';
import { filtersChanged, nodeAt } from './filters.js';
import { addCompanyDialog } from './scan.js';
import { newProfileDialog } from './profile.js';
import { addRef, openChat, renderChat, sendChat } from './chat.js';

const NEXT = Symbol('not handled'); // a click section returns this when the click is not one of its own

function clickChrome(t) {
  if (!t.closest('.menu') && !t.closest('#profileSw') && !t.closest('#colBtn') && !t.closest('#refBtn') && !t.closest('.gsearch')) closeMenus();
  if (t.closest('#profileSw') && !t.closest('.menu')) {
    const m = $('#profileMenu');
    m.innerHTML = D.profiles.map((p) => `<button data-profile="${esc(p)}">${p === D.profile ? '● ' : '○ '}${esc(p)}</button>`).join('') + '<hr><button data-pa="new">+ New profile…</button>';
    return m.classList.toggle('on');
  }
  const pb = t.closest('[data-profile]');
  if (pb) { closeMenus(); S.picked.clear(); return act('/api/profile/select', { name: pb.dataset.profile }, `Profile ${pb.dataset.profile}`); }
  if (t.closest('#colBtn')) return $('#colMenu').classList.toggle('on');
  if (t.closest('#refBtn')) return $('#refMenu').classList.toggle('on');

  const nav = t.closest('[data-view],[data-view-link]');
  if (nav && !t.closest('.seg')) { closeAll(); return show(nav.dataset.view || nav.dataset.viewLink, nav.dataset.region); }
  if (t.closest('[data-close]') || t === $('#scrim')) return closeAll();

  // global search results
  const gr = t.closest('[data-gjob],[data-gapp]');
  if (gr) { closeMenus(); $('#gq').value = ''; if (gr.dataset.gjob) return renderDrawer(gr.dataset.gjob); show('apps'); return appDialog(gr.dataset.gapp); }

  // segmented controls bound to state
  const sg = t.closest('[data-seg] button');
  if (sg) { S[sg.parentElement.dataset.seg] = sg.dataset.v; return render(); }
  return NEXT;
}

function clickJobs(t) {
  const tab = t.closest('#listTabs .tab');
  if (tab) { S.list = tab.dataset.list; S.picked.clear(); return render(); }
  const wp = t.closest('#wpSeg button');
  if (wp) { S.wp = wp.dataset.wp; return render(); }
  if (t.closest('#newOnly')) { S.newOnly = !S.newOnly; return render(); }
  if (t.closest('#exportBtn')) return exportCsv();
  if (t.closest('#applyAllBtn')) return confirmApply(rowsFor().filter(selectable));
  if (t.closest('#scoreBtn')) return startScoring();
  const hc = t.closest('[data-hard]');
  if (hc) { const d = new Set(hardDraft()); d.has(hc.dataset.hard) ? d.delete(hc.dataset.hard) : d.add(hc.dataset.hard); S.hardDraft = d; return render(); }
  if (t.closest('#hardRefresh')) return refreshHard();
  const ll = t.closest('[data-list-link]');
  if (ll) { S.list = ll.dataset.listLink; S.picked.clear(); return render(); }
  if (t.closest('#hardDiscard')) { S.hardDraft = null; return render(); }
  if (t.closest('#scoreStop')) return act('/api/score/stop', {});
  const jb = t.closest('[data-job]');
  if (jb) return renderDrawer(jb.dataset.job);
  const rowAct = t.closest('[data-row]');
  if (rowAct) {
    const id = rowAct.closest('tr').dataset.id;
    const a = rowAct.dataset.row;
    if (a === 'apply') return confirmApply([D.jobs.find((j) => j.id === id)]);
    return act(`/api/jobs/${a}`, { ids: [id] }, a === 'skip' ? 'Skipped' : 'Restored');
  }
  const bk = t.closest('[data-bulk]');
  if (bk) return bulkAction(bk);
  if (t.closest('#bulkClear')) { S.picked.clear(); return render(); }
  const dj = t.closest('[data-dj]');
  if (dj) {
    const j = D.jobs.find((x) => x.id === S.drawerJob);
    const a = dj.dataset.dj;
    if (a === 'apply') { closeAll(); return confirmApply([j]); }
    if (a === 'claude') { closeAll(); return openChat({ type: 'job', id: j.id, label: `${j.company} · ${j.title}` }); }
    if (a === 'queue') return act('/api/queue/add', { ids: [j.id], confirm: false }, 'Added to queue (not confirmed)');
    return act(`/api/jobs/${a}`, { ids: [j.id] }, { skip: 'Skipped', unskip: 'Restored', evaluate: 'Marked Evaluated' }[a]);
  }
  const cp = t.closest('[data-copy]');
  if (cp) { navigator.clipboard?.writeText(cp.dataset.copy).then(() => toast(`Copied “${cp.dataset.copy}”`), () => toast(cp.dataset.copy)); return; }
  return NEXT;
}

async function bulkAction(bk) {
  const ids = [...S.picked];
  const a = bk.dataset.bulk;
  if (a === 'apply') return confirmApply(D.jobs.filter((j) => S.picked.has(j.id)));
  const r = a === 'queue' ? await act('/api/queue/add', { ids, confirm: false }, `Added ${plural(ids.length, 'job')} to the queue (not confirmed)`)
    : await act(`/api/jobs/${a}`, { ids }, a === 'skip' ? `Skipped ${ids.length}` : `Marked ${ids.length} Evaluated`);
  if (r) { S.picked.clear(); render(); }
}

function clickQueue(t) {
  const qb = t.closest('[data-q]');
  if (qb) return queueAction(qb.dataset.qid, qb.dataset.q);
  const qa = t.closest('[data-qa]');
  if (qa) {
    const a = qa.dataset.qa;
    if (a === 'pause') return act('/api/queue/pause', { paused: !D.queue.paused });
    if (a === 'clear') return act('/api/queue/clear', {});
    if (a === 'show-window') return act('/api/window/show', {});
    if (a === 'close-window') return confirm('Close the apply browser window? Forms still open in it are lost.') && act('/api/window/close', {}, 'Window closed');
    if (a === 'confirm-all') return confirmQueued(myQueue().filter((i) => i.state === 'queued' && !i.confirmed));
  }
  return NEXT;
}

function clickApps(t) {
  if (t.closest('[data-a="add-app"]')) return addAppDialog();
  const aj = t.closest('[data-apply-job]');
  if (aj) { const j = D.jobs.find((x) => x.id === aj.dataset.applyJob); return j && confirmApply([j]); }
  const ap = t.closest('[data-app]');
  if (ap && !t.closest('a')) return appDialog(ap.dataset.app);
  return NEXT;
}

function clickFilters(t) {
  const fa = t.closest('[data-fa]');
  if (fa) return filterAction(fa);
  const chd = t.closest('[data-chip-del]');
  if (chd) { const [k, i] = chd.dataset.chipDel.split(':'); S.draftSearch[k].splice(+i, 1); return filtersChanged(true, 'search'); }
  const stg = t.closest('[data-st]');
  if (stg) { S.draftSearch[stg.dataset.st] = !S.draftSearch[stg.dataset.st]; return filtersChanged(true, 'search'); }
  return NEXT;
}

async function filterAction(fa) {
  const a = fa.dataset.fa;
  if (a === 'save') {
    if (S.listsDirty) { if (!(await act('/api/lists', S.draftLists))) return; }
    if (S.searchDirty) { if (!(await act('/api/search', S.draftSearch))) return; }
    S.listsDirty = S.searchDirty = false; S.draftLists = S.draftSearch = null;
    toast('Filters saved'); return render();
  }
  if (a === 'discard') { S.listsDirty = S.searchDirty = false; S.draftLists = S.draftSearch = null; return render(); }
  const { r, kind } = fa.dataset;
  const path = fa.dataset.p === '' ? [] : fa.dataset.p.split('.').map(Number);
  if (a === 'del') { const parent = nodeAt(r, kind, path.slice(0, -1)); parent.rules.splice(path.at(-1), 1); if (path.length > 1 && !parent.rules.length) nodeAt(r, kind, path.slice(0, -2)).rules.splice(path.at(-2), 1); }
  if (a === 'add-rule') nodeAt(r, kind, path).rules.push({ field: 'location', op: 'contains', value: '' });
  if (a === 'add-group') nodeAt(r, kind, path).rules.push({ join: 'any', rules: [{ field: 'location', op: 'contains', value: '' }] });
  return filtersChanged(true);
}

function clickScan(t) {
  const so = t.closest('[data-so]');
  if (so) { S.scanOpts[so.dataset.so] = !S.scanOpts[so.dataset.so]; return render(); }
  const sa = t.closest('[data-sa]');
  if (sa) {
    const a = sa.dataset.sa;
    if (a === 'run') { S.scanLines = []; return act('/api/scan/run', S.scanOpts, 'Scan started'); }
    if (a === 'stop') return act('/api/scan/stop', {}, 'Stopping scan');
    if (a === 'add-company') return addCompanyDialog();
  }
  const srcT = t.closest('[data-src]');
  if (srcT) return act('/api/sources/toggle', { id: srcT.dataset.src, on: !srcT.classList.contains('on') });
  if (t.closest('#topScan')) return topScan();
  return NEXT;
}

async function topScan() {
  if (D.scan.running) return act('/api/scan/stop', {}, 'Stopping scan');
  S.scanLines = []; await act('/api/scan/run', { source: 'all' }, 'Scan started'); return show('scan');
}

const PROFILE_ACTIONS = new Set(['new', 'extract', 'cand-cancel', 'cand-save', 'ans-add', 'ans-edit', 'ans-cancel', 'ans-save', 'ans-del']);
function clickProfile(t) {
  const ec = t.closest('[data-edit-cand]');
  if (ec) { S.editCand = ec.dataset.editCand; if (S.view !== 'profile') show('profile'); else render(); $(`[data-k="cand-${S.editCand}"]`)?.focus(); return; }
  const pa = t.closest('[data-pa]');
  if (pa && PROFILE_ACTIONS.has(pa.dataset.pa)) return profileAction(pa);
  return NEXT;
}

async function profileAction(pa) {
  const a = pa.dataset.pa;
  const P = D.profileInfo;
  if (a === 'new') { closeMenus(); return newProfileDialog(); }
  if (a === 'extract') { pa.disabled = true; const r = await act('/api/cv/extract', {}); S.cvOutput = r?.output || null; return render(); }
  if (a === 'cand-cancel') { S.editCand = null; return render(); }
  if (a === 'cand-save') { const k = pa.dataset.key; const r = await act('/api/candidate', { key: k, value: $(`[data-k="cand-${k}"]`).value.trim() }, 'Saved'); if (r) { S.editCand = null; render(); } return; }
  if (a === 'ans-add') { const q = $('[data-k="na-q"]').value, v = $('[data-k="na-a"]').value; const r = await act('/api/answers/save', { phrases: q.split('|'), answer: v }, 'Answer saved'); if (r) { $('[data-k="na-q"]').value = ''; $('[data-k="na-a"]').value = ''; } return; }
  if (a === 'ans-edit') { S.editAns = +pa.dataset.i; return render(); }
  if (a === 'ans-cancel') { S.editAns = null; return render(); }
  if (a === 'ans-save') { const i = +pa.dataset.i; const r = await act('/api/answers/save', { phrases: $(`[data-k="ea-q-${i}"]`).value.split('|'), answer: $(`[data-k="ea-a-${i}"]`).value, old: P.answers[i].q }, 'Saved'); if (r) { S.editAns = null; render(); } return; }
  if (a === 'ans-del') { const i = +pa.dataset.i; if (confirm(`Delete the saved answer for “${P.answers[i].q.join(' | ')}”?`)) act('/api/answers/delete', { phrases: P.answers[i].q }, 'Deleted'); return; }
}

function clickChat(t) {
  if (t.closest('#chatToggle')) { S.chatOpen = !S.chatOpen; return renderChat(); }
  if (t.closest('#chatClose')) { S.chatOpen = false; return renderChat(); }
  if (t.closest('#chatSend')) return sendChat();
  const rf = t.closest('[data-ref]');
  if (rf) { addRef(JSON.parse(rf.dataset.ref)); closeMenus(); return renderChat(); }
  const ur = t.closest('[data-unref]');
  if (ur) { S.refs.splice(+ur.dataset.unref, 1); return renderChat(); }
  const sug = t.closest('[data-sug]');
  if (sug) { $('#chatInput').value = sug.dataset.sug; return $('#chatInput').focus(); }
  return NEXT;
}

// Sections run in this order; the first that handles the click ends it (menus close on every click first).
const CLICK_SECTIONS = [clickChrome, clickJobs, clickQueue, clickApps, clickFilters, clickScan, clickProfile, clickChat];
document.addEventListener('click', (e) => {
  for (const section of CLICK_SECTIONS) {
    const r = section(e.target);
    if (r !== NEXT) return r;
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.classList.contains('pick')) {
    const id = t.closest('tr').dataset.id;
    t.checked ? S.picked.add(id) : S.picked.delete(id);
    t.closest('tr').classList.toggle('picked', t.checked);
    return syncBulk();
  }
  if (t.id === 'all') { rowsFor().filter(selectable).forEach((j) => (t.checked ? S.picked.add(j.id) : S.picked.delete(j.id))); return render(); }
  if (t.id === 'srcSel') { S.src = t.value; return render(); }
  if (t.id === 'sortSel') { S.sort = t.value; return render(); }
  if (t.dataset.col) { S.cols[t.dataset.col] = t.checked ? 1 : 0; try { localStorage.setItem('jh.cols', JSON.stringify(S.cols)); } catch {} return render(); }
  if (t.dataset.appStatus) return act('/api/apps/status', { id: t.dataset.appStatus, status: t.value });
  if (t.dataset.f) {
    const path = t.dataset.p === '' ? [] : t.dataset.p.split('.').map(Number);
    const node = nodeAt(t.dataset.r, t.dataset.kind, path);
    if (t.dataset.f === 'join') { node.join = t.value; return filtersChanged(true); }
    if (t.dataset.f === 'field') { node.field = t.value; const f = D.fields[t.value]; node.op = Object.keys(D.ops[f.type])[0]; node.value = f.type === 'enum' ? f.values[0] : ''; return filtersChanged(true); }
    if (t.dataset.f === 'op') { node.op = t.value; return filtersChanged(false); }
    if (t.dataset.f === 'value') { node.value = t.value; return filtersChanged(false); }
  }
  if (t.dataset.sk) { S.scanOpts[t.dataset.sk] = t.value; return; }
  if (t.id === 'resumeFile' && t.files[0]) {
    const f = t.files[0];
    toast('Uploading résumé…');
    fetch('/api/resume', { method: 'POST', headers: { 'x-filename': f.name }, body: f }).then((r) => r.json()).then((j) => { if (j.error) toast(j.error, true); else { S.cvOutput = j.output; toast('Résumé replaced and text extracted'); } load(); });
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; return preserve(() => VIEWS.jobs()); }
  if (t.id === 'gq') return globalSearch(t.value);
  if (t.dataset.f === 'value') { const path = t.dataset.p.split('.').map(Number); nodeAt(t.dataset.r, t.dataset.kind, path).value = t.value; return filtersChanged(false); }
  if (t.dataset.sf) { S.draftSearch[t.dataset.sf] = t.value; return filtersChanged(false, 'search'); }
  if (t.dataset.sk) S.scanOpts[t.dataset.sk] = t.value;
});

document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (e.key === 'Escape') { closeAll(); closeMenus(); }
  if (e.key === 'Enter' && t.dataset.chipAdd) {
    e.preventDefault();
    const v = t.value.trim();
    if (v) { S.draftSearch[t.dataset.chipAdd].push(v); filtersChanged(true, 'search'); $(`[data-chip-add="${t.dataset.chipAdd}"]`)?.focus(); }
  }
  if (e.key === 'Enter' && t.id === 'chatInput' && !e.shiftKey) { e.preventDefault(); sendChat(); }
  if (e.key === '@' && t.id === 'chatInput') { setTimeout(() => $('#refMenu').classList.add('on'), 0); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openChat(); }
});

document.addEventListener('focusout', (e) => {
  if (e.target.id === 'jobNote' && S.drawerJob) {
    const j = D.jobs.find((x) => x.id === S.drawerJob);
    if (j && e.target.value.trim() !== j.note) act('/api/jobs/note', { id: j.id, text: e.target.value }, 'Note saved');
  }
});

// drag and drop on the applications board
document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.ac[data-app]'); if (c) e.dataTransfer.setData('text/plain', c.dataset.app); });
document.addEventListener('dragover', (e) => { const col = e.target.closest?.('[data-col-status]'); if (col) { e.preventDefault(); $$('.col.dragover').forEach((c) => c !== col && c.classList.remove('dragover')); col.classList.add('dragover'); } });
document.addEventListener('dragleave', (e) => { const col = e.target.closest?.('[data-col-status]'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('dragover'); });
document.addEventListener('drop', (e) => {
  const col = e.target.closest?.('[data-col-status]');
  if (!col) return;
  e.preventDefault();
  col.classList.remove('dragover');
  const id = e.dataTransfer.getData('text/plain');
  const a = D.apps.find((x) => x.id === id);
  if (a && a.status !== col.dataset.colStatus) act('/api/apps/status', { id, status: col.dataset.colStatus }, `${a.company} → ${col.dataset.colStatus}`);
});

function globalSearch(v) {
  const box = $('#gresults');
  const q = v.trim().toLowerCase();
  if (q.length < 2) return box.classList.remove('on');
  const jobs = D.jobs.filter((j) => `${j.company} ${j.title}`.toLowerCase().includes(q)).slice(0, 8);
  const apps = D.apps.filter((a) => `${a.company} ${a.role}`.toLowerCase().includes(q)).slice(0, 4);
  box.innerHTML = jobs.map((j) => `<button data-gjob="${j.id}">${RPILL(j.region)}<b>${esc(j.company)}</b> ${esc(j.title)}<span class="pill ${jobPill(j)[0]}" style="margin-left:auto">${esc(jobPill(j)[1])}</span></button>`).join('')
    + apps.map((a) => `<button data-gapp="${a.id}"><span class="pill ok">APP</span><b>${esc(a.company)}</b> ${esc(a.role)}<span class="mono muted" style="margin-left:auto">${esc(a.status)}</span></button>`).join('')
    || '<div class="note" style="padding:12px">No matches</div>';
  box.classList.add('on');
}
