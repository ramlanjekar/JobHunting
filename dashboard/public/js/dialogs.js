// Job drawer, the shared dialog, and the "Apply & submit" confirmation.
import { $, $$, RPILL, esc, ext, fmtDay, plural } from './core.js';
import { D, S, act } from './store.js';
import { jobPill, selectable } from './derive.js';
import { show } from './render.js';
import { hardLabel, syncBulk } from './jobs.js';

export function renderDrawer(id) {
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
      ${(j.hard || []).length ? `<div><div class="kicker">Hard filters it fails</div><div class="hardlist">${j.hard.map((d) => { const off = (D.filtersOff || []).includes(d.key); return `<div><span class="pill ${off ? 'line' : 'bad'}">${esc(hardLabel(d.key))}${off ? ' · off' : ''}</span> ${esc(d.why)}${d.evidence ? `<div class="ev">${esc(d.evidence)}</div>` : ''}</div>`; }).join('')}</div></div>` : ''}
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
      <div class="mlist">${jobs.map((j) => `<div>${RPILL(j.region)}<b>${esc(j.company)}</b>${esc(j.title)} ${j.fit != null ? `<span class="pill line">fit ${j.fit}/100</span>` : ''}<span class="mono">#${j.id}</span></div>`).join('')}</div>
      <div><div class="kicker" style="margin-bottom:8px">It stops that job and asks you when</div><div class="stops"><div><b>?</b>A required question has no saved answer</div><div><b>◎</b>A captcha or bot check appears</div><div><b>⎆</b>The site wants a login or account</div><div><b>!</b>The result is unclear or the page shows errors</div></div></div>`,
    actions: [{ label: 'Cancel' }, { label: `Fill &amp; submit ${jobs.length}`, cls: 'hot', onClick: async () => { const r = await act('/api/queue/add', { ids: jobs.map((j) => j.id), confirm: true }); if (r) { S.picked.clear(); show('queue'); } } }],
  });
}
