// Values derived from the dashboard data: list membership, pills, score rings, rule text.
import { esc } from './core.js';
import { D } from './store.js';

export const myQueue = () => D.queue.items.filter((i) => i.profile === D.profile);
export const regionJobs = (r) => D.jobs.filter((j) => j.region === r);
export const inList = (j, list) => list === 'basic' ? j.inBasic && j.view !== 'skipped'
  : list === 'adv' ? j.inAdvanced && j.view !== 'skipped'
  : list === 'active' ? j.view === 'queued' || j.view === 'applied'
  : list === 'skipped' ? j.view === 'skipped'
  : !j.inBasic && j.view !== 'skipped';
export const advDefined = (r) => D.lists[r].advanced.rules.length > 0;
export const latestFound = (r) => regionJobs(r).reduce((m, j) => (j.found > m ? j.found : m), '');
export const APPLIED = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected'];
export const RESPONDED = ['Responded', 'Assessment', 'Interview', 'Offer', 'Hired'];
export const BOARD = [['Applied', 'var(--world)'], ['Responded', '#6C8F3A'], ['Assessment', 'var(--warn)'], ['Interview', 'var(--ok)'], ['Offer', 'var(--accent)'], ['Hired', 'var(--ink)']];
export const selectable = (j) => j.view === 'new' || j.view === 'evaluated';
export const waitingOn = (i) => i.state === 'needs';
export function jobPill(j) {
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
export const ring = (v, info) => (v == null ? '<span class="mono muted" title="Not scored yet: Apply soft filtering">—</span>' : `<span class="score" style="--c:${fitColor(v)}" title="${esc(fitTip(info))}">${v}<i>/100</i></span>`);
export const salCell = (j) => (j.salary ? `<b>${esc(j.salary)}</b><span>${j.salary_lpa ? '≈ ' + j.salary_lpa + ' LPA' : ''}</span>` : '<span>not posted</span>');

export function exprHtml(g, top = true) {
  if (!g.rules.length) return top ? '<span class="c">not defined yet</span>' : '';
  const join = `<span class="op">${g.join === 'any' ? 'OR' : 'AND'}</span>`;
  return g.rules.map((r) => {
    if (r.rules) return `<span class="muted">(</span>${exprHtml(r, false)}<span class="muted">)</span>`;
    const f = D.fields[r.field];
    const op = (D.ops[f.type] || {})[r.op] || r.op;
    return `<span class="c">${esc(f.label.toLowerCase())} ${esc(op)} ${esc(r.value)}</span>`;
  }).join(join);
}
