// Do things on the page: fill a plan, and (only when asked with --yes) press the send control.
import fs from 'node:fs';
import path from 'node:path';
import generic from './platforms/generic.mjs';
import { detectPage, adapterFor } from './platforms/index.mjs';
import { readFields } from './page-fields.mjs';

// A plain `click` step may never hit these: sending goes through submit(), sign-in-with flows never.
const SEND = /^\s*(submit|send|apply|finish|complete)\b.*|.*\b(submit|send) (my )?application\b.*/i;
const NEVER = /apply with (linkedin|indeed|seek|google)|sign in with|log ?in with|autofill with|continue with (google|linkedin|apple|facebook)|sign up with/i;

/**
 * Why a plain click on a control with this text is refused, or null if allowed.
 * typed: has the form any typed value. adapter: the platform's (a one-click apply is always a send).
 */
export function clickRefusal(text, typed, adapter = generic) {
  const t = String(text || '').trim();
  if (NEVER.test(t)) return `"${t}" signs in with another site`;
  if (adapter.quickApply?.test(t)) return `"${t}" is a one-click apply on this site: it sends at once. Use \`submit --yes\` after the user says yes`;
  if (adapter.handoff?.test(t)) return null;
  const entry = adapter.entry || generic.entry;
  const sends = SEND.test(t) || (adapter.send || generic.send).test(t);
  if (sends && (typed || !entry.test(t))) return `"${t}" sends the application; use \`submit --yes\` after the user says yes`;
  return null;
}

async function controlText(loc) {
  return ((await loc.innerText().catch(() => '')) || (await loc.getAttribute('value').catch(() => '')) || (await loc.getAttribute('aria-label').catch(() => '')) || '').trim();
}

/**
 * Click, and if the click opened a new tab, bring that address into this tab and close the new one, so a
 * job keeps one tab. Returns a note.
 */
export async function clickFollow(page, loc) {
  const popupP = page.context().waitForEvent('page', { timeout: 5000 }).catch(() => null);
  const before = page.url();
  await loc.click();
  const popup = await popupP;
  if (popup) {
    await popup.waitForURL((u) => u.href !== 'about:blank', { timeout: 15000 }).catch(() => {});
    const u = popup.url();
    await popup.close().catch(() => {});
    if (/^https?:/.test(u)) {
      await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      return `opened ${new URL(u).hostname} (was a new tab)`;
    }
  }
  await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return page.url() !== before ? `now at ${new URL(page.url()).hostname}` : '';
}

async function combo(page, loc, value, typed) {
  // Type-aheads react to real key presses only; then click the one suggestion matching every part of the value.
  await loc.click();
  await loc.fill('').catch(() => {});
  await loc.pressSequentially(typed || value.split(',')[0].trim(), { delay: 60 });
  await page.waitForTimeout(1200);
  // Not the chips of values already chosen elsewhere (Workday lists "India (+91)" in an "items selected" listbox).
  const NOT_CHOSEN = ':not([aria-label*="selected" i] *)';
  const opts = page.locator(`[role=option]${NOT_CHOSEN}, [role=listbox] li${NOT_CHOSEN}, [class*=option]:not(select *)${NOT_CHOSEN}, [class*=dropdown] [id], [class*=suggest] li, [class*=result] > *`).filter({ visible: true });
  const texts = (await opts.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const parts = fold(value).split(',').map((s) => s.trim()).filter(Boolean);
  // A part matches when the suggestion contains it, or abbreviates it ("India" ~ "IND").
  const has = (t, p) => fold(t).includes(p) || fold(t).split(/[\s,]+/).some((w) => w.length >= 2 && w.length < p.length && p.startsWith(w));
  const exact = texts.findIndex((t) => fold(t) === fold(value));
  const i = exact >= 0 ? exact : texts.findIndex((t) => parts.every((p) => has(t, p)));
  if (i >= 0) { await opts.nth(i).click(); return `picked "${texts[i]}"`; }
  await page.keyboard.press('Escape');
  throw new Error(`no suggestion matches "${value}". Suggestions: ${JSON.stringify(texts.slice(0, 10))}`);
}

/**
 * plan: [{ sel, do: fill|type|select|check|uncheck|upload|combo|click|press|goto|wait, value, type? }]
 * `sel` is any Playwright selector: CSS, `role=button[name="Apply"]`, `text=Apply on company site`.
 */
export async function runPlan(page, plan) {
  const out = [];
  const adapter = await adapterFor((await detectPage(page)).id);
  for (const step of plan) {
    const loc = step.sel ? page.locator(step.sel).first() : null;
    const name = step.label ? `"${String(step.label).slice(0, 50)}"` : step.sel || step.value;
    try {
      if (loc && !['upload', 'goto', 'wait'].includes(step.do)) await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
      let note = '';
      switch (step.do) {
        case 'fill': await loc.fill(String(step.value)); break;
        case 'type': // real keystrokes (Workday, React); no `sel` = into whatever has focus (an open list's search box)
          if (!loc) { await page.keyboard.type(String(step.value), { delay: 40 }); break; }
          await loc.click(); await loc.fill(''); await loc.pressSequentially(String(step.value), { delay: 40 }); break;
        case 'select': await loc.selectOption({ label: String(step.value) }).catch(() => loc.selectOption(String(step.value))); break;
        case 'check': await loc.check({ force: true }); break;
        case 'uncheck': await loc.uncheck({ force: true }); break;
        case 'upload': {
          const file = path.resolve(String(step.value));
          if (!fs.existsSync(file)) throw new Error(`no file ${file}`);
          await loc.setInputFiles(file); await page.waitForTimeout(2500); // ATS often parse the résumé and prefill
          note = path.basename(file); break;
        }
        case 'combo': note = await combo(page, loc, String(step.value), step.type); break;
        case 'press': if (loc) await loc.press(String(step.value)); else await page.keyboard.press(String(step.value)); break;
        case 'wait': await page.waitForTimeout(Math.min(Number(step.value) || 1500, 15000)); break;
        case 'goto': {
          if (!/^https?:\/\//.test(String(step.value))) throw new Error('goto needs an http(s) URL');
          await page.goto(String(step.value), { waitUntil: 'domcontentloaded', timeout: 45000 });
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          note = new URL(page.url()).hostname; break;
        }
        case 'click': {
          // An "Apply" that opens the form (nothing typed yet) is fine; one that would send a filled form is not.
          const t = await controlText(loc);
          const typed = await page.evaluate(() => [...document.querySelectorAll('input[type=text], input[type=email], input[type=tel], input:not([type]), textarea')].some((e) => e.value.trim() && !e.closest('header, nav, [role=search]')));
          const no = clickRefusal(t, typed, adapter);
          if (no) throw new Error(`refused: ${no}`);
          note = await clickFollow(page, loc); break;
        }
        default: throw new Error(`unknown action "${step.do}"`);
      }
      out.push({ ok: true, line: `✓ ${step.do} ${name}${note ? ` (${note})` : ''}` });
    } catch (e) {
      out.push({ ok: false, line: `✗ ${step.do} ${name}: ${e.message.split('\n')[0]}` });
    }
  }
  return out;
}

/** Press the single send control, then read what the page says. Call only after the user's yes. */
export async function submit(page, { label, shot } = {}) {
  const platform = await detectPage(page);
  const adapter = await adapterFor(platform.id);
  let target;
  if (label) {
    const all = page.locator('button, input[type=submit], input[type=button], [role=button], a').filter({ visible: true });
    const hits = [];
    for (let i = 0; i < Math.min(await all.count(), 400); i++) {
      const t = (await controlText(all.nth(i))).replace(/\s+/g, ' ');
      if (t.toLowerCase() === label.toLowerCase() && !NEVER.test(t)) hits.push({ loc: all.nth(i), t });
    }
    // Several controls with the very same text are the same action: press the last (the form's own, below the posting).
    if (!hits.length) return { status: 'not-sent', platform: platform.id, detail: `no visible control reads "${label}"` };
    target = hits.at(-1);
  } else {
    const info = await readFields(page, { combos: adapter.combos, adapter });
    const cands = info.buttons.filter((b) => b.kind === 'send' || b.kind === 'quick');
    if (cands.length !== 1) return { status: 'not-sent', platform: platform.id, detail: cands.length ? `several send controls: ${cands.map((c) => `"${c.text}"`).join(', ')}; pass --label` : 'no send control found' };
    target = { loc: page.locator(cands[0].sel).first(), t: cands[0].text };
  }
  const before = page.url();
  await target.loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  await target.loc.click();
  await Promise.race([page.waitForURL((u) => u.href !== before, { timeout: 15000 }).catch(() => {}), page.waitForTimeout(15000)]);
  await page.waitForTimeout(1500);
  const confirm = adapter.confirm || generic.confirm;
  const r = await page.evaluate((c) => {
    const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const body = (document.body.innerText || '').replace(/\s+/g, ' ');
    const errors = [...document.querySelectorAll('[class*=error], [role=alert], [aria-invalid=true]')].filter(vis)
      .map((e) => (e.innerText || e.getAttribute('aria-label') || e.name || '').trim()).filter(Boolean).slice(0, 8);
    const challenge = [...document.querySelectorAll('iframe')].some((f) => vis(f) && /recaptcha.*bframe|hcaptcha.*challenge|challenges\.cloudflare/.test(f.src) && f.getBoundingClientRect().height > 100);
    return { confirmed: new RegExp(c.s, c.f).test(body) || new RegExp(c.s, c.f).test(location.href), errors, challenge, snippet: body.slice(0, 300) };
  }, { s: confirm.source, f: confirm.flags });
  if (shot) { fs.mkdirSync(path.dirname(shot), { recursive: true }); await page.screenshot({ path: shot, fullPage: true }).catch(() => {}); }
  const status = r.confirmed ? 'confirmed' : r.challenge ? 'captcha' : r.errors.length ? 'errors' : 'unknown';
  return { status, sent: target.t, platform: platform.id, url: page.url(), errors: r.errors, snippet: r.snippet, shot };
}
