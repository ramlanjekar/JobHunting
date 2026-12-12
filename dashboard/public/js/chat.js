// Claude chat panel (design only: not connected yet).
import { $, esc } from './core.js';
import { D, S } from './store.js';
import { inList, myQueue, regionJobs } from './derive.js';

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
export function renderChat() {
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
export function addRef(r) { if (!S.refs.some((x) => x.type === r.type && x.id === r.id)) S.refs.push(r); }
export function openChat(ref) { S.chatOpen = true; if (ref) addRef(ref); renderChat(); $('#chatInput').focus(); }
export function sendChat() {
  const t = $('#chatInput').value.trim();
  if (!t) return;
  S.chat.push({ me: true, text: t, refs: [...S.refs] });
  S.chat.push({ me: false, text: 'Claude isn’t connected yet. Once it is, it will answer here using the references above.' });
  $('#chatInput').value = '';
  renderChat();
}
