// The apply steps as functions returning data, shared by the CLI (src/apply.mjs) and the dashboard.
import { readTsv } from '../lib/store.mjs';
import { isJobSite, siteFor, formUrl } from './sites.mjs';
import { readFields } from './page-fields.mjs';
import { buildPlan } from './autoplan.mjs';
import { runPlan } from './actions.mjs';
import { ensureWindow, openTab, readState } from './session.mjs';

/** Find the job and check it may be opened for `profile`. Throws with a readable reason. */
export function resolveJob(arg, profile, { again = false } = {}) {
  const pipeline = readTsv('pipeline');
  const id = String(arg);
  const job = /^\d+$/.test(id) ? pipeline.find((r) => r.id === id) : pipeline.find((r) => r.url === id);
  if (/^\d+$/.test(id) && !job) throw new Error(`No pipeline job #${id}`);
  const url = job?.url || id;
  // http only for a form served on this machine (local test forms).
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new Error(`Not a pipeline id or https URL: ${id}`);
  if (isJobSite(url)) throw new Error(`${new URL(url).hostname} is a job-site listing that needs your own login. Apply there yourself, or find the role on the company's careers page.`);
  if (job && profile.blocklist.some((b) => job.company.toLowerCase().includes(b))) throw new Error(`${job.company} is on ${profile.name}'s blocklist.`);
  const done = readTsv('applications').find((a) => a.url === url && (a.profile || '') === profile.name && !['Evaluated', 'SKIP'].includes(a.status));
  if (done && !again) throw new Error(`${profile.name} already has this one as ${done.status} (#${done.id}).`);
  return { job, url };
}

/** Open the job's form in a new tab of the profile's window. Returns { browser, page, key }; caller closes browser. */
export async function openJob(arg, profile, opts = {}) {
  const { job, url } = resolveJob(arg, profile, opts);
  const browser = await ensureWindow(profile.name);
  try {
    const s = readState();
    const key = job ? job.id : Object.entries(s.jobs).find(([, j]) => j.url === formUrl(url))?.[0] || `x${Object.keys(s.jobs).filter((k) => k.startsWith('x')).length + 1}`;
    const page = await openTab(browser, key, formUrl(url), { company: job?.company || '', role: job?.title || '', pipelineId: job?.id || '', source: url });
    return { browser, page, key, job, url };
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}

/** What is on the form now, split by autoplan into what still needs deciding. */
export async function inspect(page, profile) {
  const site = siteFor(page.url());
  const info = await readFields(page, { combos: site.combos });
  const p = buildPlan(info.fields, profile);
  return { site: site.name, url: info.url, closed: info.closed, login: info.login, captcha: info.captcha, send: info.send, fields: info.fields, open: p.open, prefilled: p.prefilled, skipped: p.skipped };
}

/** Fill everything the profile and saved answers cover, then report what is left. */
export async function autoFill(page, profile) {
  const site = siteFor(page.url());
  let info = await readFields(page, { combos: site.combos });
  if (info.closed || !info.fields.length) return { ...(await inspect(page, profile)), results: [] };
  let { plan } = buildPlan(info.fields, profile);
  const results = await runPlan(page, plan);
  // Uploading a résumé makes many ATS prefill fields: read again and fill once more.
  if (plan.some((s) => s.do === 'upload')) {
    info = await readFields(page, { combos: site.combos });
    plan = buildPlan(info.fields, profile).plan.filter((s) => s.do !== 'upload');
    if (plan.length) results.push(...(await runPlan(page, plan)));
  }
  return { ...(await inspect(page, profile)), results };
}
