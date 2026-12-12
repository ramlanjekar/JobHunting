// Apply queue page.
import { $, RPILL, VIEWS, esc, fmtDay, hm, plural } from './core.js';
import { D, S, act, toast } from './store.js';
import { myQueue } from './derive.js';
import { render } from './render.js';
import { dialog } from './dialogs.js';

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

export async function queueAction(qid, a) {
  if (a === 'confirm') {
    const i = D.queue.items.find((x) => x.qid === qid);
    return confirmQueued([i]);
  }
  let body = { qid, action: a };
  if (a === 'answer') {
    const i = D.queue.items.find((x) => x.qid === qid);
    body.answers = (i.needs?.questions || []).map((_, k) => {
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
export function confirmQueued(items) {
  dialog({
    kicker: `Apply &amp; submit · profile ${esc(D.profile)}`, title: `Submit ${plural(items.length, 'application')}?`,
    body: `<div>These were added to the queue without a yes. Confirming lets the dashboard fill and <b>submit</b> them.</div><div class="mlist">${items.map((i) => `<div>${RPILL(i.region)}<b>${esc(i.company)}</b>${esc(i.title)}<span class="mono">#${i.jobId}</span></div>`).join('')}</div>`,
    actions: [{ label: 'Cancel' }, { label: `Fill &amp; submit ${items.length}`, cls: 'hot', onClick: () => act('/api/queue/confirm', { qids: items.map((i) => i.qid) }) }],
  });
}
