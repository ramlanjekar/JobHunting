// Job drawer, the shared dialog, and the "Apply & submit" confirmation.
import { $, $$, RPILL, esc, ext, fmtDay, plural } from './core.js';
import { D, S, act, toast } from './store.js';
import { jobPill, rowOf, selectable } from './derive.js';
import { membersOf, placesOf } from './group.js';
import { show } from './render.js';
import { hardLabel, syncBulk } from './jobs.js';

export function renderDrawer(id) {
  const j = D.jobs.find((x) => x.id === id);
  if (!j) return closeAll();
  S.drawerJob = id;
  const row = rowOf(id);
  const can = selectable(j) && selectable(row);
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
      <dl class="kv"><dt>Location</dt><dd>${esc(j.location)}</dd><dt>Mode</dt><dd>${esc(j.workplace)}</dd><dt>Salary</dt><dd>${esc(j.salary || 'not posted')}${j.salary_lpa ? ` <span class="muted mono">≈ ${j.salary_lpa} LPA</span>` : ''}</dd><dt>Posted</dt><dd>${fmtDay(j.posted)}${j.posted_days != null ? ` <span class="muted">(${j.posted_days}d ago)</span>` : ''}</dd><dt>Found</dt><dd>${fmtDay(j.found)}</dd><dt>Source</dt><dd class="mono">${esc(j.source)}</dd><dt>Status</dt><dd><span class="pill ${pc}">${esc(pt)}</span></dd>
</dl>
      <div><div class="kicker">Fit ${f?.dims ? `<span class="pill ${f.score >= 60 ? 'ok' : f.score >= 45 ? 'warn' : 'bad'}">${f.score}/100 · ${esc(f.band || '')}</span> <span class="mono muted">${esc(f.model || '')}${f.jd ? '' : ' · no description'}</span>` : ''}</div>
        ${f?.dims ? `<div class="chips" style="margin-top:6px"><span class="chip">Technical ${f.dims.technical}</span><span class="chip">Experience ${f.dims.experience}</span><span class="chip ${f.dims.discrepancy < 60 ? 'neg' : ''}">Discrepancy ${f.dims.discrepancy} <span class="muted">(100 = none)</span></span></div>
        <div class="note" style="margin-top:6px">${esc(f.reason)}</div>
        ${f.discrepancies?.length ? `<ul class="note" style="margin:6px 0 0;padding-left:18px">${f.discrepancies.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        ${f.matched || f.missing || f.similar ? `<div class="note muted" style="margin-top:6px">${f.matched ? `Has: ${esc(f.matched)}. ` : ''}${f.missing && f.missing !== 'none' ? `Missing: ${esc(f.missing)}. ` : ''}${f.similar && f.similar !== 'none' ? `Similar work: ${esc(f.similar)}.` : ''}</div>` : ''}` : '<div class="note">Not scored yet. Press <b>Apply soft filtering</b> on the list to score the jobs it shows.</div>'}
      ${j.hard.length ? `<div><div class="kicker">Hard filters it fails</div><div class="hardlist">${j.hard.map((d) => { const off = (D.filtersOff || []).includes(d.key); return `<div><span class="pill ${off ? 'line' : 'bad'}">${esc(hardLabel(d.key))}${off ? ' · off' : ''}</span> ${esc(d.why)}${d.evidence ? `<div class="ev">${esc(d.evidence)}</div>` : ''}</div>`; }).join('')}</div></div>` : ''}
      <div><div class="kicker">What applying will use</div><div class="chips">
        <span class="chip ${P?.resume ? '' : 'neg'}">Résumé ${P?.resume ? '✓ ' + esc(P.resume.file) : 'missing'}</span>
        <span class="chip">${plural(P?.answers.length || 0, 'saved answer')}</span>
        ${(P?.missing || []).map((m) => `<span class="chip neg">${esc(m.label)} ?</span>`).join('')}
      </div>${P?.missing.length ? '<div class="note" style="margin-top:6px">Forms that ask these will stop and ask you. Fill them on the Profile page to avoid stops.</div>' : ''}</div>
      ${row.members ? `<div><div class="kicker">${row.members.length} postings of this role</div>${postingRows(row, false)}</div>` : ''}
      <div class="field"><label>Note</label><textarea rows="3" id="jobNote" placeholder="Anything to remember about this job">${esc(j.note)}</textarea></div>
    </div>
    <footer>
      ${can ? `<button class="btn hot" data-dj="apply">Apply &amp; submit</button><button class="btn" data-dj="queue">Add to queue</button><button class="btn" data-dj="applied">Applied</button><button class="btn ghost" data-dj="skip">Skip</button>` : ''}
      ${j.view === 'skipped' ? '<button class="btn" data-dj="unskip">Restore</button>' : ''}
      ${j.view === 'queued' ? '<button class="btn" data-view-link="queue">Open in queue</button>' : ''}
    </footer>`;
  $('#drawer').classList.add('on'); $('#scrim').classList.add('on');
}

export function dialog({ kicker = '', title, body, actions = [], onMount }) {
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
const postingRows = (row, acts) => `<div class="mlist postings">${row.members.map((m) => `<div><b>${esc(placesOf(m.location).join(' · '))}</b><span class="muted">${esc(m.source)} · ${fmtDay(m.posted)}</span>${m.gone ? '<span class="pill bad" title="The page was not found when last read">likely closed</span>' : ''}
  <span class="pacts"><a class="btn sm" href="${esc(m.url)}" target="_blank" rel="noopener">Open posting ${ext}</a>${acts && selectable(row) ? `<button class="btn sm" data-posting="applied" data-id="${m.id}">Applied</button><button class="btn sm" data-posting="apply" data-id="${m.id}">Apply &amp; submit</button>` : ''}</span></div>`).join('')}</div>`;
/** Company name of a grouped role: every country's posting, to open or apply to one of them. */
export function postingsDialog(row) {
  dialog({
    kicker: `${esc(row.company)} · ${plural(row.members.length, 'posting')}`, title: esc(row.title),
    body: `<div>Open the one you want. Once you apply to it, press its <b>Applied</b>: the whole role leaves the list.</div>${postingRows(row, true)}`,
    actions: [{ label: 'Close' }],
  });
}
/** A grouped role in a confirmation: which country's posting to use. */
const countryPick = (row) => (row.members ? `<select class="sel" data-country="${row.id}" title="Which country's posting">${row.members.map((m) => `<option value="${m.id}" ${m.id === row.id ? 'selected' : ''}>${esc(placesOf(m.location).join(' · ').slice(0, 60))}${m.gone ? ' (likely closed)' : ''}</option>`).join('')}</select>` : '');
const chosenIds = (m, rows) => rows.map((row) => $(`[data-country="${row.id}"]`, m)?.value || row.id);
export function queueRows(rows) {
  const add = async (ids) => { const r = await act('/api/queue/add', { ids, confirm: false }, `Added ${plural(ids.length, 'job')} to the queue (not confirmed)`); if (r) { S.picked.clear(); syncBulk(); } return r; };
  if (!rows.some((row) => row.members)) return add(rows.map((row) => row.id));
  dialog({
    kicker: 'Add to queue', title: `Add ${plural(rows.length, 'job')}?`,
    body: `<div>Some roles have several postings. Pick the one to apply to.</div><div class="mlist">${rows.map((j) => `<div>${RPILL(j.region)}<b>${esc(j.company)}</b>${esc(j.title)} ${countryPick(j)}</div>`).join('')}</div>`,
    actions: [{ label: 'Cancel' }, { label: 'Add to queue', cls: 'primary', onClick: async (m) => ((await add(chosenIds(m, rows))) ? undefined : false) }],
  });
}
/** Applied outside the dashboard: to Applications, off the lists. A grouped role is one application. */
export async function markApplied(rows) {
  const r = await act('/api/jobs/applied', { jobs: rows.map((row) => ({ id: row.id, ids: membersOf(row).map((m) => m.id) })) }, `Moved ${plural(rows.length, 'job')} to Applications → Applied`);
  if (r) { S.picked.clear(); syncBulk(); }
  return r;
}
/** Skip: asks why first. The answer is only stored (src/lib/skips.mjs). */
export function skipDialog(rows) {
  if (!rows.length) return;
  const many = rows.length > 1;
  const send = async (reason) => {
    const r = await act('/api/jobs/skip', { jobs: rows.map((row) => membersOf(row).map((m) => m.id)), ...reason });
    if (!r) return false;
    toast(`Skipped ${plural(r.skipped, 'job')}${r.skipped < rows.length ? ` · ${rows.length - r.skipped} left alone (applied, queued or already skipped)` : ''}`);
    S.picked.clear(); syncBulk();
  };
  dialog({
    kicker: many ? plural(rows.length, 'job') : esc(rows[0].company), title: many ? `Why skip these ${rows.length}?` : 'Why skip this job?',
    body: `${many ? '<div>The reason is saved for all of them.</div>' : `<div>${esc(rows[0].title)}</div>`}
      <div class="chips" id="skipWhy">${D.skipReasons.map((r) => `<button class="chip pickable" data-why="${r.code}" aria-pressed="false">${esc(r.label)}</button>`).join('')}</div>
      <div class="field"><label>In your own words (optional)</label><input id="skipNote" maxlength="300" placeholder="e.g. mostly WordPress work"></div>
      <div class="note whyask"><span><b>Why we ask:</b> your reasons are saved so your job matching can be improved with them later. For now they are only stored: they don't change your filters or scores. Restoring a job deletes its reason.</span></div>
      <div class="note" id="skipErr" style="color:var(--bad)" hidden>Pick a reason or write one, or press “Skip without a reason”.</div>`,
    actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Skip without a reason', onClick: () => send({}) }, { label: many ? `Skip ${rows.length} jobs` : 'Skip', cls: 'primary', onClick: (m) => {
      const codes = $$('#skipWhy [aria-pressed=true]', m).map((b) => b.dataset.why);
      const note = $('#skipNote', m).value.trim();
      if (!codes.length && !note) { $('#skipErr', m).hidden = false; return false; }
      return send({ codes, note });
    } }],
    onMount: (m) => $$('#skipWhy button', m).forEach((b) => (b.onclick = () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); $('#skipErr', m).hidden = true; })),
  });
}
export function closeAll() {
  ['drawer', 'scrim', 'modal'].forEach((i) => $('#' + i).classList.remove('on'));
  S.drawerJob = null;
  syncBulk();
}
export function closeMenus() { $$('.menu').forEach((m) => m.classList.remove('on')); $('#gresults').classList.remove('on'); }

export function confirmApply(jobs) {
  if (!jobs.length) return;
  const other = D.window.profile && D.window.profile !== D.profile;
  dialog({
    kicker: `Apply &amp; submit · profile ${esc(D.profile)}`,
    title: `Submit ${plural(jobs.length, 'application')}?`,
    body: `<div>The dashboard opens each posting in the browser window, fills the form from your profile and saved answers, uploads your résumé and <b>submits it</b>. Your click here is the yes for exactly these jobs.</div>
      ${other ? `<div class="note" style="color:var(--bad)">The apply window is open for profile ${esc(D.window.profile)}. Close it first (Apply queue → Close window), or these jobs will fail.</div>` : ''}
      <div class="mlist">${jobs.map((j) => `<div>${RPILL(j.region)}<b>${esc(j.company)}</b>${esc(j.title)} ${j.fit != null ? `<span class="pill line">fit ${j.fit}/100</span>` : ''}${countryPick(j)}<span class="mono">#${j.id}</span></div>`).join('')}</div>
      <div><div class="kicker" style="margin-bottom:8px">It stops that job and asks you when</div><div class="stops"><div><b>?</b>A required question has no saved answer</div><div><b>◎</b>A captcha or bot check appears</div><div><b>⎆</b>The site wants a login or account</div><div><b>!</b>The result is unclear or the page shows errors</div></div></div>`,
    actions: [{ label: 'Cancel' }, { label: `Fill &amp; submit ${jobs.length}`, cls: 'hot', onClick: async (m) => { const r = await act('/api/queue/add', { ids: chosenIds(m, jobs), confirm: true }); if (r) { S.picked.clear(); show('queue'); } } }],
  });
}
