/* Hunt Ledger: dashboard page. Data comes from /api/bootstrap; the server pushes changes over /api/events. */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (d) => { if (!d) return '—'; const x = new Date(d.length === 10 ? d + 'T00:00:00' : d); return isNaN(x) ? d : `${x.getDate()} ${MON[x.getMonth()]}`; };
const hm = (d) => { const x = new Date(d); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
const daysAgo = (d) => (d ? Math.floor((Date.now() - new Date(d.length === 10 ? d + 'T00:00:00' : d)) / 86400000) : null);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const ext = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5L5.5 6.5"/></svg>';
const RPILL = (r) => `<span class="pill ${r === 'india' ? 'india' : 'world'}">${r === 'india' ? 'IN' : 'WORLD'}</span>`;

let D = null;
const S = {
  view: 'overview', region: 'india', list: 'basic', picked: new Set(), q: '', wp: '', src: '', sort: 'fit', newOnly: false,
  // Score and Reasoning are on unless switched off (columns saved before Reasoning existed get it too).
  cols: { location: 1, mode: 1, salary: 1, fit: 1, reason: 1, posted: 1, found: 0, source: 1, status: 1, ...(() => { try { return JSON.parse(localStorage.getItem('jh.cols')) || {}; } catch { return {}; } })() },
  appsView: 'board', appsRegion: '', actFilter: '', funnel: '', busy: {}, scanLines: null,
  draftLists: null, draftSearch: null, listsDirty: false, searchDirty: false, preview: null,
  scanOpts: { source: 'all', company: '', dryRun: false, why: false }, editCand: null, editAns: null, cvOutput: null,
  chatOpen: false, refs: [], chat: [], drawerJob: null,
  hardDraft: null, // hard filters switched off on the Jobs page but not yet applied (Refresh list)
};

// ---------- api ----------
async function api(path, body) {
  const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
async function act(path, body, okMsg) {
  try { const r = await api(path, body); if (okMsg) toast(okMsg); await load(); return r; } catch (e) { toast(e.message, true); return null; }
}
function toast(msg, err) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.style.opacity = 1;
  clearTimeout(t._h); t._h = setTimeout(() => (t.style.opacity = 0), err ? 5000 : 2200);
}

async function load() {
  D = await api('/api/bootstrap');
  render();
}
let loadT = null;
const reload = () => { clearTimeout(loadT); loadT = setTimeout(() => load().catch(() => {}), 250); };

function connectEvents() {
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

// ---------- derived data ----------
const myQueue = () => D.queue.items.filter((i) => i.profile === D.profile);
const regionJobs = (r) => D.jobs.filter((j) => j.region === r);
const inList = (j, list) => list === 'basic' ? j.inBasic && j.view !== 'skipped'
  : list === 'adv' ? j.inAdvanced && j.view !== 'skipped'
  : list === 'active' ? j.view === 'queued' || j.view === 'applied'
  : list === 'skipped' ? j.view === 'skipped'
  : !j.inBasic && j.view !== 'skipped';
const advDefined = (r) => D.lists[r].advanced.rules.length > 0;
const latestFound = (r) => regionJobs(r).reduce((m, j) => (j.found > m ? j.found : m), '');
const APPLIED = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected'];
const RESPONDED = ['Responded', 'Assessment', 'Interview', 'Offer', 'Hired'];
const BOARD = [['Applied', 'var(--world)'], ['Responded', '#6C8F3A'], ['Assessment', 'var(--warn)'], ['Interview', 'var(--ok)'], ['Offer', 'var(--accent)'], ['Hired', 'var(--ink)']];
const selectable = (j) => j.view === 'new' || j.view === 'evaluated';
const waitingOn = (i) => i.state === 'needs';
function jobPill(j) {
  if (j.view === 'skipped') return ['bad', 'skipped'];
  if (j.view === 'queued') return [j.queueState === 'needs' ? 'hot' : 'warn', { queued: 'in queue', filling: 'filling', needs: 'needs you' }[j.queueState] || 'in queue'];
  if (j.view === 'applied') return ['ok', j.app.status.toLowerCase()];
  if (j.view === 'evaluated') return ['line', 'evaluated'];
  return ['line', 'new'];
}
// Fit score 0-100 from "Apply soft filtering" (src/lib/fit.mjs): three dimensions judged by Claude, combined in code.
const fitColor = (v) => (v >= 75 ? 'var(--ok)' : v >= 60 ? '#6C8F3A' : v >= 45 ? 'var(--warn)' : '#B0A78F');
const fitTip = (i) => (!i ? '' : [
  i.band ? `${i.band} fit` : '',
  i.dims ? `Technical ${i.dims.technical} · Experience ${i.dims.experience} · Discrepancy ${i.dims.discrepancy} (100 = none)` : '',
  i.discrepancies?.length ? `Discrepancies: ${i.discrepancies.join('; ')}` : '',
  i.missing && i.missing !== 'none' ? `Missing: ${i.missing}` : '',
  i.reason || '',
].filter(Boolean).join('\n'));
const ring = (v, info) => (v == null ? '<span class="mono muted" title="Not scored yet: Apply soft filtering">—</span>' : `<span class="score" style="--c:${fitColor(v)}" title="${esc(fitTip(info))}">${v}<i>/100</i></span>`);
const salCell = (j) => (j.salary ? `<b>${esc(j.salary)}</b><span>${j.salary_lpa ? '≈ ' + j.salary_lpa + ' LPA' : ''}</span>` : '<span>not posted</span>');

function exprHtml(g, top = true) {
  if (!g.rules.length) return top ? '<span class="c">not defined yet</span>' : '';
  const join = `<span class="op">${g.join === 'any' ? 'OR' : 'AND'}</span>`;
  return g.rules.map((r) => {
    if (r.rules) return `<span class="muted">(</span>${exprHtml(r, false)}<span class="muted">)</span>`;
    const f = D.fields[r.field];
    const op = (D.ops[f.type] || {})[r.op] || r.op;
    return `<span class="c">${esc(f.label.toLowerCase())} ${esc(op)} ${esc(r.value)}</span>`;
  }).join(join);
}

// ---------- render ----------
function preserve(fn) {
  const root = $('.main');
  const vals = {};
  $$('[data-k]', root).forEach((el) => { vals[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
  const fk = document.activeElement?.dataset?.k;
  const pos = document.activeElement?.selectionStart;
  fn();
  $$('[data-k]', root).forEach((el) => { if (el.dataset.k in vals) { if (el.type === 'checkbox') el.checked = vals[el.dataset.k]; else el.value = vals[el.dataset.k]; } });
  if (fk) { const el = root.querySelector(`[data-k="${CSS.escape(fk)}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch {} } }
}

function render() {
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

function show(view, region) {
  if (view === 'jobs' && region && region !== S.region) { S.region = region; S.picked.clear(); S.list = 'basic'; }
  if (view === 'filters' && S.view !== 'filters') { S.draftLists = null; S.draftSearch = null; S.listsDirty = S.searchDirty = false; S.preview = null; }
  S.view = view;
  $$('.page').forEach((p) => p.classList.toggle('on', p.id === 'v-' + view));
  if (view !== 'jobs') $('#bulk').classList.remove('show');
  closeMenus();
  render();
  window.scrollTo({ top: 0 });
}

const VIEWS = {};

// ================= OVERVIEW =================
VIEWS.overview = () => {
  const q = myQueue();
  const needs = q.filter(waitingOn);
  const filling = q.find((i) => i.state === 'filling');
  const apps = D.apps;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning.' : hour < 17 ? 'Good afternoon.' : 'Good evening.';
  const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const basicAll = D.jobs.filter((j) => inList(j, 'basic'));
  const newBasic = basicAll.filter((j) => j.view === 'new');
  const head = needs.length ? `${greet} <em>${words[needs.length] || needs.length}</em> application${needs.length > 1 ? 's are' : ' is'} waiting on you.`
    : filling ? `${greet} The apply queue is <em>working</em>.`
    : `${greet} <em>${newBasic.length}</em> new job${newBasic.length === 1 ? '' : 's'} in your lists.`;
  const sub = needs.length ? 'Answer their questions or finish the step in the browser window; the queue keeps going meanwhile.'
    : filling ? `Filling ${esc(filling.company)} · ${esc(filling.title)}.` : 'Pick jobs from the India or Rest of world lists and press Apply & submit.';
  const r0 = D.runs[0];
  const week = apps.filter((a) => APPLIED.includes(a.status) && daysAgo(a.date) <= 7).length;
  const upcoming = apps.filter((a) => a.next_date && a.next_date >= D.today).sort((a, b) => a.next_date.localeCompare(b.next_date));
  const nextInt = upcoming.find((a) => a.status === 'Interview');
  const advN = D.jobs.filter((j) => inList(j, 'adv')).length;
  const kpi = (l, v, d, hot) => `<div class="kpi ${hot ? 'hot' : ''}"><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;

  // funnel
  const fr = S.funnel;
  const regionOk = (x) => !fr || x.region === fr;
  const stage = (pred) => ['india', 'world'].map((r) => (fr && fr !== r ? 0 : pred(r)));
  const st = [
    ['Basic lists', stage((r) => regionJobs(r).filter((j) => inList(j, 'basic')).length)],
    ['Advanced lists', stage((r) => regionJobs(r).filter((j) => inList(j, 'adv')).length)],
    ['Applied', stage((r) => apps.filter((a) => a.region === r && APPLIED.includes(a.status)).length)],
    ['Responded', stage((r) => apps.filter((a) => a.region === r && RESPONDED.includes(a.status)).length)],
    ['Interview', stage((r) => apps.filter((a) => a.region === r && ['Interview', 'Offer', 'Hired'].includes(a.status)).length)],
    ['Offer', stage((r) => apps.filter((a) => a.region === r && ['Offer', 'Hired'].includes(a.status)).length)],
  ];
  const max = Math.max(1, ...st.map(([, v]) => v[0] + v[1]));
  const funnel = st.map(([l, [a, b]]) => `<div class="fr"><span>${l}</span><div class="bar"><i style="width:${(a / max) * 100}%;background:var(--india)"></i><i style="width:${(b / max) * 100}%;background:var(--world)"></i></div><span class="n">${a + b}</span></div>`).join('');

  const top = newBasic.slice().sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1) || (a.posted_days ?? 999) - (b.posted_days ?? 999)).slice(0, 5);
  $('#v-overview').innerHTML = `
    <div class="ph"><div>
      <div class="kicker">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · profile ${esc(D.profile || '—')}</div>
      <h1>${head}</h1><div class="sub">${sub}</div></div>
      <div class="acts">${needs.length ? '<button class="btn" data-view-link="queue">Open apply queue →</button>' : '<button class="btn" data-view-link="jobs" data-region="india">Open India list →</button>'}</div>
    </div>
    <div class="kpis">
      ${kpi('Found', r0 ? Number(r0.found).toLocaleString() : '—', 'last scan')}
      ${kpi('Basic lists', basicAll.length, `${newBasic.length} not applied`)}
      ${kpi('Advanced', advN, advDefined('india') || advDefined('world') ? 'passed advanced rules' : 'rules not defined')}
      ${kpi('Needs you', needs.length, 'in apply queue', needs.length > 0)}
      ${kpi('Applied', apps.filter((a) => APPLIED.includes(a.status)).length, week ? `<b>+${week}</b> this week` : 'none this week')}
      ${kpi('Interviews', apps.filter((a) => a.status === 'Interview').length, nextInt ? `next: ${fmtDay(nextInt.next_date)}` : '—')}
      ${kpi('Offers', apps.filter((a) => a.status === 'Offer').length, '')}
    </div>
    <div class="grid2">
      <div class="stack">
        <div class="card"><div class="card-h"><h3>Funnel</h3><div class="r"><div class="seg" data-seg="funnel"><button data-v="" class="${!fr ? 'on' : ''}">Both</button><button data-v="india" class="${fr === 'india' ? 'on' : ''}">India</button><button data-v="world" class="${fr === 'world' ? 'on' : ''}">World</button></div></div></div>
          <div class="card-b"><div class="funnel">${funnel}</div><div class="legend"><span><i class="dot" style="background:var(--india)"></i>India</span><span><i class="dot" style="background:var(--world)"></i>Rest of world</span></div></div></div>
        <div class="card"><div class="card-h"><h3>Recent activity</h3><div class="r"><button class="btn sm ghost" data-view-link="activity">Full log →</button></div></div>
          <div class="card-b feed">${feedRows(D.activity.slice(0, 7)) || '<span class="muted">Nothing yet.</span>'}</div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-h"><h3>Needs you</h3><span class="pill ${needs.length ? 'hot' : 'line'}">${needs.length}</span></div><div class="card-b">
          ${needs.map((i) => `<div class="need"><div class="ico">${{ question: '?', captcha: '◎', login: '⎆', unconfirmed: '✓?', errors: '!', review: '◐' }[i.needs?.kind] || '!'}</div><div><div class="t">${esc(i.company)} · ${esc(i.title)}</div><div class="s">${esc(i.needs?.message || '')}</div></div><button class="btn sm" data-view-link="queue">Open</button></div>`).join('') || '<span class="muted">Nothing is waiting on you.</span>'}
        </div></div>
        <div class="card"><div class="card-h"><h3>Coming up</h3></div><div class="card-b">
          ${upcoming.slice(0, 5).map((a) => { const d = new Date(a.next_date + 'T00:00:00'); return `<div class="upc"><div class="date"><span>${MON[d.getMonth()].toUpperCase()}</span><b>${d.getDate()}</b></div><div><b>${esc(a.company)}</b> · ${esc(a.next || a.status)}<div class="muted" style="font-size:12.5px">${esc(a.role)} · ${esc(a.status)}</div></div></div>`; }).join('') || '<span class="muted">No dates yet. Open an application card and add its next step (an interview, a deadline).</span>'}
        </div></div>
        <div class="card"><div class="card-h"><h3>Top new matches</h3></div><div class="card-b">
          ${top.map((j) => `<div class="upc">${ring(j.fit)}<div style="flex:1"><a class="co" href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.company)}</a> · <button class="ttl" data-job="${j.id}">${esc(j.title)}</button><div class="muted" style="font-size:12.5px">${esc(j.location)}</div></div>${RPILL(j.region)}</div>`).join('') || '<span class="muted">No new jobs in your basic lists. Run a scan.</span>'}
        </div></div>
      </div>
    </div>`;
};

function feedRows(list) {
  return list.map((e) => `<div><span class="who">${fmtDay(e.t)} ${hm(e.t)}</span><span class="${e.who === 'runner' || e.who === 'claude' ? 'claude' : ''}">${esc(e.who)}</span><span>${esc(e.text)}</span></div>`).join('');
}

// ================= JOBS =================
const COLS = [['location', 'Location'], ['mode', 'Mode'], ['salary', 'Salary'], ['fit', 'Score'], ['reason', 'Reasoning'], ['posted', 'Posted'], ['found', 'Found'], ['source', 'Source'], ['status', 'Status']];
function rowsFor() {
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
  const tabs = [['basic', 'Basic list', 'search rules + postings + basic rule'], ['adv', 'Advanced list', advDefined(r) ? 'basic + advanced rule + description rules' : 'not defined'], ['active', 'In queue / applied', ''], ['skipped', 'Skipped', ''], ['out', 'Filtered out', 'failed basic']];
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
      <td><button class="ttl" data-job="${j.id}">${esc(j.title)}</button>${j.note ? `<div class="why">✎ ${esc(j.note)}</div>` : ''}${S.list === 'out' ? outWhy(j) : S.list === 'basic' ? advWhy(j) : ''}</td>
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

// ---------- Hard filters: switch each on or off, then "Refresh list" rebuilds the lists with them ----------
const hardLabel = (k) => D.hardFilters.find((f) => f.key === k)?.label || k;
const hardSaved = () => new Set(D.filtersOff || []);
const hardDraft = () => S.hardDraft || hardSaved();
const hardChanges = () => D.hardFilters.filter((f) => hardSaved().has(f.key) !== hardDraft().has(f.key)).length;
// In the Basic / Advanced list with these filters switched off (the list rules as last built).
const advKeys = () => D.hardFilters.filter((f) => f.list === 'advanced').map((f) => f.key);
const basicWith = (j, off) => j.view !== 'skipped' && j.basicRule && !(j.hard || []).some((d) => !off.has(d.key) && !advKeys().includes(d.key));
const advWith = (j, off) => basicWith(j, off) && j.advRule && !(j.hard || []).some((d) => !off.has(d.key) && advKeys().includes(d.key));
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
const advWhy = (j) => (j.advOut || []).length ? `<div class="why out" title="${esc(j.advOut.map((d) => d.evidence).filter(Boolean).join('\n'))}">✕ not in Advanced · ${j.advOut.map((d) => `${esc(hardLabel(d.key))}: ${esc(d.why)}`).join(' · ')}</div>` : '';
function outWhy(j) {
  const h = j.hardOut || [];
  if (!h.length) return j.basicRule === false ? '<div class="why out">✕ basic rule</div>' : '';
  return `<div class="why out" title="${esc(h.map((d) => d.evidence).filter(Boolean).join('\n'))}">✕ ${h.map((d) => `${esc(hardLabel(d.key))}: ${esc(d.why)}`).join(' · ')}</div>`;
}
async function refreshHard() {
  const off = [...hardDraft()];
  const r = await act('/api/filters/hard', { off });
  if (r) { S.hardDraft = null; S.picked.clear(); toast(off.length ? `List refreshed · ${off.length} filter${off.length === 1 ? '' : 's'} off` : 'List refreshed · every filter on'); render(); }
}

// ---------- "Apply soft filtering": fit scores for the jobs this panel shows ----------
const unscored = (j) => j.fit == null || !!j.fitInfo?.stale;
function renderScoring(rows) {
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
async function startScoring() {
  const rows = rowsFor().filter(unscored);
  if (!rows.length) return toast('Every job shown already has a score');
  const r = await act('/api/score/run', { region: S.region, ids: rows.map((j) => j.id) });
  if (r?.started) { S.sort = 'fit'; toast(`Scoring ${plural(r.count, 'job')}: results appear as each batch finishes`); } else if (r?.message) toast(r.message);
}

function syncBulk() {
  // drop picks that are no longer selectable (applied meanwhile)
  for (const id of [...S.picked]) { const j = D.jobs.find((x) => x.id === id); if (!j || !selectable(j)) S.picked.delete(id); }
  $('#bulkN').textContent = S.picked.size;
  const skippedTab = S.list === 'skipped';
  $('#bulkActs').innerHTML = `<button class="btn hot" data-bulk="apply">Apply &amp; submit</button><button class="btn" data-bulk="queue">Add to queue</button><button class="btn" data-bulk="evaluate">Mark Evaluated</button>${skippedTab ? '' : '<button class="btn" data-bulk="skip">Skip</button>'}`;
  $('#bulk').classList.toggle('show', S.view === 'jobs' && S.picked.size > 0);
}

function exportCsv() {
  const rows = rowsFor();
  const cols = ['id', 'region', 'company', 'title', 'location', 'workplace', 'salary', 'lpa', 'fit', 'reason', 'posted', 'found', 'source', 'view', 'url'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.map((c) => (c === 'fit' ? 'score' : c)).join(','), ...rows.map((r) => cols.map((c) => q(c === 'reason' ? r.fitInfo?.reason : r[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `jobs-${S.region}-${S.list}-${D.today}.csv`;
  a.click();
}

// ---------- job drawer ----------
function renderDrawer(id) {
  const j = D.jobs.find((x) => x.id === id);
  if (!j) return closeAll();
  S.drawerJob = id;
  const [pc, pt] = jobPill(j);
  const P = D.profileInfo;
  const f = j.fitInfo;
  $('#drawer').innerHTML = `
    <header>
      <div style="display:flex;gap:8px;align-items:center">${RPILL(j.region)}<span class="mono muted">pipeline #${j.id}</span><button class="iconbtn" data-close style="margin-left:auto">✕</button></div>
      <h2>${esc(j.title)}</h2>
      <a class="co" href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.company)} · open posting ${ext}</a>
    </header>
    <div class="body">
      <dl class="kv"><dt>Location</dt><dd>${esc(j.location)}</dd><dt>Mode</dt><dd>${esc(j.workplace)}</dd><dt>Salary</dt><dd>${esc(j.salary || 'not posted')}${j.salary_lpa ? ` <span class="muted mono">≈ ${j.salary_lpa} LPA</span>` : ''}</dd><dt>Posted</dt><dd>${fmtDay(j.posted)}${j.posted_days != null ? ` <span class="muted">(${j.posted_days}d ago)</span>` : ''}</dd><dt>Found</dt><dd>${fmtDay(j.found)}</dd><dt>Source</dt><dd class="mono">${esc(j.source)}</dd><dt>Lists</dt><dd>${j.inBasic ? '<span class="pill ok">basic</span> ' : '<span class="pill line">not in basic</span> '}${j.inAdvanced ? '<span class="pill ok">advanced</span>' : ''}</dd><dt>Status</dt><dd><span class="pill ${pc}">${esc(pt)}</span></dd>
</dl>
      <div><div class="kicker">Fit ${f?.dims ? `<span class="pill ${f.score >= 60 ? 'ok' : f.score >= 45 ? 'warn' : 'bad'}">${f.score}/100 · ${esc(f.band || '')}</span> <span class="mono muted">${esc(f.model || '')}${f.jd ? '' : ' · no description'}</span>` : ''}</div>
        ${f?.dims ? `<div class="chips" style="margin-top:6px"><span class="chip">Technical ${f.dims.technical}</span><span class="chip">Experience ${f.dims.experience}</span><span class="chip ${f.dims.discrepancy < 60 ? 'neg' : ''}">Discrepancy ${f.dims.discrepancy} <span class="muted">(100 = none)</span></span></div>
        <div class="note" style="margin-top:6px">${esc(f.reason)}</div>
        ${f.discrepancies?.length ? `<ul class="note" style="margin:6px 0 0;padding-left:18px">${f.discrepancies.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        ${f.matched || f.missing || f.similar ? `<div class="note muted" style="margin-top:6px">${f.matched ? `Has: ${esc(f.matched)}. ` : ''}${f.missing && f.missing !== 'none' ? `Missing: ${esc(f.missing)}. ` : ''}${f.similar && f.similar !== 'none' ? `Similar work: ${esc(f.similar)}.` : ''}</div>` : ''}` : '<div class="note">Not scored yet. Press <b>Apply soft filtering</b> on the list to score the jobs it shows.</div>'}
      ${(j.hard || []).length ? `<div><div class="kicker">Hard filters it fails</div><div class="hardlist">${j.hard.map((d) => { const off = (D.filtersOff || []).includes(d.key); return `<div><span class="pill ${off ? 'line' : 'bad'}">${esc(hardLabel(d.key))}${off ? ' · off' : ''}</span> <span class="mono muted">${advKeys().includes(d.key) ? 'advanced' : 'basic'}</span> ${esc(d.why)}${d.evidence ? `<div class="ev">${esc(d.evidence)}</div>` : ''}</div>`; }).join('')}</div></div>` : ''}
      <div><div class="kicker">What applying will use</div><div class="chips">
        <span class="chip ${P?.resume ? '' : 'neg'}">Résumé ${P?.resume ? '✓ ' + esc(P.resume.file) : 'missing'}</span>
        <span class="chip">${plural(P?.answers.length || 0, 'saved answer')}</span>
        ${(P?.missing || []).map((m) => `<span class="chip neg">${esc(m.label)} ?</span>`).join('')}
      </div>${P?.missing.length ? '<div class="note" style="margin-top:6px">Forms that ask these will stop and ask you. Fill them on the Profile page to avoid stops.</div>' : ''}</div>
      <div class="field"><label>Note</label><textarea rows="3" id="jobNote" placeholder="Anything to remember about this job">${esc(j.note)}</textarea></div>
    </div>
    <footer>
      ${selectable(j) ? `<button class="btn hot" data-dj="apply">Apply &amp; submit</button><button class="btn" data-dj="queue">Add to queue</button>${j.view === 'new' ? '<button class="btn" data-dj="evaluate">Mark Evaluated</button>' : ''}<button class="btn ghost" data-dj="skip">Skip</button>` : ''}
      ${j.view === 'skipped' ? '<button class="btn" data-dj="unskip">Restore</button>' : ''}
      ${j.view === 'queued' ? '<button class="btn" data-view-link="queue">Open in queue</button>' : ''}
      <button class="btn ghost" data-dj="claude" style="margin-left:auto"><span style="color:var(--accent)">✳</span> Ask Claude</button>
    </footer>`;
  $('#drawer').classList.add('on'); $('#scrim').classList.add('on');
}

// ---------- modal ----------
function dialog({ kicker = '', title, body, actions = [], onMount }) {
  const m = $('#modal');
  m.innerHTML = `<header>${kicker ? `<div class="kicker">${kicker}</div>` : ''}<h2>${title}</h2></header><div class="body">${body}</div>
    <footer>${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-ma="${i}" ${a.style ? `style="${a.style}"` : ''}>${a.label}</button>`).join('')}</footer>`;
  $$('[data-ma]', m).forEach((b) => (b.onclick = async () => {
    const a = actions[+b.dataset.ma];
    if (!a.onClick) return closeAll();
    b.disabled = true; b.innerHTML = '<span class="spin"></span> ' + b.innerHTML;
    const keep = await a.onClick(m);
    if (keep === false) { b.disabled = false; b.querySelector('.spin')?.remove(); } else closeAll();
  }));
  m.classList.add('on'); $('#scrim').classList.add('on'); $('#bulk').classList.remove('show');
  onMount?.(m);
}
function closeAll() {
  ['drawer', 'scrim', 'modal'].forEach((i) => $('#' + i).classList.remove('on'));
  S.drawerJob = null;
  syncBulk();
}
function closeMenus() { $$('.menu').forEach((m) => m.classList.remove('on')); $('#gresults').classList.remove('on'); }

function confirmApply(jobs) {
  if (!jobs.length) return;
  const other = D.window.profile && D.window.profile !== D.profile;
  dialog({
    kicker: `Apply &amp; submit · profile ${esc(D.profile)}`,
    title: `Submit ${plural(jobs.length, 'application')}?`,
    body: `<div>The dashboard opens each posting in the browser window, fills the form from your profile and saved answers, uploads your résumé and <b>submits it</b>. Your click here is the yes for exactly these jobs.</div>
      ${other ? `<div class="note" style="color:var(--bad)">The apply window is open for profile ${esc(D.window.profile)}. Close it first (Apply queue → Close window), or these jobs will fail.</div>` : ''}
      <div class="mlist">${jobs.map((j) => `<div>${RPILL(j.region)}<b>${esc(j.company)}</b>${esc(j.title)} ${j.fit != null ? `<span class="pill line">fit ${j.fit}/100</span>` : ''}<span class="mono">#${j.id}</span></div>`).join('')}</div>
      <div><div class="kicker" style="margin-bottom:8px">It stops that job and asks you when</div><div class="stops"><div><b>?</b>A required question has no saved answer</div><div><b>◎</b>A captcha or bot check appears</div><div><b>⎆</b>The site wants a login or account</div><div><b>!</b>The result is unclear or the page shows errors</div></div></div>`,
    actions: [{ label: 'Cancel' }, { label: `Fill &amp; submit ${jobs.length}`, cls: 'hot', onClick: async () => { const r = await act('/api/queue/add', { ids: jobs.map((j) => j.id), confirm: true }); if (r) { S.picked.clear(); show('queue'); } } }],
  });
}

// ================= QUEUE =================
VIEWS.queue = () => {
  const items = myQueue();
  const by = (s) => items.filter((i) => i.state === s);
  const done = by('submitted').length + by('failed').length;
  const total = items.length;
  const unconf = by('queued').filter((i) => !i.confirmed);
  const seg = (n, c) => (total ? `<i style="width:${(n / total) * 100}%;background:${c}"></i>` : '');
  const working = by('filling');
  const status = D.queue.paused ? 'paused' : working.length ? 'running' : by('queued').some((i) => i.confirmed) ? 'starting' : 'idle';
  const lane = (title, list, opts = {}) => `<div class="lane ${opts.attn && list.length ? 'attn' : ''}"><div class="lane-h" style="${opts.color ? `color:${opts.color}` : ''}">${opts.spin && list.length ? '<span class="spin"></span>' : ''}${title}<span class="n">${list.length}</span></div>${opts.top || ''}${list.map(qCard).join('') || `<div class="note" style="padding:8px 4px">${opts.empty || '—'}</div>`}</div>`;
  $('#v-queue').innerHTML = `
    <div class="ph"><div>
      <div class="kicker">profile ${esc(D.profile || '—')} · queue ${status}${D.window.profile ? ` · window open for ${esc(D.window.profile)}` : ''}</div>
      <h1>Apply queue</h1>
      <div class="sub">Each confirmed job is opened in the browser window, filled from your profile and saved answers, and submitted. When something isn’t covered (a required question with no saved answer, a captcha, a login, an unclear result) that job waits under <b>Needs you</b> and the queue moves on.</div></div>
      <div class="acts"><button class="btn" data-qa="show-window" ${D.window.profile ? '' : 'disabled'}>Show browser window</button><button class="btn" data-qa="pause">${D.queue.paused ? 'Resume' : 'Pause'}</button><button class="btn" data-qa="clear" ${done ? '' : 'disabled'}>Clear finished</button><button class="btn" data-qa="close-window" style="color:var(--bad)" ${D.window.profile ? '' : 'disabled'}>Close window</button></div>
    </div>
    ${total ? `<div class="card runbar"><div><div class="big">${done} / ${total}</div><div class="mono muted">finished</div></div>
      <div class="prog">${seg(by('submitted').length, 'var(--ok)')}${seg(working.length, 'var(--ink)')}${seg(by('needs').length, 'var(--accent)')}${seg(by('failed').length, 'var(--bad)')}</div>
      <div class="legend" style="margin:0"><span><i class="dot" style="background:var(--ok)"></i>${by('submitted').length} submitted</span><span><i class="dot" style="background:var(--ink)"></i>${by('filling').length} filling</span><span><i class="dot" style="background:var(--accent)"></i>${by('needs').length} need you</span><span><i class="dot" style="background:var(--bad)"></i>${by('failed').length} failed</span><span><i class="dot" style="background:var(--rule)"></i>${by('queued').length} queued</span></div></div>` : ''}
    ${total ? `<div class="lanes">
      ${lane('Queued', by('queued'), { top: unconf.length ? `<button class="btn sm hot" data-qa="confirm-all">Apply &amp; submit ${unconf.length} not confirmed</button>` : '', empty: 'Nothing waiting' })}
      ${lane('Filling', working, { spin: true, empty: 'Idle' })}
      ${lane('Needs you', by('needs'), { attn: true, color: 'var(--accent)', empty: 'Nothing needs you' })}
      ${lane('Submitted', by('submitted'), { color: 'var(--ok)' })}
      ${lane('Failed', by('failed'), { color: 'var(--bad)' })}
    </div>` : `<div class="empty"><b>The queue is empty</b>Select jobs in the India or Rest of world list and press Apply &amp; submit.<br><button class="btn" data-view-link="jobs" data-region="india">Open India list</button></div>`}`;
};

function qCard(i) {
  const busy = S.busy[i.qid];
  const B = (a, label, cls = '') => `<button class="btn sm ${cls}" data-q="${a}" data-qid="${i.qid}" ${busy ? 'disabled' : ''}>${busy === a ? '<span class="spin"></span> ' : ''}${label}</button>`;
  const head = `<div class="h"><a class="co" href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.company)}</a>${RPILL(i.region)}${i.state === 'submitted' ? '<span class="pill ok" style="margin-left:auto">✓</span>' : ''}</div><div class="role">${esc(i.title)}</div>`;
  let body = '';
  if (i.state === 'queued') {
    body = `<div class="meta">${esc(i.source)} · #${i.jobId}</div>${i.confirmed ? '<div class="meta">confirmed · waiting</div>' : `<span class="pill warn" style="align-self:flex-start">not confirmed</span><div class="act">${B('confirm', 'Apply &amp; submit', 'hot')}${B('remove', 'Remove', 'ghost')}</div>`}`;
  } else if (i.state === 'filling') {
    body = `<div class="meta"><span class="spin"></span> ${esc(i.step || 'working')}</div>`;
  } else if (i.state === 'needs') {
    const n = i.needs || {};
    const qs = n.kind === 'question' ? (n.questions || []).map((q, k) => qInput(i, q, k)).join('') : '';
    const acts = n.kind === 'question' ? B('answer', 'Answer &amp; continue', 'primary') + B('show', 'Show window') + B('skip', 'Skip job', 'ghost')
      : n.kind === 'review' ? B('review-ok', 'Submit now', 'primary') + B('went-through', 'It went through') + B('show', 'Show window') + B('skip', 'Skip', 'ghost')
      : n.kind === 'unconfirmed' ? B('went-through', 'It went through', 'primary') + B('show', 'Show window') + B('continue', 'Submit again') + B('skip', 'Skip', 'ghost')
      : n.retry ? B('retry', 'Retry', 'primary') + B('skip', 'Skip', 'ghost')
      : B('continue', 'Continue', 'primary') + B('show', 'Show window') + B('skip', 'Skip', 'ghost');
    body = `<div class="askbox"><span class="mono muted" style="font-size:11px">${esc({ question: 'questions not in your answers', captcha: 'captcha', login: 'sign-in needed', unconfirmed: 'not confirmed', errors: 'errors on page', check: 'look at the window', review: 'draft site script: review first' }[n.kind] || n.kind || '').toUpperCase()}</span>
      <span>${esc(n.message || '')}</span>${qs}${n.shot ? `<a class="note" href="/api/file?p=${encodeURIComponent(n.shot.split('/data/')[1] || '')}" target="_blank">screenshot ↗</a>` : ''}<div class="act">${acts}</div></div>`;
  } else if (i.state === 'submitted') {
    body = `<div class="meta">${fmtDay(i.submittedAt)} ${i.submittedAt ? hm(i.submittedAt) : ''} · tracked as Applied</div>
      <div class="act">${i.shot ? `<a class="btn sm ghost" href="/api/file?p=${encodeURIComponent(i.shot.split('/data/')[1] || '')}" target="_blank">Screenshot</a>` : ''}</div>
      ${i.sent?.length ? `<details class="sent"><summary>What was sent (${i.sent.length})</summary>${i.sent.map((s) => `<div><b>${esc(s.label)}</b>: ${esc(s.value)}</div>`).join('')}${i.leftEmpty?.length ? `<div class="muted">left empty: ${esc(i.leftEmpty.join(' · '))}</div>` : ''}</details>` : ''}`;
  } else if (i.state === 'failed') {
    body = `<div class="meta" style="color:var(--bad)">${esc(i.error || 'failed')}</div><div class="act">${B('retry', 'Retry')}${B('remove', 'Remove', 'ghost')}</div>`;
  }
  return `<div class="qc">${head}${body}</div>`;
}

function qInput(item, q, k) {
  const key = `${item.qid}-${k}`;
  let ctl;
  if (q.type === 'file') ctl = '<span class="note">Upload this file yourself in the browser window.</span>';
  else if (q.options?.length) ctl = `<select data-k="${key}"><option value="">Choose…</option>${q.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`;
  else if (q.type === 'textarea') ctl = `<textarea rows="3" data-k="${key}"></textarea>`;
  else ctl = `<input type="text" data-k="${key}">`;
  return `<div class="qq"><span class="l">${esc(q.label.replace(/\s*[*✱]\s*$/, ''))}${q.required ? ' <span style="color:var(--accent)">*</span>' : ''}</span>${ctl}
    ${q.type === 'file' ? '' : `<label class="saveas"><input type="checkbox" data-k="${key}-save" checked> save as <input type="text" data-k="${key}-phrase" value="${esc(q.phrase)}" title="Saved answers match any question containing this phrase"></label>`}</div>`;
}

async function queueAction(qid, a) {
  if (a === 'confirm') {
    const i = D.queue.items.find((x) => x.qid === qid);
    return confirmQueued([i]);
  }
  let body = { qid, action: a };
  if (a === 'answer') {
    const i = D.queue.items.find((x) => x.qid === qid);
    body.answers = (i.needs?.questions || []).map((q, k) => {
      const key = `${qid}-${k}`;
      return { i: k, value: $(`[data-k="${key}"]`)?.value || '', save: !!$(`[data-k="${key}-save"]`)?.checked, phrase: $(`[data-k="${key}-phrase"]`)?.value || '' };
    }).filter((x) => x.value.trim());
    if (!body.answers.length) return toast('Fill in at least one answer', true);
  }
  if (a === 'review-ok') {
    const i = D.queue.items.find((x) => x.qid === qid);
    if (!confirm(`Submit ${i.company} · ${i.title} now?\n\nLook at the form in the browser window first: this site's script is still a draft.`)) return;
  }
  if (a === 'continue' && D.queue.items.find((x) => x.qid === qid)?.needs?.kind === 'unconfirmed' && !confirm('Submit this application again? Only do this if the window shows it was NOT sent.')) return;
  S.busy[qid] = a;
  render();
  await act('/api/queue/action', body);
  delete S.busy[qid];
  render();
}
function confirmQueued(items) {
  dialog({
    kicker: `Apply &amp; submit · profile ${esc(D.profile)}`, title: `Submit ${plural(items.length, 'application')}?`,
    body: `<div>These were added to the queue without a yes. Confirming lets the dashboard fill and <b>submit</b> them.</div><div class="mlist">${items.map((i) => `<div>${RPILL(i.region)}<b>${esc(i.company)}</b>${esc(i.title)}<span class="mono">#${i.jobId}</span></div>`).join('')}</div>`,
    actions: [{ label: 'Cancel' }, { label: `Fill &amp; submit ${items.length}`, cls: 'hot', onClick: () => act('/api/queue/confirm', { qids: items.map((i) => i.qid) }) }],
  });
}

// ================= APPLICATIONS =================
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

function appDialog(id) {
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
function addAppDialog() {
  dialog({
    kicker: `profile ${esc(D.profile)}`, title: 'Add an application',
    body: `<div class="dlg-form"><div class="field"><label>Company *</label><input id="naCo"></div><div class="field"><label>Role *</label><input id="naRole"></div>
      <div class="field full"><label>Posting URL</label><input id="naUrl" placeholder="https://"></div><div class="field"><label>Location</label><input id="naLoc"></div>
      <div class="field"><label>Status</label><select id="naSt">${D.states.filter((s) => s !== 'SKIP').map((s) => `<option ${s === 'Applied' ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field full"><label>Note</label><input id="naNote"></div></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Add', cls: 'primary', onClick: async (m) => (await act('/api/apps/add', { company: $('#naCo', m).value.trim(), role: $('#naRole', m).value.trim(), url: $('#naUrl', m).value.trim(), location: $('#naLoc', m).value.trim(), status: $('#naSt', m).value, note: $('#naNote', m).value.trim() }, 'Added')) ? undefined : false }],
  });
}

// ================= FILTERS =================
function ensureDrafts() {
  if (!S.draftLists) S.draftLists = structuredClone(D.lists);
  if (!S.draftSearch) S.draftSearch = structuredClone(D.search);
}
const nodeAt = (r, kind, path) => path.reduce((g, i) => g.rules[i], S.draftLists[r][kind]);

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
      <div class="kicker" style="margin:0">Advanced filter · applied on top of basic, plus the description rules${(D.filtersOff || []).filter((k) => advKeys().includes(k)).length ? ` (${(D.filtersOff || []).filter((k) => advKeys().includes(k)).length} off)` : ''} · <a href="#" data-view-link="jobs" data-region="${r}">switch them on the ${r === 'india' ? 'India' : 'World'} page</a></div><div class="rb ${S.draftLists[r].advanced.rules.length ? '' : 'draft'}">${groupHtml(r, 'advanced', S.draftLists[r].advanced, [])}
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
function updatePreviewCounts() {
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
function filtersChanged(structural, which = 'lists') {
  if (which === 'lists') S.listsDirty = true; else S.searchDirty = true;
  if (structural) preserve(() => VIEWS.filters()); else { updatePreviewCounts(); if (which === 'lists') schedulePreview(); }
}

// ================= SCAN =================
VIEWS.scan = () => {
  const o = S.scanOpts, src = D.sources, st = D.settings;
  const r0 = D.runs[0];
  const drops = r0 ? Object.fromEntries((r0.dropped || '').split(' ').filter(Boolean).map((x) => x.split('=')).map(([k, v]) => [k, Number(v)])) : {};
  const dropTotal = Object.values(drops).reduce((a, b) => a + b, 0) || 1;
  const DC = { title: '#BDB4A0', location: 'var(--warn)', remote_region: 'var(--bad)', too_old: 'var(--ink)', salary: 'var(--world)' };
  const lines = D.scan.running ? (S.scanLines || D.scan.lines) : D.scan.last?.output || [];
  const tg = (k, l, on) => `<span class="toggle ${on ? 'on' : ''}" data-so="${k}"><i></i>${l}</span>`;
  $('#v-scan').innerHTML = `
    <div class="ph"><div><div class="kicker">npm run scan</div><h1>Sources &amp; scan</h1>
      <div class="sub">A scan reads every enabled source, applies the scan filters, splits matches into India and rest of world, and adds only jobs it hasn’t seen.</div></div></div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h3>Run a scan</h3>${D.scan.running ? '<span class="pill warn"><span class="spin"></span> running</span>' : ''}</div>
        <div class="card-b" style="display:flex;flex-direction:column;gap:16px">
          <div class="formgrid" style="grid-template-columns:1fr 1fr">
            <div class="field"><label>Sources</label><select data-sk="source"><option value="all" ${o.source === 'all' ? 'selected' : ''}>All enabled (${src.companiesOn} companies, ${src.boardsOn} boards${src.sitesOn ? ', Job Sites' : ''})</option><option value="ats" ${o.source === 'ats' ? 'selected' : ''}>Company ATS boards only</option><option value="boards" ${o.source === 'boards' ? 'selected' : ''}>Job boards only</option><option value="sites" ${o.source === 'sites' || o.source === 'jobspy' ? 'selected' : ''}>Job Sites only (Indeed, Naukri, LinkedIn)</option></select></div>
            <div class="field"><label>Only one company</label><input data-sk="company" value="${esc(o.company)}" placeholder="e.g. Deepgram (optional)"></div>
          </div>
          <div style="display:flex;gap:22px;flex-wrap:wrap">${tg('dryRun', 'Dry run (save nothing)', o.dryRun)}${tg('why', 'Explain drops (--why)', o.why)}<span class="toggle" title="Comes with the Claude integration" style="opacity:.45;cursor:not-allowed"><i></i>Score new jobs with Claude</span></div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${D.scan.running ? '<button class="btn" data-sa="stop" style="color:var(--bad)">Stop scan</button>' : '<button class="btn hot" data-sa="run">Run scan now</button>'}
            <span class="sep" style="width:1px;height:22px;background:var(--rule)"></span>
            <span class="toggle ${st.autoScan?.on ? 'on' : ''}" data-sa="auto"><i></i>Scan daily at</span><input type="time" data-sa-time value="${esc(st.autoScan?.at || '09:00')}" class="sel" style="padding:4px 8px"><span class="note">while the dashboard runs</span></div>
        </div></div>
      <div class="card"><div class="card-h"><h3>Last scan</h3><span class="mono muted">${r0 ? `${fmtDay(r0.time)} · ${hm(r0.time)}` : 'none yet'}</span></div>
        <div class="card-b">${r0 ? `<div style="display:flex;gap:26px;margin-bottom:12px"><div><div class="preview-n">${Number(r0.found).toLocaleString()}</div><div class="mono muted">found</div></div><div><div class="preview-n">${r0.matched}</div><div class="mono muted">matched</div></div><div><div class="preview-n" style="color:var(--accent)">${r0.new}</div><div class="mono muted">new</div></div><div><div class="preview-n">${r0.errors}</div><div class="mono muted">errors</div></div></div>
          <div class="mono muted" style="font-size:11px">WHY JOBS WERE DROPPED</div>
          <div class="drops">${Object.entries(drops).map(([k, v]) => `<i style="width:${(v / dropTotal) * 100}%;background:${DC[k] || '#888'}" title="${k} ${v}"></i>`).join('')}</div>
          <div class="legend" style="flex-wrap:wrap;margin:0">${Object.entries(drops).map(([k, v]) => `<span><i class="dot" style="background:${DC[k] || '#888'}"></i>${k.replace('_', ' ')} ${v.toLocaleString()}</span>`).join('')}</div>
          ${D.scan.last?.errors?.length ? `<details class="sent" style="margin-top:10px"><summary>${D.scan.last.errors.length} source errors</summary>${D.scan.last.errors.map((e) => `<div>${esc(e)}</div>`).join('')}</details>` : ''}` : '<span class="muted">Run your first scan.</span>'}</div></div>
    </div>
    ${lines.length ? `<div class="card" style="margin-top:18px"><div class="card-h"><h3>${D.scan.running ? 'Live output' : 'Output of the last scan'}</h3></div><div class="card-b"><pre class="log" id="scanLog">${esc(lines.slice(-300).join('\n'))}</pre></div></div>` : ''}
    <div class="card" style="margin-top:18px"><div class="card-h"><h3>Sources</h3><div class="r"><button class="btn sm" data-sa="add-company">+ Add company</button></div></div>
      <table class="plain"><thead><tr><th>Source</th><th>Kind</th><th>Covers</th><th>Last scan found</th><th>Matched</th><th>Time</th><th>On</th></tr></thead><tbody>
      ${src.rows.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.kind)}</td><td>${esc(x.covers)}</td><td class="mono">${x.found == null ? '<span class="muted">—</span>' : x.found.toLocaleString()}</td><td class="mono">${x.matched ?? '—'}</td><td class="mono">${x.time ? esc(x.time) : '<span class="muted">—</span>'}</td>
        <td>${x.toggle == null ? '<span class="note">per company</span>' : `<span class="toggle ${x.toggle ? 'on' : ''}" data-src="${esc(x.id)}"><i></i></span>`}</td></tr>`).join('')}
      </tbody></table></div>
    <div class="card" style="margin-top:18px"><div class="card-h"><h3>Scan history</h3><span class="mono muted">data/scan-runs.tsv</span></div>
      <table class="plain"><thead><tr><th>When</th><th>Sources</th><th>Errors</th><th>Found</th><th>Matched</th><th>New</th><th>Dropped</th></tr></thead><tbody>
      ${D.runs.slice(0, 30).map((r) => `<tr><td class="mono">${fmtDay(r.time)} ${hm(r.time)}</td><td class="mono">${r.companies}</td><td class="mono">${r.errors}</td><td class="mono">${Number(r.found).toLocaleString()}</td><td class="mono">${r.matched}</td><td class="mono"><b>${r.new}</b></td><td class="mono muted">${esc(r.dropped)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No scans yet.</td></tr>'}
      </tbody></table></div>`;
  const pre = $('#scanLog'); if (pre) pre.scrollTop = pre.scrollHeight;
};

function addCompanyDialog() {
  dialog({
    title: 'Add a company', kicker: 'config/companies.yml',
    body: `<div class="note">Its public job board on Greenhouse, Lever, Ashby, Workable or Workday, e.g. https://jobs.ashbyhq.com/&lt;slug&gt;</div>
      <div class="dlg-form"><div class="field"><label>Company</label><input id="acName"></div><div class="field"><label>Notes</label><input id="acNotes" placeholder="optional"></div><div class="field full"><label>Careers board URL</label><input id="acUrl" placeholder="https://"></div></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Add', cls: 'primary', onClick: async (m) => ((await act('/api/companies/add', { name: $('#acName', m).value.trim(), careers_url: $('#acUrl', m).value.trim(), notes: $('#acNotes', m).value.trim() }, 'Added. It is scanned next time.')) ? undefined : false) }],
  });
}

// ================= PROFILE =================
const CAND = [['full_name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['location', 'Location'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['portfolio', 'Portfolio'], ['current_company', 'Current company'], ['current_title', 'Current title'], ['years_experience', 'Years of experience'], ['notice_period', 'Notice period'], ['current_ctc_lpa', 'Current CTC (LPA)'], ['expected_ctc_lpa', 'Expected CTC (LPA)'], ['work_authorization', 'Work authorization']];
VIEWS.profile = () => {
  const P = D.profileInfo;
  if (!P) {
    $('#v-profile').innerHTML = `<div class="ph"><div><h1>Profile &amp; answers</h1></div></div><div class="empty"><b>No profile yet</b>A profile holds one person’s details, CV, résumé and saved answers.<br><button class="btn primary" data-pa="new">Create a profile</button></div>`;
    return;
  }
  const c = P.candidate;
  const miss = new Set(P.missing.map((m) => m.key));
  $('#v-profile').innerHTML = `
    <div class="ph"><div><div class="kicker">profiles/${esc(P.name)}</div><h1>Profile &amp; answers</h1>
      <div class="sub">What forms are filled with. Anything not here stops the apply queue and asks you once; tick “save” and it never asks again.</div></div>
      <div class="acts"><button class="btn" data-pa="new">+ New profile</button></div></div>
    <div class="grid3" style="margin-bottom:18px">
      <div class="card"><div class="card-h"><h3>Résumé &amp; CV</h3>${P.cv ? '<span class="pill ok">cv.md</span>' : '<span class="pill warn">no cv.md</span>'}</div><div class="card-b">
        <div style="display:flex;gap:12px;align-items:center"><div class="srcico" style="background:var(--bad);width:38px;height:46px;border-radius:4px">PDF</div><div><b>${P.resume ? esc(P.resume.file) : 'no résumé'}</b><div class="mono muted">${P.resume ? 'updated ' + fmtDay(P.resume.mtime) : 'upload a PDF'}${P.cv ? ` · cv.md ${fmtDay(P.cv.mtime)}` : ''}</div></div></div>
        <div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap"><label class="btn sm">Replace PDF<input type="file" accept="application/pdf" id="resumeFile" hidden></label><button class="btn sm" data-pa="extract">Extract text</button></div>
        <div class="note" style="margin-top:10px">Turning the text into cv.md is CV intake, done by Claude (next step).</div>
        ${S.cvOutput ? `<pre class="log" style="margin-top:10px;max-height:200px">${esc(S.cvOutput)}</pre>` : ''}
      </div></div>
      <div class="card" style="${P.missing.length ? 'border-color:#EFC6B3' : ''}"><div class="card-h"><h3>Missing facts</h3><span class="pill ${P.missing.length ? 'hot' : 'ok'}">${P.missing.length}</span></div><div class="card-b">
        <div class="note" style="margin-bottom:10px">${P.missing.length ? 'Forms often ask these. Fill them so the queue doesn’t stop.' : 'All the usual facts are filled in.'}</div>
        <div class="chips">${P.missing.map((m) => `<button class="chip neg" data-edit-cand="${m.key}">${esc(m.label)} →</button>`).join('')}</div>
      </div></div>
      <div class="card"><div class="card-h"><h3>Targeting</h3><span class="mono muted">profile.yml</span></div><div class="card-b">
        <dl class="kv"><dt>Roles</dt><dd>${esc((P.target.roles || []).join(', ') || '—')}</dd><dt>Work mode</dt><dd>${esc(P.target.work_mode || '—')}</dd><dt>Min salary</dt><dd>${esc(P.target.min_salary_lpa || '—')} LPA</dd><dt>Blocklist</dt><dd>${esc(P.blocklist.join(', ') || '—')}</dd></dl>
      </div></div>
    </div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h3>Details for forms</h3><span class="mono muted">profile.yml → candidate</span></div><div class="card-b">
        ${CAND.map(([k, l]) => S.editCand === k
          ? `<div class="cand"><span class="k">${l}</span><input data-k="cand-${k}" value="${esc(c[k])}" autofocus><span style="display:flex;gap:4px"><button class="iconbtn" data-pa="cand-save" data-key="${k}" title="Save">✓</button><button class="iconbtn" data-pa="cand-cancel" title="Cancel">✕</button></span></div>`
          : `<div class="cand ${miss.has(k) ? 'miss' : ''}"><span class="k">${l}</span><span class="v">${esc(c[k]) || (miss.has(k) ? 'not set' : '<span class="muted">—</span>')}</span><button class="btn sm ghost" data-edit-cand="${k}">Edit</button></div>`).join('')}
      </div></div>
      <div class="card"><div class="card-h"><h3>Saved answers</h3><span class="mono muted">answers.yml · ${P.answers.length}</span></div><div class="card-b">
        <div class="ans" style="grid-template-columns:1fr 1.2fr 110px;padding-top:0"><input data-k="na-q" placeholder="question phrase(s), a | b" class="sel"><input data-k="na-a" placeholder="answer" class="sel"><button class="btn sm primary" data-pa="ans-add">Add</button></div>
        ${P.answers.map((a, i) => S.editAns === i
          ? `<div class="ans"><input data-k="ea-q-${i}" class="sel" value="${esc(a.q.join(' | '))}"><input data-k="ea-a-${i}" class="sel" value="${esc(a.a)}"><span style="display:flex;gap:4px"><button class="btn sm primary" data-pa="ans-save" data-i="${i}">Save</button><button class="btn sm ghost" data-pa="ans-cancel">✕</button></span></div>`
          : `<div class="ans"><span class="q">${esc(a.q.join(' | '))}</span><span class="a">${esc(a.a)}</span><span style="display:flex;gap:4px"><button class="btn sm ghost" data-pa="ans-edit" data-i="${i}">Edit</button><button class="btn sm ghost" data-pa="ans-del" data-i="${i}" style="color:var(--bad)">Delete</button></span></div>`).join('') || '<div class="note" style="padding:10px 0">No saved answers yet. They are added when you answer a question in the apply queue with “save” ticked.</div>'}
        <div class="note" style="margin-top:8px">A phrase matches any form question that contains it (case and punctuation ignored).</div>
      </div></div>
    </div>`;
};

function newProfileDialog() {
  dialog({
    title: 'New profile', kicker: 'profiles/&lt;name&gt;',
    body: `<div class="note">One profile per person. Starts from profiles/example; then upload a résumé and fill in the details.</div><div class="field"><label>Name (lower-case, no spaces)</label><input id="npName" placeholder="e.g. asha"></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Create', cls: 'primary', onClick: async (m) => ((await act('/api/profile/new', { name: $('#npName', m).value.trim() }, 'Profile created')) ? show('profile') : false) }],
  });
}

// ================= ACTIVITY =================
VIEWS.activity = () => {
  const f = S.actFilter;
  const list = D.activity.filter((e) => !f || e.who === f);
  $('#v-activity').innerHTML = `
    <div class="ph"><div><div class="kicker">data/activity.jsonl</div><h1>Activity log</h1><div class="sub">Everything you, the apply queue and the scanner did from the dashboard.</div></div>
      <div class="acts"><div class="seg" data-seg="actFilter">${[['', 'All'], ['you', 'You'], ['runner', 'Apply queue'], ['scan', 'Scans'], ['system', 'System'], ['claude', 'Claude']].map(([v, l]) => `<button data-v="${v}" class="${f === v ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
    <div class="card"><div class="card-b feed" style="font-size:13px">${feedRows(list) || '<span class="muted">Nothing yet.</span>'}</div></div>`;
};

// ================= CLAUDE CHAT (design only) =================
function refOptions() {
  const lists = ['india', 'world'].flatMap((r) => [['basic', 'Basic'], ['adv', 'Advanced']].map(([l, n]) => ({ type: 'list', id: `${r}:${l}`, label: `${r === 'india' ? 'India' : 'World'} ${n} list`, n: regionJobs(r).filter((j) => inList(j, l)).length })));
  const jobs = D.jobs.filter((j) => j.inBasic && j.view === 'new').sort((a, b) => (b.found || '').localeCompare(a.found || '')).slice(0, 8).map((j) => ({ type: 'job', id: j.id, label: `${j.company} · ${j.title}` }));
  return [
    ['Lists', lists],
    ['Apply', [{ type: 'queue', id: 'queue', label: 'Apply queue', n: myQueue().length }, { type: 'apps', id: 'apps', label: 'Applications', n: D.apps.length }]],
    ['Setup', [{ type: 'profile', id: D.profile, label: `Profile ${D.profile}` }, { type: 'filters', id: 'filters', label: 'Filters & rules' }, { type: 'scan', id: 'scan', label: 'Last scan' }]],
    ['Jobs', jobs],
  ];
}
function renderChat() {
  $('#chat').classList.toggle('on', S.chatOpen);
  $('#chatToggle').classList.toggle('on', S.chatOpen);
  if (!S.chatOpen) return;
  $('#chatRefs').innerHTML = S.refs.length ? S.refs.map((r, i) => `<span class="ref"><b>@</b>${esc(r.label)} <x data-unref="${i}">×</x></span>`).join('') : '<span class="note">No references. Add jobs, lists or the queue with @ Reference.</span>';
  const intro = `<div class="msg cl"><div class="who">Claude</div><div class="bubble">I’ll work on top of this dashboard: your lists, the apply queue, applications, profile and filters. Reference anything with <b>@</b> and ask. <br><br><span class="muted">Not connected yet. This panel goes live in the next step.</span></div></div>
    <div class="suggest">${['Which jobs in my India basic list fit my CV best?', 'Draft answers for the questions waiting in the apply queue', 'Why was a company dropped in the last scan?', 'Suggest advanced rules for the World list'].map((s) => `<button data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
  $('#chatBody').innerHTML = intro + S.chat.map((m) => `<div class="msg ${m.me ? 'me' : 'cl'}"><div class="who">${m.me ? 'You' : 'Claude'}</div><div class="bubble">${esc(m.text)}</div>${m.refs?.length ? `<div class="refs">${m.refs.map((r) => `<span class="ref"><b>@</b>${esc(r.label)}</span>`).join('')}</div>` : ''}</div>`).join('');
  $('#chatBody').scrollTop = $('#chatBody').scrollHeight;
  const opts = refOptions();
  $('#refMenu').innerHTML = opts.map(([h, xs]) => xs.length ? `<h6>${h}</h6>${xs.map((x) => `<button data-ref='${esc(JSON.stringify(x))}'>${esc(x.label)}${x.n != null ? ` <span class="mono muted" style="margin-left:auto">${x.n}</span>` : ''}</button>`).join('')}` : '').join('');
}
function addRef(r) { if (!S.refs.some((x) => x.type === r.type && x.id === r.id)) S.refs.push(r); }
function openChat(ref) { S.chatOpen = true; if (ref) addRef(ref); renderChat(); $('#chatInput').focus(); }
function sendChat() {
  const t = $('#chatInput').value.trim();
  if (!t) return;
  S.chat.push({ me: true, text: t, refs: [...S.refs] });
  S.chat.push({ me: false, text: 'Claude isn’t connected yet. Once it is, it will answer here using the references above.' });
  $('#chatInput').value = '';
  renderChat();
}

// ================= events =================
document.addEventListener('click', async (e) => {
  const t = e.target;
  // menus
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

  // jobs page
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
  if (bk) {
    const ids = [...S.picked];
    const a = bk.dataset.bulk;
    if (a === 'apply') return confirmApply(D.jobs.filter((j) => S.picked.has(j.id)));
    const r = a === 'queue' ? await act('/api/queue/add', { ids, confirm: false }, `Added ${plural(ids.length, 'job')} to the queue (not confirmed)`)
      : await act(`/api/jobs/${a}`, { ids }, a === 'skip' ? `Skipped ${ids.length}` : `Marked ${ids.length} Evaluated`);
    if (r) { S.picked.clear(); render(); }
    return;
  }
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
  // queue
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

  // applications
  if (t.closest('[data-a="add-app"]')) return addAppDialog();
  const aj = t.closest('[data-apply-job]');
  if (aj) { const j = D.jobs.find((x) => x.id === aj.dataset.applyJob); return j && confirmApply([j]); }
  const ap = t.closest('[data-app]');
  if (ap && !t.closest('a')) return appDialog(ap.dataset.app);

  // filters
  const fa = t.closest('[data-fa]');
  if (fa) {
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
  const chd = t.closest('[data-chip-del]');
  if (chd) { const [k, i] = chd.dataset.chipDel.split(':'); S.draftSearch[k].splice(+i, 1); return filtersChanged(true, 'search'); }
  const stg = t.closest('[data-st]');
  if (stg) { S.draftSearch[stg.dataset.st] = !S.draftSearch[stg.dataset.st]; return filtersChanged(true, 'search'); }

  // scan
  const so = t.closest('[data-so]');
  if (so) { S.scanOpts[so.dataset.so] = !S.scanOpts[so.dataset.so]; return render(); }
  const sa = t.closest('[data-sa]');
  if (sa) {
    const a = sa.dataset.sa;
    if (a === 'run') { S.scanLines = []; return act('/api/scan/run', S.scanOpts, 'Scan started'); }
    if (a === 'stop') return act('/api/scan/stop', {}, 'Stopping scan');
    if (a === 'auto') return act('/api/settings', { autoScan: { on: !D.settings.autoScan?.on, at: $('[data-sa-time]').value } }, D.settings.autoScan?.on ? 'Daily scan off' : `Daily scan at ${$('[data-sa-time]').value}`);
    if (a === 'add-company') return addCompanyDialog();
  }
  const srcT = t.closest('[data-src]');
  if (srcT) return act('/api/sources/toggle', { id: srcT.dataset.src, on: !srcT.classList.contains('on') });
  if (t.closest('#topScan')) {
    if (D.scan.running) return act('/api/scan/stop', {}, 'Stopping scan');
    S.scanLines = []; await act('/api/scan/run', { source: 'all' }, 'Scan started'); return show('scan');
  }

  // profile
  const ec = t.closest('[data-edit-cand]');
  if (ec) { S.editCand = ec.dataset.editCand; if (S.view !== 'profile') show('profile'); else render(); $(`[data-k="cand-${S.editCand}"]`)?.focus(); return; }
  const pa = t.closest('[data-pa]');
  if (pa) {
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

  // chat
  if (t.closest('#chatToggle')) { S.chatOpen = !S.chatOpen; return renderChat(); }
  if (t.closest('#chatClose')) { S.chatOpen = false; return renderChat(); }
  if (t.closest('#chatSend')) return sendChat();
  const rf = t.closest('[data-ref]');
  if (rf) { addRef(JSON.parse(rf.dataset.ref)); closeMenus(); return renderChat(); }
  const ur = t.closest('[data-unref]');
  if (ur) { S.refs.splice(+ur.dataset.unref, 1); return renderChat(); }
  const sug = t.closest('[data-sug]');
  if (sug) { $('#chatInput').value = sug.dataset.sug; return $('#chatInput').focus(); }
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
  if (t.dataset.saTime !== undefined && D.settings.autoScan?.on) return act('/api/settings', { autoScan: { on: true, at: t.value } }, `Daily scan at ${t.value}`);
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

// ---------- start ----------
load().then(() => { connectEvents(); renderChat(); }).catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<div class="toast err" style="opacity:1">Could not load the dashboard: ${esc(e.message)}</div>`); });
