// Overview page.
import { $, MON, RPILL, VIEWS, daysAgo, esc, fmtDay, hm } from './core.js';
import { D, S } from './store.js';
import { APPLIED, RESPONDED, advDefined, inList, myQueue, regionJobs, ring, waitingOn } from './derive.js';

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

export function feedRows(list) {
  return list.map((e) => `<div><span class="who">${fmtDay(e.t)} ${hm(e.t)}</span><span class="${e.who === 'runner' || e.who === 'claude' ? 'claude' : ''}">${esc(e.who)}</span><span>${esc(e.text)}</span></div>`).join('');
}
