// A posting's description as plain text, from one job of a hiring board's public API (Greenhouse, Lever, Ashby).
import { htmlToText, decodeEntities } from './html.mjs';

/** Greenhouse sends HTML with its tags escaped. */
export const greenhouseText = (j) => htmlToText(decodeEntities(j?.content || ''));
export const leverText = (j) => [j?.descriptionPlain || htmlToText(j?.description), ...(j?.lists || []).map((l) => `${l.text || ''}\n${htmlToText(l.content)}`), j?.additionalPlain || htmlToText(j?.additional)]
  .map((s) => String(s || '').trim()).filter(Boolean).join('\n\n');
export const ashbyText = (j) => String(j?.descriptionPlain || '').trim() || htmlToText(j?.descriptionHtml);
