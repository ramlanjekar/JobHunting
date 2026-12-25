// Scan & activity page.
import { $, VIEWS, esc, fmtDay, hm } from './core.js';
import { D, S, act } from './store.js';
import { dialog } from './dialogs.js';

VIEWS.scan = () => {
  const o = S.scanOpts, src = D.sources;
  const r0 = D.runs[0];
  const drops = r0 ? Object.fromEntries((r0.dropped || '').split(' ').filter(Boolean).map((x) => x.split('=')).map(([k, v]) => [k, Number(v)])) : {};
  const dropTotal = Object.values(drops).reduce((a, b) => a + b, 0) || 1;
  const DC = { title: '#BDB4A0', title_negative: '#8F8672', title_rules: 'var(--bad)', location: 'var(--warn)', age: 'var(--ink)', salary: 'var(--world)' };
  const lines = D.scan.running ? (S.scanLines || D.scan.lines) : D.scan.last?.output || [];
  const tg = (k, l, on) => `<span class="toggle ${on ? 'on' : ''}" data-so="${k}"><i></i>${l}</span>`;
  $('#v-scan').innerHTML = `
    <div class="ph"><div><h1>Scan &amp; activity</h1>
      <div class="sub">A scan reads every enabled source, saves only new jobs that pass your search rules, splits them into India and rest of world, then reads their descriptions.</div></div></div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h3>Run a scan</h3>${D.scan.running ? '<span class="pill warn"><span class="spin"></span> running</span>' : ''}</div>
        <div class="card-b" style="display:flex;flex-direction:column;gap:16px">
          <div class="formgrid" style="grid-template-columns:1fr 1fr">
            <div class="field"><label>Where</label><select data-sk="region"><option value="" ${o.region ? '' : 'selected'}>India and rest of world</option><option value="india" ${o.region === 'india' ? 'selected' : ''}>India only (and remote open to India)</option><option value="world" ${o.region === 'world' ? 'selected' : ''}>Rest of world only</option></select></div>
            <div class="field"><label>Sources</label><select data-sk="source"><option value="all" ${o.source === 'all' ? 'selected' : ''}>All enabled (${src.companiesOn} companies, ${src.boardsOn} boards${src.sitesOn ? ', Job Sites' : ''})</option><option value="ats" ${o.source === 'ats' ? 'selected' : ''}>Company ATS boards only</option><option value="boards" ${o.source === 'boards' ? 'selected' : ''}>Job boards only</option><option value="sites" ${o.source === 'sites' || o.source === 'jobspy' ? 'selected' : ''}>Job Sites only (Indeed, Naukri, LinkedIn)</option><option value="descriptions" ${o.source === 'descriptions' ? 'selected' : ''}>No new jobs: missing descriptions only</option></select></div>
            <div class="field"><label>Only one company</label><input data-sk="company" value="${esc(o.company)}" placeholder="e.g. Deepgram (optional)"></div>
          </div>
          <div style="display:flex;gap:22px;flex-wrap:wrap">${tg('dryRun', 'Dry run (save nothing)', o.dryRun)}${tg('why', 'Explain drops (--why)', o.why)}</div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${D.scan.running ? '<button class="btn" data-sa="stop" style="color:var(--bad)">Stop scan</button>' : '<button class="btn hot" data-sa="run">Run scan now</button>'}</div>
        </div></div>
      <div class="card"><div class="card-h"><h3>Last scan</h3><span class="mono muted">${r0 ? `${fmtDay(r0.time)} · ${hm(r0.time)}` : 'none yet'}</span></div>
        <div class="card-b">${r0 ? `<div style="display:flex;gap:26px;margin-bottom:12px"><div><div class="preview-n">${Number(r0.found).toLocaleString()}</div><div class="mono muted">found</div></div><div><div class="preview-n">${r0.matched}</div><div class="mono muted">matched</div></div><div><div class="preview-n" style="color:var(--accent)">${r0.new}</div><div class="mono muted">new</div></div><div><div class="preview-n">${r0.errors}</div><div class="mono muted">errors</div></div></div>
          <div class="mono muted" style="font-size:11px">WHY JOBS WERE NOT SAVED</div>
          <div class="drops">${Object.entries(drops).map(([k, v]) => `<i style="width:${(v / dropTotal) * 100}%;background:${DC[k] || '#888'}" title="${k} ${v}"></i>`).join('')}</div>
          <div class="legend" style="flex-wrap:wrap;margin:0">${Object.entries(drops).map(([k, v]) => `<span><i class="dot" style="background:${DC[k] || '#888'}"></i>${k.replaceAll('_', ' ')} ${v.toLocaleString()}</span>`).join('')}</div>
          ${D.scan.last?.errors?.length ? `<details class="sent" style="margin-top:10px"><summary>${D.scan.last.errors.length} source errors</summary>${D.scan.last.errors.map((e) => `<div>${esc(e)}</div>`).join('')}</details>` : ''}` : '<span class="muted">Run your first scan.</span>'}</div></div>
    </div>
    ${lines.length ? `<div class="card" style="margin-top:18px"><div class="card-h"><h3>${D.scan.running ? 'Live output' : 'Output of the last scan'}</h3></div><div class="card-b"><pre class="log" id="scanLog">${esc(lines.slice(-300).join('\n'))}</pre></div></div>` : ''}
    <div class="card" style="margin-top:18px"><div class="card-h"><h3>Sources</h3><div class="r"><button class="btn sm" data-sa="add-company">+ Add company</button></div></div>
      <table class="plain"><thead><tr><th>Source</th><th>Kind</th><th>Covers</th><th>Last scan found</th><th>Matched</th><th>Time</th><th>On</th></tr></thead><tbody>
      ${src.rows.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.kind)}</td><td>${esc(x.covers)}</td><td class="mono">${x.found == null ? '<span class="muted">—</span>' : x.found.toLocaleString()}</td><td class="mono">${x.matched ?? '—'}</td><td class="mono">${x.time ? esc(x.time) : '<span class="muted">—</span>'}</td>
        <td>${x.toggle == null ? '<span class="note">per company</span>' : `<span class="toggle ${x.toggle ? 'on' : ''}" data-src="${esc(x.id)}"><i></i></span>`}</td></tr>`).join('')}
      </tbody></table></div>
    <div class="card" style="margin-top:18px"><div class="card-h"><h3>Scan history</h3></div>
      <table class="plain"><thead><tr><th>When</th><th>Sources</th><th>Errors</th><th>Found</th><th>Matched</th><th>New</th><th>Dropped</th></tr></thead><tbody>
      ${D.runs.slice(0, 30).map((r) => `<tr><td class="mono">${fmtDay(r.time)} ${hm(r.time)}</td><td class="mono">${r.companies}</td><td class="mono">${r.errors}</td><td class="mono">${Number(r.found).toLocaleString()}</td><td class="mono">${r.matched}</td><td class="mono"><b>${r.new}</b></td><td class="mono muted">${esc(r.dropped)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No scans yet.</td></tr>'}
      </tbody></table></div>
    ${activityCard()}`;
  const pre = $('#scanLog'); if (pre) pre.scrollTop = pre.scrollHeight;
};

const WHO = [['', 'All'], ['you', 'You'], ['runner', 'Apply queue'], ['scan', 'Scans'], ['system', 'System'], ['claude', 'Claude']];
function activityCard() {
  const f = S.actFilter;
  const list = D.activity.filter((e) => !f || e.who === f);
  return `<div class="card" style="margin-top:18px"><div class="card-h"><h3>Activity log</h3><div class="r"><div class="seg" data-seg="actFilter">${WHO.map(([v, l]) => `<button data-v="${v}" class="${f === v ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
    <div class="card-b feed" id="feed">${list.map((e) => `<div><span class="who">${fmtDay(e.t)} ${hm(e.t)}</span><span class="${e.who === 'runner' || e.who === 'claude' ? 'claude' : ''}">${esc(e.who)}</span><span>${esc(e.text)}</span></div>`).join('') || '<span class="muted">Nothing yet.</span>'}</div></div>`;
}

export function addCompanyDialog() {
  dialog({
    title: 'Add a company',
    body: `<div class="note">Its public job board on Greenhouse, Lever, Ashby, Workable or Workday, e.g. https://jobs.ashbyhq.com/&lt;slug&gt;</div>
      <div class="dlg-form"><div class="field"><label>Company</label><input id="acName"></div><div class="field"><label>Notes</label><input id="acNotes" placeholder="optional"></div><div class="field full"><label>Careers board URL</label><input id="acUrl" placeholder="https://"></div></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Add', cls: 'primary', onClick: async (m) => ((await act('/api/companies/add', { name: $('#acName', m).value.trim(), careers_url: $('#acUrl', m).value.trim(), notes: $('#acNotes', m).value.trim() }, 'Added. It is scanned next time.')) ? undefined : false) }],
  });
}
