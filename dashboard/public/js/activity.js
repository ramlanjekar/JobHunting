// Activity log page.
import { $, VIEWS } from './core.js';
import { D, S } from './store.js';
import { feedRows } from './overview.js';

VIEWS.activity = () => {
  const f = S.actFilter;
  const list = D.activity.filter((e) => !f || e.who === f);
  $('#v-activity').innerHTML = `
    <div class="ph"><div><div class="kicker">data/activity.jsonl</div><h1>Activity log</h1><div class="sub">Everything you, the apply queue and the scanner did from the dashboard.</div></div>
      <div class="acts"><div class="seg" data-seg="actFilter">${[['', 'All'], ['you', 'You'], ['runner', 'Apply queue'], ['scan', 'Scans'], ['system', 'System'], ['claude', 'Claude']].map(([v, l]) => `<button data-v="${v}" class="${f === v ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
    <div class="card"><div class="card-b feed" style="font-size:13px">${feedRows(list) || '<span class="muted">Nothing yet.</span>'}</div></div>`;
};
