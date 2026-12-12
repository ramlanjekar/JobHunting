// Shared rendering: the page frame, the sidebar counts and switching views.
import { $, $$, VIEWS, fmtDay, hm, plural } from './core.js';
import { D, S } from './store.js';
import { APPLIED, inList, myQueue, regionJobs, waitingOn } from './derive.js';
import { closeMenus, renderDrawer } from './dialogs.js';
import { updatePreviewCounts } from './filters.js';

export function preserve(fn) {
  const root = $('.main');
  const vals = {};
  $$('[data-k]', root).forEach((el) => { vals[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
  const fk = document.activeElement?.dataset?.k;
  const pos = document.activeElement?.selectionStart;
  fn();
  $$('[data-k]', root).forEach((el) => { if (el.dataset.k in vals) { if (el.type === 'checkbox') el.checked = vals[el.dataset.k]; else el.value = vals[el.dataset.k]; } });
  if (fk) { const el = root.querySelector(`[data-k="${CSS.escape(fk)}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch {} } }
}

export function render() {
  renderChrome();
  if (S.view === 'filters' && (S.listsDirty || S.searchDirty)) return updatePreviewCounts();
  preserve(() => VIEWS[S.view]?.());
  if (S.drawerJob && $('#drawer').classList.contains('on')) renderDrawer(S.drawerJob);
}

function renderChrome() {
  const p = D.profile;
  $('#pAvatar').textContent = (p || '?')[0].toUpperCase();
  $('#pName').textContent = p || 'no profile';
  $('#pSub').textContent = p ? `profiles/${p} · ${D.profileInfo?.resume ? 'résumé ✓' : 'no résumé'}` : 'create one';
  const c = (r) => `${regionJobs(r).filter((j) => inList(j, 'basic')).length} · ${regionJobs(r).filter((j) => inList(j, 'adv')).length}`;
  $('#ctIndia').textContent = c('india');
  $('#ctWorld').textContent = c('world');
  const q = myQueue();
  const needs = q.filter(waitingOn).length;
  const activeN = q.filter((i) => ['queued', 'filling'].includes(i.state)).length;
  $('#ctQueue').className = needs ? 'alert' : 'ct';
  $('#ctQueue').textContent = needs ? `${needs} need you` : activeN || '';
  $('#ctApps').textContent = D.apps.filter((a) => APPLIED.includes(a.status)).length || '';
  $('#windowState').textContent = D.window.profile ? `apply window open · ${D.window.profile} · ${plural(D.window.tabs, 'tab')}` : 'apply window closed';
  const r = D.runs[0];
  $('#scanstamp').innerHTML = D.scan.running ? '<span class="spin"></span> scanning…' : r ? `last scan ${fmtDay(r.time)}, ${hm(r.time)}<br>${r.companies} sources · ${r.new} new` : 'no scan yet';
  $('#topScan span').textContent = D.scan.running ? 'Stop scan' : 'Run scan';
  $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view && (!b.dataset.region || b.dataset.region === S.region)));
}

export function show(view, region) {
  if (view === 'jobs' && region && region !== S.region) { S.region = region; S.picked.clear(); S.list = 'basic'; }
  if (view === 'filters' && S.view !== 'filters') { S.draftLists = null; S.draftSearch = null; S.listsDirty = S.searchDirty = false; S.preview = null; }
  S.view = view;
  $$('.page').forEach((p) => p.classList.toggle('on', p.id === 'v-' + view));
  if (view !== 'jobs') $('#bulk').classList.remove('show');
  closeMenus();
  render();
  window.scrollTo({ top: 0 });
}
