// Every DOM event handler for the page, plus global search.
import { $, RPILL, VIEWS, esc } from './core.js';
import { D, S, act, load, toast } from './store.js';
import { jobPill, myQueue, pick, pickedRows, rowOf, selectable } from './derive.js';
import { groupRows, membersOf } from './group.js';
import { preserve, render, show } from './render.js';
import { exportCsv, hardDraft, refreshHard, rowsFor, startScoring, syncBulk } from './jobs.js';
import { closeAll, closeMenus, confirmApply, markApplied, postingsDialog, queueRows, renderDrawer, skipDialog } from './dialogs.js';
import { confirmQueued, queueAction } from './queue.js';
import { addAppDialog, appDialog } from './apps.js';
import { filtersChanged } from './filters.js';
import { addCompanyDialog } from './scan.js';
import { newProfileDialog } from './profile.js';

const NEXT = Symbol('not handled'); // a click section returns this when the click is not one of its own

function clickChrome(t) {
  if (!t.closest('.menu') && !t.closest('#profileSw') && !t.closest('.gsearch')) closeMenus();
  if (t.closest('#profileSw') && !t.closest('.menu')) {
    const m = $('#profileMenu');
    m.innerHTML = D.profiles.map((p) => `<button data-profile="${esc(p)}">${p === D.profile ? '● ' : '○ '}${esc(p)}</button>`).join('') + '<hr><button data-pa="new">+ New profile…</button>';
    return m.classList.toggle('on');
  }
  const pb = t.closest('[data-profile]');
  if (pb) { closeMenus(); S.picked.clear(); return act('/api/profile/select', { name: pb.dataset.profile }, `Profile ${pb.dataset.profile}`); }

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
  if (t.closest('#scoreBtn')) return startScoring();
  if (t.closest('#hardBtn')) { S.hardOpen = !S.hardOpen; return render(); }
  const hc = t.closest('[data-hard]');
  if (hc) { const d = new Set(hardDraft()); d.has(hc.dataset.hard) ? d.delete(hc.dataset.hard) : d.add(hc.dataset.hard); S.hardDraft = d; return render(); }
  if (t.closest('#hardRefresh')) return refreshHard();
  if (t.closest('#hardDiscard')) { S.hardDraft = null; return render(); }
  if (t.closest('#scoreStop')) return act('/api/score/stop', {});
  const ps = t.closest('[data-postings]');
  if (ps) return postingsDialog(rowOf(ps.dataset.postings));
  const po = t.closest('[data-posting]');
  if (po) { // one country's posting, picked in the postings dialog
    const j = D.jobs.find((x) => x.id === po.dataset.id);
    closeAll();
    return po.dataset.posting === 'apply' ? confirmApply([j]) : markApplied([j]);
  }
  const jb = t.closest('[data-job]');
  if (jb) return renderDrawer(jb.dataset.job);
  const rowAct = t.closest('[data-row]');
  if (rowAct) {
    const id = rowAct.closest('tr').dataset.id;
    const a = rowAct.dataset.row;
    if (a === 'apply') return confirmApply([rowOf(id)]);
    if (a === 'skip') return skipDialog([rowOf(id)]);
    return act('/api/jobs/unskip', { ids: membersOf(rowOf(id)).map((j) => j.id) }, 'Restored');
  }
  const bk = t.closest('[data-bulk]');
  if (bk) return bulkAction(bk);
  if (t.closest('#bulkClear')) { S.picked.clear(); return render(); }
  const dj = t.closest('[data-dj]');
  if (dj) {
    const j = D.jobs.find((x) => x.id === S.drawerJob);
    const row = rowOf(j.id);
    const a = dj.dataset.dj;
    if (a === 'apply') { closeAll(); return confirmApply([row]); }
    if (a === 'applied') { closeAll(); return markApplied([row]); }
    if (a === 'queue') { closeAll(); return queueRows([row]); }
    if (a === 'skip') { closeAll(); return skipDialog([row]); }
    return act('/api/jobs/unskip', { ids: membersOf(row).map((m) => m.id) }, 'Restored');
  }
  const cp = t.closest('[data-copy]');
  if (cp) { navigator.clipboard?.writeText(cp.dataset.copy).then(() => toast(`Copied “${cp.dataset.copy}”`), () => toast(cp.dataset.copy)); return; }
  return NEXT;
}

function bulkAction(bk) {
  const rows = pickedRows();
  const a = bk.dataset.bulk;
  if (a === 'apply') return confirmApply(rows);
  if (a === 'queue') return queueRows(rows);
  if (a === 'applied') return markApplied(rows);
  return skipDialog(rows);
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
  const ap = t.closest('[data-app]');
  if (ap && !t.closest('a')) return appDialog(ap.dataset.app);
  return NEXT;
}

function clickFilters(t) {
  const fa = t.closest('[data-fa]');
  if (fa) return filterAction(fa);
  const chd = t.closest('[data-chip-del]');
  if (chd) { const [k, i] = chd.dataset.chipDel.split(':'); S.draftSearch[k].splice(+i, 1); return filtersChanged(true); }
  const stg = t.closest('[data-st]');
  if (stg) { S.draftSearch[stg.dataset.st] = !S.draftSearch[stg.dataset.st]; return filtersChanged(true); }
  return NEXT;
}

async function filterAction(fa) {
  if (fa.dataset.fa === 'save' && S.searchDirty && !(await act('/api/search', S.draftSearch, 'Filters saved'))) return;
  S.searchDirty = false; S.draftSearch = null;
  return render();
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

// Sections run in this order; the first that handles the click ends it (menus close on every click first).
const CLICK_SECTIONS = [clickChrome, clickJobs, clickQueue, clickApps, clickFilters, clickScan, clickProfile];
document.addEventListener('click', (e) => {
  if (!D) return; // still loading
  for (const section of CLICK_SECTIONS) {
    const r = section(e.target);
    if (r !== NEXT) return r;
  }
});

document.addEventListener('change', (e) => {
  if (!D) return;
  const t = e.target;
  if (t.classList.contains('pick')) {
    const id = t.closest('tr').dataset.id;
    pick(rowOf(id), t.checked);
    t.closest('tr').classList.toggle('picked', t.checked);
    return syncBulk();
  }
  if (t.id === 'all') { rowsFor().filter(selectable).forEach((row) => pick(row, t.checked)); return render(); }
  if (t.id === 'srcSel') { S.src = t.value; return render(); }
  if (t.id === 'sortSel') { S.sort = t.value; return render(); }
  if (t.dataset.appStatus) return act('/api/apps/status', { id: t.dataset.appStatus, status: t.value });
  if (t.dataset.sk) { S.scanOpts[t.dataset.sk] = t.value; return; }
  if (t.id === 'resumeFile' && t.files[0]) {
    const f = t.files[0];
    toast('Uploading résumé…');
    fetch('/api/resume', { method: 'POST', headers: { 'x-filename': f.name }, body: f }).then((r) => r.json()).then((j) => { if (j.error) toast(j.error, true); else { S.cvOutput = j.output; toast('Résumé replaced and text extracted'); } load(); });
  }
});

document.addEventListener('input', (e) => {
  if (!D) return;
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; return preserve(() => VIEWS.jobs()); }
  if (t.id === 'gq') return globalSearch(t.value);
  if (t.dataset.sf) { S.draftSearch[t.dataset.sf] = t.value; return filtersChanged(false); }
  if (t.dataset.sk) S.scanOpts[t.dataset.sk] = t.value;
});

document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (e.key === 'Escape') { closeAll(); closeMenus(); }
  if (e.key === 'Enter' && t.dataset.chipAdd) {
    e.preventDefault();
    const v = t.value.trim();
    if (v) { S.draftSearch[t.dataset.chipAdd].push(v); filtersChanged(true); $(`[data-chip-add="${t.dataset.chipAdd}"]`)?.focus(); }
  }
});

document.addEventListener('focusout', (e) => {
  if (e.target.id === 'jobNote' && S.drawerJob) {
    const j = D.jobs.find((x) => x.id === S.drawerJob);
    if (j && e.target.value.trim() !== j.note) act('/api/jobs/note', { id: j.id, text: e.target.value }, 'Note saved');
  }
});

function globalSearch(v) {
  const box = $('#gresults');
  const q = v.trim().toLowerCase();
  if (q.length < 2) return box.classList.remove('on');
  const jobs = groupRows(D.jobs.filter((j) => `${j.company} ${j.title}`.toLowerCase().includes(q))).slice(0, 8);
  const apps = D.apps.filter((a) => `${a.company} ${a.role}`.toLowerCase().includes(q)).slice(0, 4);
  box.innerHTML = jobs.map((j) => `<button data-gjob="${j.id}">${RPILL(j.region)}<b>${esc(j.company)}</b> ${esc(j.title)}<span class="pill ${jobPill(j)[0]}" style="margin-left:auto">${esc(jobPill(j)[1])}</span></button>`).join('')
    + apps.map((a) => `<button data-gapp="${a.id}"><span class="pill ok">APP</span><b>${esc(a.company)}</b> ${esc(a.role)}<span class="mono muted" style="margin-left:auto">${esc(a.status)}</span></button>`).join('')
    || '<div class="note" style="padding:12px">No matches</div>';
  box.classList.add('on');
}
