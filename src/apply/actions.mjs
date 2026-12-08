// Do things on the page: fill a plan, and (only when asked with --yes) press the send control.
import fs from 'node:fs';
import path from 'node:path';

// A plain `click` step may never hit these: sending goes through submit(), sign-in-with flows never.
const SEND = /^\s*(submit|send|apply|finish|complete)\b.*|.*\b(submit|send) (my )?application\b.*/i;
const NEVER = /apply with (linkedin|indeed|seek)|sign in with|log ?in with|autofill with|continue with (google|linkedin)/i;

/** Why a plain click on a control with this text is refused, or null if allowed. typed: has the form any typed value. */
export function clickRefusal(text, typed) {
  if (NEVER.test(text)) return `"${text}" signs in with another site`;
  if (SEND.test(text) && (typed || !/^apply( now| manually| for this (job|position|role))?$/i.test(text.trim())))
    return `"${text}" sends the application; use \`submit --yes\` after the user says yes`;
  return null;
}

async function controlText(loc) {
  return ((await loc.innerText().catch(() => '')) || (await loc.getAttribute('value').catch(() => '')) || (await loc.getAttribute('aria-label').catch(() => '')) || '').trim();
}

async function combo(page, loc, value, typed) {
  // Type-aheads react to real key presses only; then click the one suggestion matching every part of the value.
  await loc.click();
  await loc.fill('').catch(() => {});
  await loc.pressSequentially(typed || value.split(',')[0].trim(), { delay: 60 });
  await page.waitForTimeout(1200);
  const opts = page.locator('[role=option], [role=listbox] li, [class*=option]:not(select *), [class*=dropdown] [id], [class*=suggest] li, [class*=result] > *').filter({ visible: true });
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

/** plan: [{ sel, do: fill|select|check|uncheck|upload|combo|click|press, value, type? }] */
export async function runPlan(page, plan) {
  const out = [];
  for (const step of plan) {
    const loc = page.locator(step.sel).first();
    const name = step.label ? `"${String(step.label).slice(0, 50)}"` : step.sel;
    try {
      if (step.do !== 'upload') await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
      let note = '';
      switch (step.do) {
        case 'fill': await loc.fill(String(step.value)); break;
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
        case 'press': await loc.press(String(step.value)); break;
        case 'click': {
          // An "Apply" that opens the form (nothing typed yet) is fine; one that would send a filled form is not.
          const t = await controlText(loc);
          const typed = await page.evaluate(() => [...document.querySelectorAll('input[type=text], input[type=email], input[type=tel], input:not([type]), textarea')].some((e) => e.value.trim()));
          const no = clickRefusal(t, typed);
          if (no) throw new Error(`refused: ${no}`);
          await loc.click(); await page.waitForTimeout(800); break;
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
  const all = page.locator('button, input[type=submit], [role=button], a.button, a.btn').filter({ visible: true });
  const cands = [];
  for (let i = 0; i < await all.count(); i++) {
    const t = await controlText(all.nth(i));
    if (t.length < 40 && !NEVER.test(t) && (label ? t.toLowerCase() === label.toLowerCase() : SEND.test(t))) cands.push({ i, t });
  }
  if (cands.length !== 1) return { status: 'not-sent', detail: cands.length ? `several send controls: ${cands.map((c) => `"${c.t}"`).join(', ')}; pass --label` : 'no send control found' };
  const before = page.url();
  await all.nth(cands[0].i).click();
  await Promise.race([page.waitForURL((u) => u.href !== before, { timeout: 15000 }).catch(() => {}), page.waitForTimeout(15000)]);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const body = (document.body.innerText || '').replace(/\s+/g, ' ');
    const errors = [...document.querySelectorAll('[class*=error], [role=alert], [aria-invalid=true]')].filter(vis)
      .map((e) => (e.innerText || e.getAttribute('aria-label') || e.name || '').trim()).filter(Boolean).slice(0, 8);
    const challenge = [...document.querySelectorAll('iframe')].some((f) => vis(f) && /recaptcha.*bframe|hcaptcha.*challenge|challenges\.cloudflare/.test(f.src) && f.getBoundingClientRect().height > 100);
    return { confirmed: /thank(s| you)|application (was |has been )?(received|submitted|sent)|successfully (submitted|applied)|we('ve| have) received/i.test(body), errors, challenge, snippet: body.slice(0, 300) };
  });
  if (shot) { fs.mkdirSync(path.dirname(shot), { recursive: true }); await page.screenshot({ path: shot, fullPage: true }).catch(() => {}); }
  const status = r.confirmed ? 'confirmed' : r.challenge ? 'captcha' : r.errors.length ? 'errors' : 'unknown';
  return { status, sent: cands[0].t, url: page.url(), errors: r.errors, snippet: r.snippet, shot };
}
