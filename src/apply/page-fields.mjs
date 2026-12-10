// Read every form control on the page as a compact list Claude (and autoplan) can act on.
// Each field: { sel, type, label, required, value, options? }. Radio/checkbox groups and
// yes/no button groups come as one field with options: [{ sel, text, checked }].
//
// Also read: the page's buttons by what they do (entry opens the form, handoff leaves for the employer's
// form, quick is a one-click apply that sends, send, next, applied, login), embedded hiring-system forms
// (iframes), and whether the page is closed, a sign-in, or has a captcha.
// Cookie banners are not the form: their controls are left out.
import generic from './platforms/generic.mjs';

const KINDS = ['entry', 'handoff', 'quickApply', 'send', 'next', 'applied', 'loginWall'];
const rx = (r) => (r ? { s: r.source, f: r.flags } : null);

// A whole-page bot check (Cloudflare "Just a moment...", "Additional Verification Required", DataDome,
// PerimeterX "Press & Hold"): the page is the check itself, with no widget iframe to see. The user's to solve.
export const BOT_WALL = /^(just a moment|attention required|additional verification required|verify(ing)? you are (a )?human|are you a robot|access to this page has been denied|press (&|and) hold)\b/i;
/** True when the page's title or first heading is a bot check. */
export const isBotWall = (title, heading) => BOT_WALL.test(String(title || '').trim()) || BOT_WALL.test(String(heading || '').trim());

export async function readFields(page, { combos = [], adapter = generic } = {}) {
  const res = Object.fromEntries(KINDS.map((k) => [k, rx(adapter[k] === undefined ? generic[k] : adapter[k])]));
  return page.evaluate(({ combos, res, wall }) => {
    const R = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v ? new RegExp(v.s, v.f) : null]));
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
    const txt = (s) => (s || '').replace(/\s+/g, ' ').trim();
    let n = 0;
    const tag = (el) => { if (!el.dataset.jh) el.dataset.jh = `f${n++}-${Math.random().toString(36).slice(2, 6)}`; return `[data-jh="${el.dataset.jh}"]`; };
    const selOf = (el) => {
      if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`;
      if (el.name && document.getElementsByName(el.name).length === 1) return `[name="${el.name.replace(/"/g, '\\"')}"]`;
      return tag(el);
    };
    // A cookie banner: a known consent tool, or a fixed/sticky box that talks about cookies.
    const KNOWN_BANNER = '#onetrust-consent-sdk, #onetrust-banner-sdk, #CybotCookiebotDialog, #truste-consent-track, .truste_box_overlay, #usercentrics-root, .cc-window, #cookie-law-info-bar, #cmpbox, .osano-cm-window';
    const bannerOf = (el) => {
      const known = el.closest(KNOWN_BANNER);
      if (known) return known;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const pos = getComputedStyle(a).position;
        if ((pos === 'fixed' || pos === 'sticky') && /cookie/i.test(a.innerText || '')) return a;
      }
      return null;
    };
    // Site search boxes in headers are not the form.
    const isSearch = (el) => !!el.closest('header, nav, [role=search], [role=banner], form[action*=search i]') ||
      /search|keyword|designation|skills, designations/i.test(`${el.placeholder || ''} ${el.getAttribute('aria-label') || ''} ${el.name || ''} ${el.id || ''}`);
    // Nearest ancestor (up to 6 levels) holding a legend/label-ish element with text and no control inside.
    const nearLabel = (el, skipOwn) => {
      for (let a = el.parentElement, i = 0; a && i < 6; a = a.parentElement, i++) {
        for (const l of a.querySelectorAll(':scope > legend, :scope > label, :scope > [class*=label], :scope > [class*=Label], :scope > div > [class*=label], :scope > div > legend, :scope > h3, :scope > p[class*=question]')) {
          if ((skipOwn && l.contains(el)) || l.querySelector('input, textarea, select, button')) continue;
          const t = txt(l.innerText); if (t) return t + star(l, t);
        }
      }
      return '';
    };
    // A required mark drawn by CSS (label::after { content: "*" }, Ashby) is not in innerText.
    const star = (l, t) => (!/[*✱]\s*$/.test(t) && /[*✱]/.test(`${getComputedStyle(l, '::after').content}${getComputedStyle(l, '::before').content}`) ? '*' : '');
    const forLabel = (el) => { const l = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`); const t = l ? txt(l.innerText) : ''; return t ? t + star(l, t) : ''; };
    const labelOf = (el) => txt(
      forLabel(el) ||
      el.getAttribute('aria-label') ||
      (el.getAttribute('aria-labelledby') && el.getAttribute('aria-labelledby').split(' ').map((id) => document.getElementById(id)?.innerText).join(' ')) ||
      nearLabel(el, false) || el.closest('label')?.innerText || el.placeholder || el.name || '');
    const req = (el, label) => el.required || el.getAttribute('aria-required') === 'true' || /[*✱]\s*$|^[*✱]|\(required\)/i.test(label);

    const fields = []; const groups = new Map();
    document.querySelectorAll('input, select, textarea, [role=combobox], [contenteditable=true]').forEach((el) => {
      const role = el.getAttribute('role');
      let type = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea'
        : el.isContentEditable && el.tagName !== 'INPUT' ? 'textarea' : (el.type || 'text');
      if (['hidden', 'submit', 'button', 'image', 'reset', 'search', 'password'].includes(type)) return;
      if (role === 'combobox' || el.getAttribute('aria-autocomplete') === 'list' || combos.some((c) => el.matches(c))) type = 'combo';
      if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && !vis(el)) return;
      if (el.closest('[aria-hidden=true]') && type !== 'file') return;
      if (bannerOf(el) || (type !== 'file' && isSearch(el))) return;
      if (el.name === 'website' && /robots/i.test(el.closest('div')?.innerText || '')) return; // honeypot (Workday "beecatcher")
      const label = labelOf(el);
      if (type === 'radio' || type === 'checkbox') {
        const key = el.name || tag(el);
        const optText = txt(el.closest('label')?.innerText || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText) || el.value);
        let g = groups.get(key);
        if (!g) {
          const gl = txt(el.closest('fieldset')?.querySelector('legend')?.innerText) || nearLabel(el.closest('label') || el, true) || optText;
          g = { type, label: gl.slice(0, 200), required: req(el, gl), options: [] };
          groups.set(key, g); fields.push(g);
        }
        g.options.push({ sel: el.id ? `#${CSS.escape(el.id)}` : tag(el), text: optText.slice(0, 120), checked: el.checked });
        return;
      }
      const f = { sel: selOf(el), type, label: label.slice(0, 200), required: req(el, label) };
      if (type === 'select') {
        f.options = [...el.options].map((o) => txt(o.text)).filter((t) => t && !/^(select|choose|--)/i.test(t)).slice(0, 80);
        f.value = el.value ? txt(el.selectedOptions[0]?.text) : '';
        if (/^(select|choose|--)/i.test(f.value)) f.value = '';
      } else if (type === 'file') {
        f.value = el.files?.[0]?.name || '';
        f.accept = el.accept || '';
      } else f.value = el.isContentEditable && el.tagName !== 'INPUT' ? txt(el.innerText) : el.value;
      fields.push(f);
    });

    // Yes/No style button groups (Ashby and others): buttons that toggle aria-pressed or sit in a yes/no container.
    document.querySelectorAll('[class*=yesno], [class*=YesNo], [role=radiogroup]').forEach((box) => {
      if (bannerOf(box)) return;
      const btns = [...box.querySelectorAll('button')].filter(vis);
      if (btns.length < 2 || btns.length > 6) return;
      const gl = nearLabel(box, true);
      fields.push({ type: 'buttons', label: gl.slice(0, 200), required: /[*✱]/.test(gl), options: btns.map((b) => ({ sel: tag(b), text: txt(b.innerText), checked: b.getAttribute('aria-pressed') === 'true' || /selected|active/i.test(b.className) })) });
    });

    // Dropdowns drawn as a button that opens a list (Workday's "Select One"): a field, filled with `combo`.
    document.querySelectorAll('button[aria-haspopup=listbox]').forEach((el) => {
      if (!vis(el) || bannerOf(el) || isSearch(el) || el.closest('[aria-hidden=true]')) return;
      const shown = txt(el.innerText);
      const aria = txt(el.getAttribute('aria-label'));
      const own = shown && aria.toLowerCase().includes(shown.toLowerCase()) ? txt(aria.slice(0, aria.toLowerCase().lastIndexOf(shown.toLowerCase()))) : txt(aria.replace(/\s*required\s*$/i, ''));
      // The question: its <label for>, the aria-label before the shown value, or the group's question text.
      const grp = el.closest('[role=group], fieldset');
      const asked = grp ? [...grp.querySelectorAll('legend, label, p, [class*=label]')].filter((p) => !p.contains(el) && !p.querySelector('button, input, select, textarea')).map((p) => txt(p.innerText)).filter(Boolean) : [];
      const label = forLabel(el) || own || asked.reverse().find((t) => /[?*✱]\s*$/.test(t)) || txt(grp?.getAttribute('aria-label')) || asked[0] || '';
      fields.push({ sel: selOf(el), type: 'combo', label: label.slice(0, 200), required: /required\s*$/i.test(aria) || el.getAttribute('aria-required') === 'true' || /[*✱]\s*$/.test(label),
        value: /^(select( one)?|choose( one)?|--.*)?$/i.test(shown) ? '' : shown });
    });

    // A Yes/No button group often has a hidden checkbox or radio behind it (Ashby): one question, not two.
    const btnLabels = new Set(fields.filter((f) => f.type === 'buttons').map((f) => f.label));
    for (let i = fields.length - 1; i >= 0; i--)
      if ((fields[i].type === 'checkbox' || fields[i].type === 'radio') && btnLabels.has(fields[i].label)) fields.splice(i, 1);

    // A form is there when something can be typed or chosen: checkboxes and file inputs alone are not one
    // (posting pages carry stray toggles: Apple's page has a hidden checkbox).
    const isForm = fields.some((f) => !['file', 'checkbox', 'radio'].includes(f.type));
    const NEVER = /with (linkedin|indeed|seek|google|apple|facebook)|autofill with/i;
    const buttons = []; const seen = new Set();
    const LAYER = '[role=dialog], [aria-modal=true], dialog[open], [role=menu], [role=listbox]';
    for (const b of document.querySelectorAll('button, input[type=submit], input[type=button], [role=button], [role=menuitem], a')) {
      if (b.getAttribute('aria-expanded') === 'true' && b.getAttribute('aria-haspopup')) continue; // its menu is open: the items are the way on
      const t = txt(b.innerText || b.value || b.getAttribute('aria-label'));
      if (!t || t.length > 60 || NEVER.test(t)) continue;
      if (!vis(b) || bannerOf(b)) continue;
      let kind = '';
      if (R.handoff?.test(t)) kind = 'handoff';
      else if (R.loginWall?.test(t)) kind = 'login';
      else if (R.applied?.test(t)) kind = 'applied';
      else if (R.quickApply?.test(t)) kind = 'quick';
      else if (R.next?.test(t)) kind = 'next';
      else if (isForm && R.send?.test(t)) kind = 'send';
      else if (!isForm && (R.entry?.test(t) || (R.send?.test(t) && /apply/i.test(t)))) kind = 'entry';
      if (!kind) continue;
      // Two controls with the same text and job (top and bottom "Apply now") are one action.
      const inLayer = !!b.closest(LAYER);
      if (seen.has(`${kind}|${t.toLowerCase()}|${inLayer}`)) continue;
      seen.add(`${kind}|${t.toLowerCase()}|${inLayer}`);
      buttons.push({ kind, text: t, sel: tag(b), href: b.tagName === 'A' ? b.href : '', ...(inLayer ? { layer: true } : {}) });
    }

    const ATS_FRAME = /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkdayjobs\.com|icims\.com|recruitee\.com|breezy\.hr|teamtailor\.com|bamboohr\.com|applytojob\.com|jobvite\.com|successfactors|jobs2web/i;
    const frames = [...document.querySelectorAll('iframe')].filter((f) => vis(f) && f.getBoundingClientRect().height > 150 && ATS_FRAME.test(f.src)).map((f) => f.src);

    const captcha = [...document.querySelectorAll('iframe[src*=recaptcha], iframe[src*=hcaptcha], iframe[src*=turnstile], iframe[src*="challenges.cloudflare"], .g-recaptcha, .h-captcha, .cf-turnstile')];
    const h1 = txt([...document.querySelectorAll('h1, h2')].find(vis)?.innerText);
    const botWall = new RegExp(wall.s, wall.f).test(txt(document.title)) || new RegExp(wall.s, wall.f).test(h1);
    const challenge = botWall || captcha.some((c) => c.tagName === 'IFRAME' && vis(c) && /bframe|challenge|frame=/.test(c.src) && c.getBoundingClientRect().height > 100);
    const body = txt(document.body?.innerText).slice(0, 6000);
    const pw = [...document.querySelectorAll('input[type=password]')].some(vis);
    return {
      url: location.href, title: document.title,
      captcha: challenge ? 'challenge' : captcha.length ? 'present' : '',
      closed: !isForm && /no longer (accepting|available|open|active)|position (has been )?(filled|closed)|job (is )?(closed|not found|expired)|this job has expired|page not found|job you are looking for (is|was)/i.test(body),
      // A sign-in page: a visible password box, a "log in to apply" button, or an identity provider's page.
      login: pw || buttons.some((b) => b.kind === 'login') ||
        (!isForm && (/(^|\.)(idmsa\.apple\.com|accounts\.google\.com|login\.microsoftonline\.com|auth0\.com|okta\.com)$/i.test(location.hostname) ||
          /\/(sign-?in|log-?in|auth|sso)(\/|\?|$)/i.test(location.pathname) || /^(sign in|log ?in|create (an )?account)\b/i.test(document.title))),
      applied: buttons.some((b) => b.kind === 'applied'),
      buttons, frames, fields,
      send: buttons.filter((b) => b.kind === 'send' || b.kind === 'quick').map((b) => b.text),
    };
  }, { combos, res, wall: rx(BOT_WALL) });
}

/** One line per field: compact for reading. */
export function describe(f) {
  const r = f.required ? '*' : ' ';
  if (f.options && f.type !== 'select') {
    const opts = f.options.map((o) => `${o.checked ? '[x]' : '[ ]'} ${o.text} -> ${o.sel}`).join(' ; ');
    return `${r} ${f.type} "${f.label}" { ${opts} }`;
  }
  const opts = f.options ? ` {${f.options.slice(0, 25).join(' | ')}${f.options.length > 25 ? ` | +${f.options.length - 25}` : ''}}` : '';
  const val = f.value ? ` = "${String(f.value).slice(0, 80)}"` : '';
  return `${r} ${f.sel} ${f.type} "${f.label}"${opts}${val}`;
}

/** Buttons, one line: `entry "Apply now" -> [data-jh=..]`. */
export const describeButtons = (bs) => bs.map((b) => `${b.kind} "${b.text}" -> ${b.sel}`).join('\n');
