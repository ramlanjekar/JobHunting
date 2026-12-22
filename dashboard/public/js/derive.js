// Values derived from the dashboard data: list membership, pills, score rings.
import { esc } from './core.js';
import { D, S } from './store.js';
import { groupRows, membersOf } from './group.js';

export const myQueue = () => D.queue.items.filter((i) => i.profile === D.profile);
export const regionJobs = (r) => D.jobs.filter((j) => j.region === r);
// Skipped and applied jobs leave the lists: what is left is still to decide on.
const open = (j) => j.view !== 'skipped' && j.view !== 'applied';
export const inList = (j, list) => list === 'jobs' ? j.listed && open(j)
  : list === 'active' ? j.view === 'queued' || j.view === 'applied'
  : list === 'skipped' ? j.view === 'skipped'
  : !j.listed && open(j);
// A list's rows: the jobs in it (every filter applied), then grouped so a role in several countries is one row.
export const listRows = (r, list) => groupRows(regionJobs(r).filter((j) => inList(j, list)));
/** The row a job belongs to in the list on screen (its region's list elsewhere); the job alone when it is in neither. */
export function rowOf(id) {
  const j = D.jobs.find((x) => x.id === id);
  if (!j) return null;
  const list = S.view === 'jobs' && j.region === S.region ? S.list : 'jobs';
  return listRows(j.region, list).find((row) => membersOf(row).some((m) => m.id === id)) || j;
}
export const isPicked = (row) => membersOf(row).some((m) => S.picked.has(m.id));
export const pickedRows = () => listRows(S.region, S.list).filter((row) => isPicked(row) && selectable(row));
export function pick(row, on) { for (const m of membersOf(row)) S.picked.delete(m.id); if (on) S.picked.add(row.id); }
export const latestFound = (r) => regionJobs(r).reduce((m, j) => (j.found > m ? j.found : m), '');
export const APPLIED = ['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected'];
export const selectable = (j) => j.view === 'new' || j.view === 'evaluated';
export const waitingOn = (i) => i.state === 'needs';
export function jobPill(j) {
  if (j.view === 'skipped') return ['bad', 'skipped'];
  if (j.view === 'queued') return [j.queueState === 'needs' ? 'hot' : 'warn', { queued: 'in queue', filling: 'filling', needs: 'needs you' }[j.queueState] || 'in queue'];
  if (j.view === 'applied') return ['ok', j.app && (APPLIED.includes(j.app.status) || !j.appliedVia) ? j.app.status.toLowerCase() : `${j.appliedVia.status.toLowerCase()} (other posting)`];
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
