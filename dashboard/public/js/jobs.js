// Jobs pages (India, rest of world): table, hard filters, fit scoring, bulk actions, CSV export.
import { $, $$, RPILL, VIEWS, esc, ext, fmtDay, plural } from './core.js';
import { D, S, act, toast } from './store.js';
import { isPicked, jobPill, latestFound, listRows, pickedRows, regionJobs, ring, salCell, selectable } from './derive.js';
import { groupRows, membersOf } from './group.js';
import { render } from './render.js';

// "jobspy:naukri" -> "Naukri"
const SITE = { hackernews: 'Hacker News', aihawk: 'AIHawk', linkedin: 'LinkedIn' };
const siteName = (s) => { const k = String(s || '').replace(/^jobspy:/, ''); return SITE[k] || k.charAt(0).toUpperCase() + k.slice(1); };
/** The small line under a role: work mode, where it was found and, when it is not simply new, where it stands. */
function under(j) {
  const uniq = (f) => [...new Set(membersOf(j).map(f))].filter(Boolean);
  const bits = [uniq((m) => (m.workplace === 'unknown' ? '' : m.workplace)).join(' / '), uniq((m) => siteName(m.source)).join(', ')];
  if (S.sort === 'found') bits.push(`found ${fmtDay(j.found)}`);
  const [pc, pt] = jobPill(j);
  return `<div class="under">${esc(bits.filter(Boolean).join(' · '))}${j.view === 'new' || j.view === 'skipped' ? '' : ` <span class="pill ${pc}">${esc(pt)}</span>`}</div>`;
}
export function rowsFor() {
  const q = S.q.toLowerCase();
  const lf = latestFound(S.region);
  // The toolbar works on whole rows: a grouped role shows when any of its countries' postings matches.
  const any = (fn) => { rows = rows.filter((row) => membersOf(row).some(fn)); };
  let rows = listRows(S.region, S.list);
  if (q) rows = rows.filter((j) => `${j.company} ${j.title} ${j.location}`.toLowerCase().includes(q));
  if (S.wp) any((j) => j.workplace === S.wp);
  if (S.src) any((j) => j.source === S.src);
  if (S.newOnly) any((j) => j.found === lf);
  // Fit band (the score colours: Strong 75+, Good 60+, Moderate 45+, Weak 30+, Poor; unscored last).
  const tier = (j) => (j.fit == null ? -1 : j.fit >= 75 ? 4 : j.fit >= 60 ? 3 : j.fit >= 45 ? 2 : j.fit >= 30 ? 1 : 0);
  const by = {
    // Band first; inside a band the highest salary first, jobs with no salary after them by score.
    fitsalary: (a, b) => tier(b) - tier(a) || (a.salary_lpa == null) - (b.salary_lpa == null) || (b.salary_lpa ?? 0) - (a.salary_lpa ?? 0) || (b.fit ?? -1) - (a.fit ?? -1) || (a.posted_days ?? 9999) - (b.posted_days ?? 9999),
    fit: (a, b) => (b.fit ?? -1) - (a.fit ?? -1) || (a.posted_days ?? 9999) - (b.posted_days ?? 9999),
    posted: (a, b) => (a.posted_days ?? 9999) - (b.posted_days ?? 9999),
    found: (a, b) => (a.found_days ?? 9999) - (b.found_days ?? 9999) || Number(b.id) - Number(a.id),
    salary: (a, b) => (b.salary_lpa ?? -1) - (a.salary_lpa ?? -1),
    company: (a, b) => a.company.localeCompare(b.company),
  }[S.sort];
  return rows.sort(by);
}

VIEWS.jobs = () => {
  const r = S.region;
  const all = regionJobs(r);
  $('#jt').textContent = r === 'india' ? 'India jobs' : 'Rest of world';
  $('#js').textContent = r === 'india' ? 'Jobs in India, plus remote roles open to India.' : 'Everything outside India.';
  $('#jk').innerHTML = `${RPILL(r)} ${all.length} found · last added ${fmtDay(latestFound(r))}`;
  renderHard(all);
  const n = (l) => listRows(r, l).length;
  const tabs = [['jobs', 'Jobs', 'passed every filter that is on'], ['active', 'In queue / applied', ''], ['skipped', 'Skipped', ''], ['out', 'Filtered out', 'failed a filter']];
  $('#listTabs').innerHTML = tabs.map(([k, l, h]) => `<button class="tab ${S.list === k ? 'on' : ''}" data-list="${k}">${l} <span class="n">${n(k)}</span>${h ? `<span class="hint">${h}</span>` : ''}</button>`).join('');
  const srcs = [...new Set(all.map((j) => j.source))].sort();
  $('#srcSel').innerHTML = `<option value="">All sources</option>${srcs.map((s) => `<option value="${esc(s)}" ${S.src === s ? 'selected' : ''}>${esc(siteName(s))}</option>`).join('')}`;
  $('#sortSel').value = S.sort;
  $('#q').value = S.q;
  $$('#wpSeg button').forEach((b) => b.classList.toggle('on', b.dataset.wp === S.wp));
  $('#newOnly').classList.toggle('on', S.newOnly);

  const rows = rowsFor();
  const newRows = rows.filter(selectable);
  $('#exportBtn').disabled = !rows.length;
  renderScoring(rows);

  if (!rows.length) {
    $('#jobsWrap').innerHTML = `<div class="empty"><b>No jobs here</b>${S.q || S.wp || S.src || S.newOnly ? 'Nothing matches the search or toolbar filters.' : S.list === 'jobs' ? 'Run a scan, or loosen your rules on the Filters page.' : ''}</div>`;
    $('#countline').textContent = '';
    return syncBulk();
  }
  const allPicked = newRows.length && newRows.every(isPicked);
  $('#jobsWrap').innerHTML = `<table class="jobs list"><thead><tr>
    <th class="chk"><input type="checkbox" class="cb" id="all" ${allPicked ? 'checked' : ''} ${newRows.length ? '' : 'disabled'}></th><th>Company</th><th>Role</th>
    <th>Location</th><th>Salary</th><th>Score</th><th>Reasoning</th><th>Posted</th><th></th>
    </tr></thead><tbody>${rows.map((j) => `<tr data-id="${j.id}" class="${isPicked(j) ? 'picked' : ''}">
      <td class="chk"><input type="checkbox" class="cb pick" ${isPicked(j) ? 'checked' : ''} ${selectable(j) ? '' : 'disabled title="Already in the queue, applied or skipped"'}></td>
      <td>${j.members ? `<button class="co" data-postings="${j.id}" title="Every posting of this role, each with its own link">${esc(j.company)} <span class="pill line">${j.members.length} postings</span></button>` : `<a class="co" href="${esc(j.url)}" target="_blank" rel="noopener" title="Open the posting">${esc(j.company)}${ext}</a>`}</td>
      <td><button class="ttl" data-job="${j.id}">${esc(j.title)}</button>${under(j)}${j.note ? `<div class="why">✎ ${esc(j.note)}</div>` : ''}${S.list === 'out' ? outWhy(j) : ''}${j.skipWhy ? `<div class="why">Skipped: ${esc(j.skipWhy)}</div>` : ''}</td>
      <td class="loc"><div title="${esc(j.location)}">${esc(j.location)}</div></td>
      <td class="sal">${salCell(j)}</td>
      <td>${ring(j.fit, j.fitInfo)}</td>
      <td class="reasoncell">${j.fitInfo?.reason ? esc(j.fitInfo.reason) : '<span class="muted">not scored yet</span>'}</td>
      <td class="mono">${fmtDay(j.posted)}</td>
      <td><div class="rowacts">${selectable(j) ? `<button class="iconbtn" title="Apply & submit" data-row="apply">→</button>` : ''}${j.view === 'skipped' ? `<button class="iconbtn" title="Restore" data-row="unskip">↺</button>` : j.view === 'new' || j.view === 'evaluated' ? `<button class="iconbtn" title="Skip" data-row="skip">✕</button>` : ''}</div></td>
    </tr>`).join('')}</tbody></table>`;
  $('#countline').textContent = `${plural(rows.length, 'job')} · sorted by ${$('#sortSel').selectedOptions[0].text.replace('Sort: ', '').toLowerCase()}`;
  syncBulk();
};

export const hardLabel = (k) => D.hardFilters.find((f) => f.key === k)?.label || k;
const hardSaved = () => new Set(D.filtersOff || []);
export const hardDraft = () => S.hardDraft || hardSaved();
const hardChanges = () => D.hardFilters.filter((f) => hardSaved().has(f.key) !== hardDraft().has(f.key)).length;
function renderHard(all) {
  const saved = hardSaved(), draft = hardDraft();
  const pool = all.filter((j) => j.view !== 'skipped' && j.view !== 'applied');
  const caught = (k) => pool.filter((j) => j.hard.some((d) => d.key === k)).length;
  const changes = hardChanges();
  $('#hardBtn').innerHTML = `Filters · ${changes ? `${plural(changes, 'change')} not applied` : draft.size ? `${draft.size} off` : 'all on'} <span class="muted">${S.hardOpen ? '▴' : '▾'}</span>`;
  $('#hardBtn').classList.toggle('primary', !!changes);
  $('#hardCard').hidden = !S.hardOpen;
  if (!S.hardOpen) return;
  let delta = '';
  if (changes) {
    const cnt = (off) => groupRows(pool.filter((j) => !j.hard.some((d) => !off.has(d.key)))).length;
    delta = `${cnt(saved)} jobs → ${cnt(draft)}`;
  }
  const chip = (f) => {
    const on = !draft.has(f.key);
    return `<button class="hchip ${on ? 'on' : 'off'} ${saved.has(f.key) !== draft.has(f.key) ? 'pending' : ''}" data-hard="${f.key}" title="${esc(f.hint)}. Catches ${caught(f.key)} job(s) here.${on ? ' Click to switch off.' : ' Off: these jobs count. Click to switch on.'}"><i></i><span>${esc(f.label)}</span><b>${caught(f.key)}</b></button>`;
  };
  const group = (g, gl) => `<span class="hg"><span class="gl">${gl}</span>${D.hardFilters.filter((f) => f.group === g).map(chip).join('')}</span>`;
  $('#hardCard').innerHTML = `<div class="hard-h"><span class="tag">Filters</span>
      <span class="sub">Search rules also decide what a scan saves: a job one of them rejects is not kept. Switch a filter off, then refresh. <button class="lnk" data-view-link="filters">Edit the rules →</button></span>
      <span class="acts">${changes ? `<span class="delta">${delta}</span><button class="btn sm ghost" id="hardDiscard">Discard</button>` : ''}
      <button class="btn sm ${changes ? 'hot' : ''}" id="hardRefresh" ${changes ? '' : 'disabled title="Switch a filter on or off first"'}>↻ Refresh list${changes ? ` · ${changes} change${changes === 1 ? '' : 's'}` : ''}</button></span></div>
    <div class="hard-row"><div class="hard-g">${group('search', 'Search rules')}${group('check', 'Postings')}${group('jd', 'Description rules')}${D.hardFilters.some((f) => f.group === 'own') ? group('own', 'Your own') : ''}</div></div>`;
}
function outWhy(j) {
  const h = j.hard.filter((d) => !hardSaved().has(d.key));
  return `<div class="why out" title="${esc(h.map((d) => d.evidence).filter(Boolean).join('\n'))}">✕ ${h.map((d) => `${esc(hardLabel(d.key))}: ${esc(d.why)}`).join(' · ')}</div>`;
}
export async function refreshHard() {
  const off = [...hardDraft()];
  const r = await act('/api/filters/hard', { off });
  if (r) { S.hardDraft = null; S.hardOpen = false; S.picked.clear(); toast(off.length ? `List refreshed · ${off.length} filter${off.length === 1 ? '' : 's'} off` : 'List refreshed · every filter on'); render(); }
}

const unscored = (j) => j.fit == null || !!j.fitInfo?.stale;
export function renderScoring(rows) {
  const sc = D.scoring || {};
  const here = sc.running && sc.region === S.region;
  const todo = rows.filter(unscored).length;
  const b = $('#scoreBtn');
  b.innerHTML = here ? '<span class="spin"></span> Scoring…' : `<span style="color:var(--accent)">✳</span> Apply soft filtering${todo ? ` · ${todo}` : ''}`;
  b.disabled = !!sc.running || !todo;
  b.title = sc.running && !here ? 'Scoring is running on the other panel' : todo ? `Claude (${sc.model || 'haiku'}) scores the ${todo} job${todo === 1 ? '' : 's'} shown below that have no score yet, 0-100 against your CV` : 'Every job shown already has a score';
  const p = $('#scoreProg');
  if (here) {
    const pct = sc.total ? Math.round((sc.done / sc.total) * 100) : 0;
    const what = sc.phase === 'stopping' ? `Stopping… ${sc.scored} scored so far` : sc.phase === 'titles' ? `Picking the titles worth scoring (${esc(sc.model)}) from ${sc.total} unscored jobs…` : sc.phase === 'descriptions' ? `Reading job descriptions ${sc.done}/${sc.total}` : `Scoring with ${esc(sc.model)} ${sc.done}/${sc.total} · ${sc.scored} scored${sc.failed ? ` · ${sc.failed} failed` : ''}`;
    p.innerHTML = `<div class="bar"><i style="width:${pct}%"></i></div><span>${what}${sc.noJd ? ` · ${sc.noJd} without a description` : ''}</span>${sc.phase === 'stopping' ? '' : '<button class="btn sm ghost" id="scoreStop">Stop</button>'}`;
    p.classList.add('on');
  } else if (sc.last && sc.last.region === S.region && Date.now() - Date.parse(sc.last.at) < 10 * 60000) {
    p.innerHTML = `<span>${esc(sc.last.message)}</span>`;
    p.classList.add('on');
  } else p.classList.remove('on');
}
export async function startScoring() {
  const rows = rowsFor().filter(unscored);
  if (!rows.length) return toast('Every job shown already has a score');
  const r = await act('/api/score/run', { region: S.region, ids: rows.flatMap(membersOf).map((j) => j.id) }); // one posting per role is scored (dashboard/lib/score.mjs)
  if (r?.started) { S.sort = 'fit'; toast(`Scoring ${plural(r.count, 'job')}: results appear as each batch finishes`); } else if (r?.message) toast(r.message);
}

export function syncBulk() {
  // drop picks that are no longer selectable (applied meanwhile)
  const live = new Set(S.picked.size ? pickedRows().flatMap(membersOf).map((j) => j.id) : []);
  for (const id of [...S.picked]) if (!live.has(id)) S.picked.delete(id);
  $('#bulkN').textContent = S.picked.size;
  const skippedTab = S.list === 'skipped';
  $('#bulkActs').innerHTML = `<button class="btn hot" data-bulk="apply">Apply &amp; submit</button><button class="btn" data-bulk="queue">Add to queue</button><button class="btn" data-bulk="applied" title="You applied yourself: moves to Applications, leaves this list">Applied</button>${skippedTab ? '' : '<button class="btn" data-bulk="skip">Skip</button>'}`;
  $('#bulk').classList.toggle('show', S.view === 'jobs' && S.picked.size > 0);
}

export function exportCsv() {
  const rows = rowsFor();
  const cols = ['id', 'region', 'company', 'title', 'location', 'workplace', 'salary', 'lpa', 'fit', 'reason', 'posted', 'found', 'source', 'view', 'url'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.map((c) => (c === 'fit' ? 'score' : c)).join(','), ...rows.map((r) => cols.map((c) => q(c === 'reason' ? r.fitInfo?.reason : c === 'url' ? membersOf(r).map((j) => j.url).join(' ') : r[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `jobs-${S.region}-${S.list}-${D.today}.csv`;
  a.click();
}
