// Read every form control on the page as a compact list Claude (and autoplan) can act on.
// Each field: { sel, type, label, required, value, options? }. Radio/checkbox groups and
// yes/no button groups come as one field with options: [{ sel, text, checked }].

export async function readFields(page, { combos = [] } = {}) {
  return page.evaluate((combos) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
    const txt = (s) => (s || '').replace(/\s+/g, ' ').trim();
    let n = 0;
    const tag = (el) => { if (!el.dataset.jh) el.dataset.jh = `f${n++}-${Math.random().toString(36).slice(2, 6)}`; return `[data-jh="${el.dataset.jh}"]`; };
    const selOf = (el) => {
      if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`;
      if (el.name && document.getElementsByName(el.name).length === 1) return `[name="${el.name.replace(/"/g, '\\"')}"]`;
      return tag(el);
    };
    // Nearest ancestor (up to 6 levels) holding a legend/label-ish element with text and no control inside.
    const nearLabel = (el, skipOwn) => {
      for (let a = el.parentElement, i = 0; a && i < 6; a = a.parentElement, i++) {
        for (const l of a.querySelectorAll(':scope > legend, :scope > label, :scope > [class*=label], :scope > [class*=Label], :scope > div > [class*=label], :scope > div > legend, :scope > h3, :scope > p[class*=question]')) {
          if ((skipOwn && l.contains(el)) || l.querySelector('input, textarea, select, button')) continue;
          const t = txt(l.innerText); if (t) return t;
        }
      }
      return '';
    };
    const labelOf = (el) => txt(
      (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText) ||
      el.getAttribute('aria-label') ||
      (el.getAttribute('aria-labelledby') && el.getAttribute('aria-labelledby').split(' ').map((id) => document.getElementById(id)?.innerText).join(' ')) ||
      nearLabel(el, false) || el.closest('label')?.innerText || el.placeholder || el.name || '');
    const req = (el, label) => el.required || el.getAttribute('aria-required') === 'true' || /[*✱]\s*$|^[*✱]|\(required\)/i.test(label);

    const fields = []; const groups = new Map();
    document.querySelectorAll('input, select, textarea, [role=combobox], [contenteditable=true]').forEach((el) => {
      const role = el.getAttribute('role');
      let type = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea'
        : el.isContentEditable && el.tagName !== 'INPUT' ? 'textarea' : (el.type || 'text');
      if (['hidden', 'submit', 'button', 'image', 'reset', 'search'].includes(type)) return;
      if (role === 'combobox' || el.getAttribute('aria-autocomplete') === 'list' || combos.some((c) => el.matches(c))) type = 'combo';
      if (type !== 'file' && type !== 'radio' && type !== 'checkbox' && !vis(el)) return;
      if (el.closest('[aria-hidden=true]') && type !== 'file') return;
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
      const btns = [...box.querySelectorAll('button')].filter(vis);
      if (btns.length < 2 || btns.length > 6) return;
      const gl = nearLabel(box, true);
      fields.push({ type: 'buttons', label: gl.slice(0, 200), required: /[*✱]/.test(gl), options: btns.map((b) => ({ sel: tag(b), text: txt(b.innerText), checked: b.getAttribute('aria-pressed') === 'true' || /selected|active/i.test(b.className) })) });
    });

    const send = [...document.querySelectorAll('button, input[type=submit], [role=button], a.button, a.btn')].filter(vis)
      .map((b) => txt(b.innerText || b.value)).filter((t) => /submit|apply|send/i.test(t) && !/with (linkedin|indeed|seek|google)/i.test(t) && t.length < 40);
    const captcha = [...document.querySelectorAll('iframe[src*=recaptcha], iframe[src*=hcaptcha], iframe[src*=turnstile], iframe[src*="challenges.cloudflare"], .g-recaptcha, .h-captcha, .cf-turnstile')];
    const challenge = captcha.some((c) => c.tagName === 'IFRAME' && vis(c) && /bframe|challenge|frame=/.test(c.src) && c.getBoundingClientRect().height > 100);
    const body = txt(document.body.innerText).slice(0, 4000);
    return {
      url: location.href, title: document.title,
      captcha: captcha.length ? (challenge ? 'challenge' : 'present') : '',
      closed: /no longer (accepting|available|open)|position (has been )?(filled|closed)|job (is )?(closed|not found)|page not found/i.test(body) && !fields.length,
      login: !!document.querySelector('input[type=password]'),
      send, fields,
    };
  }, combos);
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
