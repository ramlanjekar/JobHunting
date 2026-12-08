// Soft-filter gate for the apply queue. Reads the verdict recorded in applications.tsv (by the runner's
// automatic check, dashboard/lib/softcheck.mjs, or by `npm run tracker -- softcheck`) and decides
// whether a queued job may run.

/** The application row for a queued job: same posting URL, this profile first, then one without a profile. */
export function appFor(apps, url, profile) {
  return apps.find((a) => a.url === url && a.profile === profile) || apps.find((a) => a.url === url && !a.profile) || null;
}

/**
 * What the queue does with a job, given its application row and whether the user pressed
 * "Apply anyway" (on an unclear verdict, or when the automatic check could not run):
 *   { go: true }                                      pass, or not a fail and the user said Apply anyway
 *   { go: false, state: 'softfailed', message }       fail: never runs
 *   { go: false, state: 'needs', kind: 'unclear', message }  unclear, waiting for the user
 *   { go: false, state: 'check', kind: 'missing' }     no verdict yet: run the automatic check
 */
export function softDecision(app, softOk = false) {
  const check = app?.soft_check || '';
  const reason = app?.soft_reason || '';
  if (check === 'fail') return { go: false, state: 'softfailed', message: `Soft filter failed: ${reason || 'no reason recorded'}` };
  if (check === 'pass' || softOk) return { go: true };
  if (check === 'unclear') return { go: false, state: 'needs', kind: 'unclear', message: `Soft check unclear: ${reason || 'no reason recorded'}. Apply anyway?` };
  return { go: false, state: 'check', kind: 'missing', message: null };
}
