// Profile & answers page.
import { $, VIEWS, esc, fmtDay } from './core.js';
import { D, S, act } from './store.js';
import { show } from './render.js';
import { dialog } from './dialogs.js';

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

export function newProfileDialog() {
  dialog({
    title: 'New profile', kicker: 'profiles/&lt;name&gt;',
    body: `<div class="note">One profile per person. Starts from profiles/example; then upload a résumé and fill in the details.</div><div class="field"><label>Name (lower-case, no spaces)</label><input id="npName" placeholder="e.g. asha"></div>`,
    actions: [{ label: 'Cancel' }, { label: 'Create', cls: 'primary', onClick: async (m) => ((await act('/api/profile/new', { name: $('#npName', m).value.trim() }, 'Profile created')) ? show('profile') : false) }],
  });
}
