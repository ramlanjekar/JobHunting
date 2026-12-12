// Jobs pages (India, rest of world): table, hard filters, fit scoring, bulk actions, CSV export.
import { $, $$, RPILL, VIEWS, esc, ext, fmtDay, plural } from './core.js';
import { D, S, act, toast } from './store.js';
import { advDefined, exprHtml, inList, jobPill, latestFound, regionJobs, ring, salCell, selectable } from './derive.js';
import { render } from './render.js';

const COLS = [['location', 'Location'], ['mode', 'Mode'], ['salary', 'Salary'], ['fit', 'Score'], ['reason', 'Reasoning'], ['posted', 'Posted'], ['found', 'Found'], ['source', 'Source'], ['status', 'Status']];
export function rowsFor() {
  const q = S.q.toLowerCase();
  const lf = latestFound(S.region);
  let rows = regionJobs(S.region).filter((j) => inList(j, S.list));
  if (q) rows = rows.filter((j) => `${j.company} ${j.title} ${j.location}`.toLowerCase().includes(q));
  if (S.wp) rows = rows.filter((j) => j.workplace === S.wp);
  if (S.src) rows = rows.filter((j) => j.source === S.src);
  if (S.newOnly) rows = rows.filter((j) => j.found === lf);
  const by = {
    fit: (a, b) => (b.fit ?? -1) - (a.fit ?? -1) || (a.posted_days ?? 9999) - (b.posted_days ?? 9999),
    posted: (a, b) => (a.posted_days ?? 9999) - (b.posted_days ?? 9999),
    found: (a, b) => (a.found_days ?? 9999) - (b.found_days ?? 9999) || Number(b.id) - Number(a.id),
    salary: (a, b) => (b.salary_lpa ?? -1) - (a.salary_lpa ?? -1),
    company: (a, b) => a.company.localeCompare(b.company),
  }[S.sort];
  return rows.sort(by);
}

VIEWS.jobs = () => {
  const r = S.region, L = D.lists[r];
  const all = regionJobs(r);
  $('#jt').textContent = r === 'india' ? 'India jobs' : 'Rest of world';
  $('#js').textContent = r === 'india' ? `data/profiles/${D.profile}/pipeline-india.tsv: jobs in India, plus remote roles open to India.` : `data/profiles/${D.profile}/pipeline-world.tsv: everything outside India.`;
  $('#jk').innerHTML = `${RPILL(r)} ${all.length} found · last added ${fmtDay(latestFound(r))}`;
  $('#ruleBasic').innerHTML = exprHtml(L.basic);
  $('#ruleAdv').innerHTML = exprHtml(L.advanced);
  $('#ruleAdv').classList.toggle('empty', !L.advanced.rules.length);
  renderHard(all);
  const n = (l) => all.filter((j) => inList(j, l)).length;
  const tabs = [['basic', 'Basic list', 'all filters on + basic rule'], ['adv', 'Advanced list', advDefined(r) ? 'basic + advanced rule' : 'not defined'], ['active', 'In queue / applied', ''], ['skipped', 'Skipped', ''], ['out', 'Filtered out', 'failed a filter or the basic rule']];
  $('#listTabs').innerHTML = tabs.map(([k, l, h]) => `<button class="tab ${S.list === k ? 'on' : ''}" data-list="${k}">${l} <span class="n">${n(k)}</span>${h ? `<span class="hint">${h}</span>` : ''}</button>`).join('');
  const srcs = [...new Set(all.map((j) => j.source))].sort();
  $('#srcSel').innerHTML = `<option value="">All sources</option>${srcs.map((s) => `<option ${S.src === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}`;
  $('#sortSel').value = S.sort;
  $('#q').value = S.q;
  $$('#wpSeg button').forEach((b) => b.classList.toggle('on', b.dataset.wp === S.wp));
  $('#newOnly').classList.toggle('on', S.newOnly);
  $('#colMenu').innerHTML = COLS.map(([k, l]) => `<label><input type="checkbox" class="cb" data-col="${k}" ${S.cols[k] ? 'checked' : ''}> ${l}</label>`).join('');

  const rows = rowsFor();
  const newRows = rows.filter(selectable);
  $('#applyAllBtn').innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 8h10M9 4l4 4-4 4"/></svg> Apply to all ${newRows.length} new in this list`;
  $('#applyAllBtn').disabled = !newRows.length;
  $('#exportBtn').disabled = !rows.length;
  renderScoring(rows);

  if (S.list === 'adv' && !advDefined(r)) {
    $('#jobsWrap').innerHTML = `<div class="empty"><b>Advanced rules not defined yet</b>Define them on the Filters page (for example fit ≥ 7, salary ≥ 25 LPA, posted within 30 days).<br><button class="btn" data-view-link="filters">Define advanced rules</button></div>`;
    $('#countline').textContent = '';
    return syncBulk();
  }
  if (!rows.length) {
    $('#jobsWrap').innerHTML = `<div class="empty"><b>No jobs here</b>${S.q || S.wp || S.src || S.newOnly ? 'Nothing matches the search or toolbar filters.' : S.list === 'basic' ? 'Run a scan, or loosen the basic rule on the Filters page.' : ''}</div>`;
    $('#countline').textContent = '';
    return syncBulk();
  }
  const c = S.cols;
  const allPicked = newRows.length && newRows.every((j) => S.picked.has(j.id));
  $('#jobsWrap').innerHTML = `<table class="jobs"><thead><tr>
    <th class="chk"><input type="checkbox" class="cb" id="all" ${allPicked ? 'checked' : ''} ${newRows.length ? '' : 'disabled'}></th><th>Company</th><th>Role</th>
    ${c.location ? '<th>Location</th>' : ''}${c.mode ? '<th>Mode</th>' : ''}${c.salary ? '<th>Salary</th>' : ''}${c.fit ? '<th>Score</th>' : ''}${c.reason ? '<th>Reasoning</th>' : ''}${c.posted ? '<th>Posted</th>' : ''}${c.found ? '<th>Found</th>' : ''}${c.source ? '<th>Source</th>' : ''}${c.status ? '<th>Status</th>' : ''}<th></th>
    </tr></thead><tbody>${rows.map((j) => {
      const [pc, pt] = jobPill(j);
      return `<tr data-id="${j.id}" class="${S.picked.has(j.id) ? 'picked' : ''}">
      <td class="chk"><input type="checkbox" class="cb pick" ${S.picked.has(j.id) ? 'checked' : ''} ${selectable(j) ? '' : 'disabled title="Already in the queue, applied or skipped"'}></td>
      <td><a class="co" href="${esc(j.url)}" target="_blank" rel="noopener" title="Open the posting">${esc(j.company)}${ext}</a></td>
      <td><button class="ttl" data-job="${j.id}">${esc(j.title)}</button>${j.note ? `<div class="why">✎ ${esc(j.note)}</div>` : ''}${S.list === 'out' ? outWhy(j) : ''}</td>
      ${c.location ? `<td class="loc">${esc(j.location)}</td>` : ''}
      ${c.mode ? `<td><span class="pill line">${esc(j.workplace)}</span></td>` : ''}
      ${c.salary ? `<td class="sal">${salCell(j)}</td>` : ''}
      ${c.fit ? `<td>${ring(j.fit, j.fitInfo)}</td>` : ''}
      ${c.reason ? `<td class="reasoncell">${j.fitInfo?.reason ? esc(j.fitInfo.reason) : '<span class="muted">not scored yet</span>'}</td>` : ''}
      ${c.posted ? `<td class="mono">${fmtDay(j.posted)}</td>` : ''}
      ${c.found ? `<td class="mono">${fmtDay(j.found)}</td>` : ''}
      ${c.source ? `<td class="mono muted">${esc(j.source)}</td>` : ''}
      ${c.status ? `<td><span class="pill ${pc}">${esc(pt)}</span></td>` : ''}
      <td><div class="rowacts">${selectable(j) ? `<button class="iconbtn" title="Apply & submit" data-row="apply">→</button>` : ''}${j.view === 'skipped' ? `<button class="iconbtn" title="Restore" data-row="unskip">↺</button>` : j.view === 'new' || j.view === 'evaluated' ? `<button class="iconbtn" title="Skip" data-row="skip">✕</button>` : ''}</div></td>
    </tr>`;
    }).join('')}</tbody></table>`;
  $('#countline').textContent = `${plural(rows.length, 'job')} · sorted by ${$('#sortSel').selectedOptions[0].text.replace('Sort: ', '').toLowerCase()}`;
  syncBulk();
};

export const hardLabel = (k) => D.hardFilters.find((f) => f.key === k)?.label || k;
const hardSaved = () => new Set(D.filtersOff || []);
export const hardDraft = () => S.hardDraft || hardSaved();
const hardChanges = () => D.hardFilters.filter((f) => hardSaved().has(f.key) !== hardDraft().has(f.key)).length;
// In the Basic / Advanced list with these filters switched off (the list rules as last built).
export const advKeys = () => D.hardFilters.filter((f) => f.list === 'advanced').map((f) => f.key);
const basicWith = (j, off) => j.view !== 'skipped' && j.basicRule && !(j.hard || []).some((d) => !off.has(d.key));
const advWith = (j, off) => basicWith(j, off) && j.advRule;
function renderHard(all) {
  const saved = hardSaved(), draft = hardDraft();
  const pool = all.filter((j) => j.view !== 'skipped');
  const caught = (k) => pool.filter((j) => (j.hard || []).some((d) => d.key === k)).length;
  const changes = hardChanges();
  let delta = '';
  if (changes) {
    const cnt = (fn, off) => pool.filter((j) => fn(j, off)).length;
    delta = `Basic ${cnt(basicWith, saved)} → ${cnt(basicWith, draft)} · Advanced ${cnt(advWith, saved)} → ${cnt(advWith, draft)}`;
  }
  const chip = (f) => {
    const on = !draft.has(f.key);
    return `<button class="hchip ${on ? 'on' : 'off'} ${saved.has(f.key) !== draft.has(f.key) ? 'pending' : ''}" data-hard="${f.key}" title="${esc(f.hint)}. Catches ${caught(f.key)} job(s) here.${on ? ' Click to switch off.' : ' Off: these jobs count. Click to switch on.'}"><i></i><span>${esc(f.label)}</span><b>${caught(f.key)}</b></button>`;
  };
  const group = (g, gl) => `<span class="hg"><span class="gl">${gl}</span>${D.hardFilters.filter((f) => f.group === g).map(chip).join('')}</span>`;
  $('#hardCard').innerHTML = `<div class="hard-h"><span class="tag">Filters</span>
      <span class="sub">The scan keeps every job whose title you approved. Switch a filter off, then refresh.</span>
      <span class="acts">${changes ? `<span class="delta">${delta}</span><button class="btn sm ghost" id="hardDiscard">Discard</button>` : ''}
      <button class="btn sm ${changes ? 'hot' : ''}" id="hardRefresh" ${changes ? '' : 'disabled title="Switch a filter on or off first"'}>↻ Refresh list${changes ? ` · ${changes} change${changes === 1 ? '' : 's'}` : ''}</button></span></div>
    <div class="hard-row"><span class="tag">Basic list</span><div class="hard-g">${group('search', 'Search rules')}${group('check', 'Postings')}</div></div>
    <div class="hard-row"><span class="tag">Advanced list</span><div class="hard-g">${group('jd', 'Description rules')}</div><button class="btn sm ghost" data-list-link="adv" style="margin-left:auto">Open Advanced list</button></div>`;
}
function outWhy(j) {
  const h = j.hardOut || [];
  if (!h.length) return j.basicRule === false ? '<div class="why out">✕ basic rule</div>' : '';
  return `<div class="why out" title="${esc(h.map((d) => d.evidence).filter(Boolean).join('\n'))}">✕ ${h.map((d) => `${esc(hardLabel(d.key))}: ${esc(d.why)}`).join(' · ')}</div>`;
}
export async function refreshHard() {
  const off = [...hardDraft()];
  const r = await act('/api/filters/hard', { off });
  if (r) { S.hardDraft = null; S.picked.clear(); toast(off.length ? `List refreshed · ${off.length} filter${off.length === 1 ? '' : 's'} off` : 'List refreshed · every filter on'); render(); }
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
    const what = sc.phase === 'stopping' ? `Stopping… ${sc.scored} scored so far` : sc.phase === 'naukri' ? `Opening Naukri pages for descriptions ${sc.done}/${sc.total}` : sc.phase === 'descriptions' ? `Reading job descriptions ${sc.done}/${sc.total}` : `Scoring with ${esc(sc.model)} ${sc.done}/${sc.total} · ${sc.scored} scored${sc.failed ? ` · ${sc.failed} failed` : ''}`;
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
  const r = await act('/api/score/run', { region: S.region, ids: rows.map((j) => j.id) });
  if (r?.started) { S.sort = 'fit'; toast(`Scoring ${plural(r.count, 'job')}: results appear as each batch finishes`); } else if (r?.message) toast(r.message);
}

export function syncBulk() {
  // drop picks that are no longer selectable (applied meanwhile)
  for (const id of [...S.picked]) { const j = D.jobs.find((x) => x.id === id); if (!j || !selectable(j)) S.picked.delete(id); }
  $('#bulkN').textContent = S.picked.size;
  const skippedTab = S.list === 'skipped';
  $('#bulkActs').innerHTML = `<button class="btn hot" data-bulk="apply">Apply &amp; submit</button><button class="btn" data-bulk="queue">Add to queue</button><button class="btn" data-bulk="evaluate">Mark Evaluated</button>${skippedTab ? '' : '<button class="btn" data-bulk="skip">Skip</button>'}`;
  $('#bulk').classList.toggle('show', S.view === 'jobs' && S.picked.size > 0);
}

export function exportCsv() {
  const rows = rowsFor();
  const cols = ['id', 'region', 'company', 'title', 'location', 'workplace', 'salary', 'lpa', 'fit', 'reason', 'posted', 'found', 'source', 'view', 'url'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.map((c) => (c === 'fit' ? 'score' : c)).join(','), ...rows.map((r) => cols.map((c) => q(c === 'reason' ? r.fitInfo?.reason : r[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `jobs-${S.region}-${S.list}-${D.today}.csv`;
  a.click();
}
