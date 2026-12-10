// URL helpers over the platform table (src/apply/platforms/). Prose notes for Claude live in
// .claude/skills/job-apply/platforms/*.md.
import { detect, adapterFor } from './platforms/index.mjs';

/** { name, kind } of the platform a URL belongs to. */
export function siteFor(url) {
  const d = detect(url);
  return { name: d.id, kind: d.kind };
}

/** Never automated (LinkedIn and similar). */
export const isBlocked = (url) => detect(url).kind === 'blocked';

/** A job board (signed in) or a blocked site: not an employer's own form. */
export const isJobSite = (url) => ['board', 'blocked'].includes(detect(url).kind);

/** The form's own URL, where the platform has a predictable one (Lever: /apply). */
export async function formUrl(url) {
  const u = new URL(url);
  const { applyPath } = await adapterFor(detect(url).id);
  if (applyPath && !u.pathname.replace(/\/$/, '').endsWith(applyPath)) u.pathname = u.pathname.replace(/\/$/, '') + applyPath;
  return u.href;
}
