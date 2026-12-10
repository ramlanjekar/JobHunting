// A text outline of the page for the applier agent: Playwright's accessibility snapshot (roles, names,
// values), cut to what matters. It starts from an open dialog, else the application form, else <main>,
// else the body, drops link URLs unless asked, and stops after `max` lines. Far fewer tokens than a
// screenshot, and it is the page as it is now (after scripts drew it), not its source code.

export async function snapshot(page, { max = 160, links = false, full = false } = {}) {
  const root = full ? 'body' : await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const mark = (el, how) => { el.setAttribute('data-jh-root', how); return how; };
    document.querySelectorAll('[data-jh-root]').forEach((e) => e.removeAttribute('data-jh-root'));
    const dialog = [...document.querySelectorAll('[role=dialog], dialog[open], [aria-modal=true]')]
      .filter((d) => vis(d) && (d.innerText || '').trim().length > 20 && d.querySelector('input, select, textarea, button, a') && !/cookie/i.test(d.innerText || '')).at(-1);
    if (dialog) return mark(dialog, 'dialog');
    const forms = [...document.querySelectorAll('form')].filter(vis)
      .map((f) => ({ f, n: f.querySelectorAll('input:not([type=hidden]), select, textarea').length }))
      .filter((x) => x.n >= 2 && !x.f.closest('header, nav, [role=search]')).sort((a, b) => b.n - a.n);
    if (forms[0]) return mark(forms[0].f, 'form');
    const main = document.querySelector('main, [role=main]');
    if (main && vis(main)) return mark(main, 'main');
    return 'body';
  }).catch(() => 'body');
  const loc = root === 'body' ? page.locator('body') : page.locator('[data-jh-root]').first();
  let text = await loc.ariaSnapshot({ timeout: 15000 }).catch((e) => `(no snapshot: ${e.message.split('\n')[0]})`);
  let lines = text.split('\n');
  if (!links) lines = lines.filter((l) => !/^\s*- \/url:/.test(l));
  lines = lines.filter((l) => !/^\s*- (img|separator)\s*$/.test(l));
  const total = lines.length;
  if (total > max) lines = [...lines.slice(0, max), `… ${total - max} more lines: --max ${Math.min(total, max * 2)}, or --full for the whole page`];
  return `${page.url()}  [${root}]\n${lines.join('\n')}`;
}
