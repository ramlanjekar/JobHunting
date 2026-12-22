// URL helpers over the platform table (src/apply/platforms/). Prose notes for Claude live in
// .claude/skills/job-apply/platforms/*.md.
import { detect, adapterFor } from './platforms/index.mjs';

/** Never automated (LinkedIn and similar). */
export const isBlocked = (url) => detect(url).kind === 'blocked';

/** The form's own URL, where the platform has a predictable one (Lever: /apply). */
export async function formUrl(url) {
  const u = new URL(url);
  const { applyPath } = await adapterFor(detect(url).id);
  if (applyPath && !u.pathname.replace(/\/$/, '').endsWith(applyPath)) u.pathname = u.pathname.replace(/\/$/, '') + applyPath;
  return u.href;
}
