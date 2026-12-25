// Injected into every frame of the page. Defines window.__jobAutofill(data) -> report.
// Fills fields only: it never clicks submit/next/apply buttons.
(() => {
  if (window.__jobAutofill) return;

  // ---------- text helpers ----------
  const norm = (s) =>
    String(s || '')
      .replace(/([a-z])([A-Z])/g, '$1 $2') // firstName -> first Name
      .replace(/[_\-.\[\]:*()?#/\\|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const firstNumber = (s) => {
    const m = String(s || '').match(/\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  };

  // Words that mean "this field is about someone/something else" -> never fill name/phone/email there.
  const NOT_ME = /\b(reference|referee|referrer|referr?al|emergency|father|mother|spouse|guardian|manager s|recruiter|hiring manager|parent|nominee)\b/;

  // ---------- field rules ----------
  // Each rule: key (profile key or function), test regex on the field's description, optional skip regex.
  // Order matters: more specific rules first.
  const RULES = [
    { key: 'country_code', re: /\b(country|dial(ing)?|isd|calling|phone|mobile)\s?code\b|\bisd\b/, skip: /with|includ|number|\bno\b/ },
    { key: 'email', re: /\be ?mail\b|\bemail address\b|\bmail id\b/, skip: /confirm|re ?enter|verify|alternate|secondary/, also: 'email' },
    { key: 'email', re: /confirm (your )?e ?mail|re ?enter (your )?e ?mail|verify e ?mail|e ?mail confirm/ },
    { key: 'phone', re: /\b(phone|mobile|cell|telephone|tel|contact|whats ?app)\b( number| no| num)?\b|\bmobile no\b|\bph ?no\b/, skip: /extension|\bext\b|type|email|alternate|secondary|landline|home phone|work phone|office/ },
    { key: 'linkedin', re: /linked ?in/ },
    { key: 'github', re: /git ?hub|git ?lab|\bgit\b/ },
    { key: 'portfolio', re: /portfolio|personal (web ?site|site|url|blog)|\bweb ?site\b|\bblog\b|other url|\burl\b/, skip: /linked ?in|git ?hub|company/ },
    { key: 'expected_ctc', re: /expected|desired|expectation|salary expectation|expected (ctc|salary|compensation|pay)/, need: /ctc|salary|compensation|pay|package|remuneration|lpa|lakhs?|annum|expectation/ },
    { key: 'current_ctc', re: /(current|present|last|existing|previous|drawn)\s?(annual\s)?(ctc|salary|compensation|pay|package|remuneration|fixed)|\bctc\b|\bcurrent salary\b/, skip: /expected|desired/ },
    { key: 'notice', re: /notice ?period|\bnotice\b|how soon can you join|earliest (start|joining)|joining time|days to join|when can you (start|join)|availability to join|serving notice/ },
    { key: 'exp_months', re: /(experience|exp)\b.*\bmonths?\b|\bmonths?\b.*\b(experience|exp)\b/ },
    { key: 'experience', re: /total (work )?experience|years of (relevant |total |professional |work )?experience|experience in years|work experience|\bexperience\b.*\byears?\b|\byears?\b.*\bexperience\b|how many years|\btotal exp\b|^exp(erience)?$|relevant experience/, skip: /month|describe|tell us|summar|detail/ },
    { key: 'sponsorship', re: /sponsor/ },
    { key: 'work_authorization', re: /authori[sz](ed|ation) to work|work authori[sz]ation|legally (authori[sz]ed|eligible|allowed)|eligib(le|ility) to work|right to work|work permit|visa status/ },
    { key: 'willing_to_relocate', re: /relocat/ },
    { key: 'pincode', re: /pin ?code|postal|zip|post ?code/ },
    { key: 'address', re: /\baddress\b|street/, skip: /e ?mail|ip address|web/ },
    { key: 'city', re: /current (city|location)|\bcity\b|\btown\b|\blocation\b|where are you (based|located)|based in|residing|current residence/, skip: /prefer|desired|job location|work location|willing|relocat|office/ },
    { key: 'state', re: /\bstate\b|province|region/, skip: /statement|status/ },
    { key: 'country', re: /\bcountry\b|\bnationality\b|citizenship/, skip: /code|authori/ },
    { key: 'skills', re: /\bskills?\b|key skills|technolog(y|ies)|tech stack/, skip: /years|rate|level/ },
    { key: 'why_change', re: /why (are you |do you want to |did you )?(looking|leaving|seeking|chang|switch|want to (change|leave|switch))|reason (for|of) (change|leaving|job change|switch|looking)|looking for (a )?change/ },
    { key: 'summary', re: /about (yourself|you)\b|tell (us|me) (briefly )?about (yourself|you)|describe yourself|introduce yourself|(profile|professional|career) summary/ },
    { key: 'summary', re: /cover letter|summary|why (should we|do you want|are you interested)|additional information|message to (the )?(hiring|recruiter)/, textareaOnly: true },
    { key: 'dob', re: /date of birth|\bdob\b|birth ?date|birthday/ },
    { key: 'gender', re: /\bgender\b|\bsex\b/ },
    { key: 'open_to_shifts', re: /\bshifts?\b/ },
    { key: 'willing_to_travel', re: /\btravel/ },
    // name rules last: "company name", "college name" etc. were caught above
    { key: 'first_name', re: /first ?name|given ?name|\bfname\b|forename|first$/, skip: /last|middle/ },
    { key: 'last_name', re: /last ?name|sur ?name|family ?name|\blname\b/ },
    { key: 'middle_name', re: /middle ?name/ },
    { key: 'full_name', re: /full ?name|\bname\b|your name|candidate name|applicant name|legal name/, skip: /company|college|university|school|user ?name|first|last|middle|sur ?name|family|nick|file|degree|job|position|employer|institut|organi|account|display|maiden|preferred|board|course|stream|speciali|branch|subject|project|title|designation/ },
  ];

  // autocomplete attribute -> profile key (most reliable when present)
  const AUTOCOMPLETE = {
    'given-name': 'first_name', 'family-name': 'last_name', 'additional-name': 'middle_name', name: 'full_name',
    email: 'email', tel: 'phone', 'tel-national': 'phone', 'tel-country-code': 'country_code',
    'address-level2': 'city',
    'address-level1': 'state', 'country-name': 'country', country: 'country', 'postal-code': 'pincode',
    'street-address': 'address', 'address-line1': 'address', url: 'portfolio',
  };

  // ---------- value for a key, shaped for the field ----------
  function valueFor(key, P, field) {
    const d = field.desc;
    const isNum = field.el.type === 'number';
    const max = field.el.maxLength > 0 ? field.el.maxLength : 0;
    const lpaNum = (v) => {
      const n = parseFloat(v);
      if (isNaN(n)) return v;
      if (/\blakhs?\b|\blpa\b|\blacs?\b|in lakh/.test(d)) return String(n);
      if (/\b(inr|rupees|per annum|annual|p a|rs)\b|₹/.test(d) || (isNum && !/lakh|lpa|lac/.test(d))) return String(Math.round(n * 100000));
      return isNum ? String(n) : `${n} LPA`;
    };
    switch (key) {
      case 'phone': {
        const p = digits(P.phone);
        if (/with (country )?code|including (country )?code|\+91/.test(d)) return `${P.country_code || ''}${p}`;
        return max && max < p.length ? p.slice(-max) : p;
      }
      case 'country_code': return field.el.tagName === 'SELECT' ? P.country_code : P.country_code;
      case 'expected_ctc': return lpaNum(P.expected_ctc_lpa);
      case 'current_ctc': return lpaNum(P.current_ctc_lpa);
      case 'notice':
        if (isNum || /\bdays?\b|in days|no of days|number of days/.test(d)) return P.notice_days;
        if (/\bmonths?\b/.test(d) && !/\bdays?\b/.test(d)) return String(Math.round((parseFloat(P.notice_days) || 0) / 30));
        return P.notice_period;
      case 'experience':
        if (/\bmonths?\b/.test(d)) return P.exp_months;
        if (isNum && field.el.step && !/\./.test(field.el.step) && field.el.step !== 'any') return P.exp_years;
        if (/(whole|integer|in years)/.test(d) && isNum) return P.exp_years;
        return isNum ? P.years_experience : P.years_experience;
      case 'exp_months': return P.exp_months;
      case 'sponsorship': return P.needs_sponsorship;
      case 'work_authorization':
        // Yes/No style question (dropdown, radio, or short "yes/no" text) -> Yes
        if (field.el.tagName === 'SELECT' || field.el.type === 'radio' || /\b(are|do|is) you\b|\?/.test(d)) return 'Yes';
        return P.work_authorization;
      case 'middle_name': return '';
      case 'dob': {
        const m = String(P.dob || '').match(/(\d{1,2})\D(\d{1,2})\D(\d{4})/);
        if (!m) return P.dob;
        const [dd, mm, yyyy] = [m[1].padStart(2, '0'), m[2].padStart(2, '0'), m[3]];
        if (field.el.type === 'date') return `${yyyy}-${mm}-${dd}`;
        if (/mm ?dd ?yyyy|mm\/dd/.test(d) || /mm.dd/i.test(field.el.placeholder || '')) return `${mm}/${dd}/${yyyy}`;
        if (/yyyy ?mm ?dd/.test(d)) return `${yyyy}-${mm}-${dd}`;
        return `${dd}/${mm}/${yyyy}`;
      }
      default: return P[key];
    }
  }

  // ---------- find fields, including open shadow roots ----------
  function allControls(root, out = []) {
    root.querySelectorAll('input, textarea, select, [contenteditable="true"], [role="textbox"]').forEach((el) => out.push(el));
    root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) allControls(el.shadowRoot, out); });
    return out;
  }

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };

  function textOf(el) {
    if (!el) return '';
    const c = el.cloneNode(true);
    c.querySelectorAll('input, select, textarea, option, script, style, button').forEach((x) => x.remove());
    return (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim();
  }

  // Question/label text near a control.
  function labelText(el) {
    const root = el.getRootNode();
    const parts = [];
    if (el.labels && el.labels.length) el.labels.forEach((l) => parts.push(textOf(l)));
    if (el.id && root.querySelector) {
      try { root.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach((l) => parts.push(textOf(l))); } catch {}
    }
    const lb = el.getAttribute('aria-labelledby');
    if (lb) lb.split(/\s+/).forEach((id) => { const n = root.getElementById ? root.getElementById(id) : document.getElementById(id); if (n) parts.push(textOf(n)); });
    const uniq = [...new Set(parts.map((x) => x.trim()).filter(Boolean))];
    if (uniq.length) return uniq.join(' ');
    // Nearest ancestor with short text of its own (Lever, Workday, custom layouts).
    let node = el.parentElement;
    for (let i = 0; i < 5 && node; i++, node = node.parentElement) {
      const controls = node.querySelectorAll('input:not([type=hidden]), textarea, select');
      if (controls.length > 1 && i > 0 && !(el.type === 'radio' || el.type === 'checkbox')) break;
      const t = textOf(node);
      if (t && t.length < 250) return t;
      if (t.length >= 250) break;
    }
    // Previous sibling text
    let prev = el.previousElementSibling;
    for (let i = 0; i < 3 && prev; i++, prev = prev.previousElementSibling) { const t = textOf(prev); if (t) return t; }
    return '';
  }

  function describe(el) {
    const label = labelText(el);
    const attrs = [el.getAttribute('aria-label'), el.placeholder, el.name, el.id, el.getAttribute('data-automation-id'), el.getAttribute('data-qa'), el.title].filter(Boolean).join(' ');
    return { label: norm(label), attrs: norm(attrs), desc: norm(label + ' ' + attrs) };
  }

  // ---------- matching ----------
  function matchRule(field) {
    const ac = (field.el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
    if (AUTOCOMPLETE[ac]) return AUTOCOMPLETE[ac];
    if (field.el.type === 'email') return 'email';
    if (field.el.type === 'tel' && !/code/.test(field.desc)) return 'phone';
    // Try the visible label first (most trustworthy), then the attributes.
    for (const text of [field.label, field.attrs]) {
      if (!text) continue;
      if (NOT_ME.test(text)) return null;
      for (const r of RULES) {
        if (r.textareaOnly && field.el.tagName !== 'TEXTAREA') continue;
        if (!r.re.test(text)) continue;
        if (r.skip && r.skip.test(text)) continue;
        if (r.need && !r.need.test(text)) continue;
        return r.key;
      }
    }
    return null;
  }

  function matchAnswer(text, answers) {
    let best = null;
    for (const a of answers) {
      for (const phrase of String(a.q).split(',').map((s) => norm(s)).filter(Boolean)) {
        if (text.includes(phrase) && (!best || phrase.length > best.len)) best = { a: a.a, len: phrase.length };
      }
    }
    return best ? best.a : null;
  }

  // ---------- setting values (works with React/Vue/Angular) ----------
  const nativeSet = (el, v) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  };
  const key = (el, type, k) =>
    el.dispatchEvent(new KeyboardEvent(type, { key: k, code: k === ' ' ? 'Space' : k, bubbles: true, cancelable: true, composed: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));

  // Fill like a person typing, so validators that wait for keyboard/"touched"/blur events accept the value.
  // 1) focus  2) select old text  3) insert via execCommand (real, trusted beforeinput/input events, exactly what
  // typing produces)  4) fallback: native setter + InputEvent  5) key events, change, blur.
  function setValue(el, v) {
    v = String(v);
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    fire(el, 'focusin');
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    if (el.tagName === 'SELECT') {
      nativeSet(el, v);
      fire(el, 'input');
      fire(el, 'change');
    } else {
      const editable = el.isContentEditable || (el.getAttribute('role') === 'textbox' && !('value' in el));
      const current = () => (editable ? el.textContent : el.value);
      let done = false;
      const last = v.slice(-1) || ' ';
      key(el, 'keydown', last);
      key(el, 'keypress', last);
      const typeable = editable || el.tagName === 'TEXTAREA' || ['text', 'email', 'tel', 'url', 'number', 'search', ''].includes((el.getAttribute('type') || '').toLowerCase());
      let active = document.activeElement;
      while (active && active.shadowRoot && active.shadowRoot.activeElement) active = active.shadowRoot.activeElement;
      try {
        if (!typeable || active !== el) throw 0;
        if (editable) {
          const r = document.createRange();
          r.selectNodeContents(el);
          const sel = getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
        } else if (typeof el.select === 'function') {
          el.select();
        }
        done = document.execCommand('insertText', false, v) && current() === v;
      } catch {}
      if (!done) {
        if (editable) el.textContent = v;
        else nativeSet(el, v);
        el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: v, bubbles: true, cancelable: true, composed: true }));
        el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: v, bubbles: true, composed: true }));
      }
      key(el, 'keyup', last);
      fire(el, 'change');
    }
    el.blur();
    fire(el, 'focusout');
    fire(el, 'blur');
  }

  const YES = /^(yes|y|true|i am|i do|i will|authori[sz]ed|willing)\b/;
  const NO = /^(no|n|false|i am not|i do not|i don ?t|not )\b/;

  // Score how well option text matches the wanted value.
  function optionScore(optText, want, key) {
    const raw = String(optText || '').toLowerCase();
    const o = norm(optText), w = norm(want);
    if (!o || /^(select|choose|please select|none selected|\-+)/.test(o)) return 0;
    if (o === w) return 100;
    if (YES.test(w) && YES.test(o)) return 90;
    if (NO.test(w) && NO.test(o)) return 90;
    if (YES.test(w) !== YES.test(o) && (YES.test(o) || NO.test(o))) return 0;
    // Country code options like "India (+91)"
    if (key === 'country_code') return digits(o) === digits(w) || o.includes('india') ? 80 : 0;
    const wn = firstNumber(w), on = firstNumber(o);
    if (wn !== null && on !== null) {
      // ranges like "10-15 years", "1-2 months", "15+"
      const range = raw.match(/(\d+(?:\.\d+)?)\s*(?:to|-|–|—)\s*(\d+(?:\.\d+)?)/);
      let wv = wn;
      if (key === 'notice' && /month/.test(o) && !/month/.test(w)) wv = wn / 30;
      if (key === 'notice' && /week/.test(o)) wv = wn / 7;
      if (range && wv >= +range[1] && wv <= +range[2]) return 85;
      if (/\+|above|more than|over|or more/.test(raw) && wv >= on) return 70;
      if (/less than|under|below|upto|up to/.test(raw)) return wv < on ? 65 : 0;
      if (Math.floor(wv) === Math.floor(on)) return 75;
      if (Math.abs(wv - on) < 1) return 60;
      return 0;
    }
    if (o.includes(w) || w.includes(o)) return 70;
    const ws = w.split(' ').filter((x) => x.length > 2);
    const hit = ws.filter((x) => o.includes(x)).length;
    return ws.length ? Math.round((hit / ws.length) * 50) : 0;
  }

  function pickSelect(sel, want, key, alt) {
    for (const w of [want, alt]) {
      if (w == null || w === '') continue;
      let best = null, bestScore = 0;
      [...sel.options].forEach((op) => {
        const s = Math.max(optionScore(op.text, w, key), optionScore(op.value, w, key));
        if (s > bestScore) { best = op; bestScore = s; }
      });
      if (best && bestScore >= 50) { setValue(sel, best.value); return best.text; }
    }
    return null;
  }

  function flash(el, ok) {
    el.style.outline = ok ? '2px solid #22a06b' : '2px dashed #e5a000';
    el.style.outlineOffset = '1px';
  }

  // ---------- work history & education (repeated sections) ----------
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const parseMY = (s) => {
    const m = String(s || '').match(/(\d{1,2})\D+(\d{4})/);
    if (m) return { mm: m[1].padStart(2, '0'), yyyy: m[2] };
    const y = String(s || '').match(/\d{4}/);
    return y ? { mm: '', yyyy: y[0] } : null;
  };
  // Shape a stored MM/YYYY for the field: month-only, year-only, <input type=month|date>, or a stated format.
  function fmtDate(s, field) {
    const p = parseMY(s);
    if (!p) return null;
    const d = field.desc, t = field.el.type;
    const hasMonth = /\bmonth\b|\bmm\b/.test(d), hasYear = /\byears?\b|\byyyy\b/.test(d);
    if (hasMonth && !hasYear) return p.mm ? { v: MONTHS[+p.mm - 1].replace(/^./, (c) => c.toUpperCase()), alt: String(+p.mm) } : null;
    if (hasYear && !hasMonth && !/\bdate\b/.test(d)) return { v: p.yyyy };
    const mm = p.mm || '01';
    if (t === 'month') return { v: `${p.yyyy}-${mm}` };
    if (t === 'date') return { v: `${p.yyyy}-${mm}-01` };
    if (/mm ?dd ?yyyy/.test(d)) return { v: `${mm}/01/${p.yyyy}` };
    if (/dd ?mm ?yyyy/.test(d)) return { v: `01/${mm}/${p.yyyy}` };
    if (/yyyy ?mm/.test(d)) return { v: `${p.yyyy}-${mm}` };
    return { v: p.mm ? `${mm}/${p.yyyy}` : p.yyyy };
  }

  // Education level named in the question, e.g. "10th percentage", "HSC board", "Graduation year".
  const LEVELS = [
    ['12th', /\b(12th|12 th|hsc|h s c|intermediate|higher secondary|class xii|class 12|std 12|xii|puc)\b/],
    ['10th', /\b(10th|10 th|ssc|s s c|matric\w*|secondary school|class x|class 10|std 10)\b/],
    ['diploma', /\bdiploma\b/],
    ['pg', /post ?grad\w*|\bpg\b|\bmasters?\b|\bm ?tech\b|\bmca\b|\bmba\b|\bm ?sc\b/],
    ['graduation', /\bgraduat\w*|\bbachelor\w*|\bug\b|\bb ?tech\b|\bb ?sc\b|\bbca\b/],
  ];
  const EDU_ATTRS = [
    ['pct', /percent|\bmarks?\b|cgpa|\bgpa\b|\bgrade\b|\bscore\b|aggregate|\bcpi\b/],
    ['end', /(passing|pass ?out|graduation|completion|leaving)\s?(year|date|month)|year of (passing|graduation|completion)/],
    ['start', /(admission|joining|start|starting)\s?(year|date|month)|year of (joining|admission)/, true],
    ['institute', /college|institut|school|alma mater/],
    ['board', /\bboard\b|universit/],
    ['spec', /speciali[sz]|\bmajor\b|field of study|\bstream\b|discipline|branch|subject/],
    ['degree', /\bdegree\b|qualification|\bcourse\b|education level|highest education|\beducation\b/],
  ];
  const JOB_ATTRS = [
    ['company', /\bcompany\b|employer|organi[sz]ation|\bfirm\b|workplace/, /apply|why|referr|reason|type of|size|industry|web ?site|e ?mail|phone|ctc|salary/],
    ['title', /job title|\btitle\b|designation|\bposition\b|\brole\b/, /apply|desired|preferred|which|you are|interested|course|degree|name of the position|ctc|salary/],
  ];
  // Need a job/education section around them to mean anything.
  const CONTEXT_ATTRS = [
    ['start', /\b(start|starting|from|since|joining|commencement)\b/],
    ['end', /\b(end|ending|to|till|until|leaving|relieving|finish|completion|passing)\b/],
    ['location', /\blocation\b|\bcity\b/],
    ['desc', /description|responsibilit|duties|achievement|role summary|work summary|what did you do/],
  ];
  const CURRENT_JOB = /currently (work|working|employed)|i (currently )?work here|still (work|working)|is (this )?(your )?current|current(ly)? employed|till date|until now|present employer|current (job|employer|company)$/;
  const kindOfText = (t) => {
    t = norm(t);
    if (/total experience/.test(t)) return null;
    if (/experience|employment|work history|career history|professional history|previous jobs?|\bemployers?\b/.test(t)) return 'job';
    if (/education|academic|qualification|schooling/.test(t)) return 'edu';
    return null;
  };

  function makeHistory(data) {
    const jobs = data.jobs || [], edu = data.education || [];
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,legend,[role=heading],.section-title,.section-header,[data-automation-id*="Header"],[data-automation-id*="header"]')];
    const assigned = []; // {el, kind, idx}
    const ptr = { job: -1, edu: -1 };
    const seen = { job: {}, edu: {} };

    const headInfo = headings.map((h) => {
      const t = textOf(h);
      const num = t.match(/\b(\d{1,2})\b/);
      return { h, kind: kindOfText(t), num: num ? +num[1] : null };
    });
    // Section info for a field: kind of the nearest heading, the job/education section it sits in,
    // and an explicit entry number from a heading like "Work Experience 2".
    const sectionOf = (el) => {
      let last = null;
      const section = {};
      for (const hi of headInfo) {
        if (!(hi.h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
        last = hi;
        if (hi.kind && hi.num == null) section[hi.kind] = hi.h;
      }
      const kind = last ? last.kind : null;
      return { kind, section, explicit: last && last.kind && last.num != null ? { kind: last.kind, idx: last.num - 1 } : null };
    };
    const headingKind = (el) => sectionOf(el).kind;
    const curSection = { job: undefined, edu: undefined };
    const near = (el) => {
      let a = el.parentElement;
      for (let i = 0; i < 4 && a; i++, a = a.parentElement) {
        if (a.querySelectorAll('input, select, textarea').length > 14) break;
        for (let k = assigned.length - 1; k >= 0; k--) if (a.contains(assigned[k].el)) return assigned[k];
      }
      return null;
    };
    const pickIdx = (kind, attr, el, fixed) => {
      if (fixed != null) return fixed;
      const si = sectionOf(el);
      if (si.explicit && si.explicit.kind === kind) return si.explicit.idx;
      if ((si.section[kind] || null) !== (curSection[kind] || null)) {
        curSection[kind] = si.section[kind] || null;
        ptr[kind] = -1;
        seen[kind] = {};
      }
      const n = near(el);
      if (n && n.kind === kind && !(seen[kind][n.idx] || new Set()).has(attr)) return n.idx;
      let i = Math.max(ptr[kind], 0);
      if (ptr[kind] < 0) ptr[kind] = 0;
      while ((seen[kind][i] || new Set()).has(attr)) i++;
      return i;
    };
    const mark = (kind, idx, attr, el, fixed) => {
      if (fixed != null) return;
      (seen[kind][idx] ||= new Set()).add(attr);
      ptr[kind] = idx;
      assigned.push({ el, kind, idx });
    };

    function value(kind, idx, attr, field, level) {
      const d = field.desc;
      if (kind === 'job') {
        const j = jobs[idx];
        if (!j) return null;
        switch (attr) {
          case 'company': return j.company ? { v: j.company } : null;
          case 'title': return j.title ? { v: j.title } : null;
          case 'location': return j.location ? { v: j.location } : null;
          case 'desc': return j.description ? { v: j.description } : null;
          case 'start': return fmtDate(j.start, field);
          case 'end':
            if (j.current) return field.el.tagName === 'SELECT' || ['text', 'textarea', ''].includes(field.el.type) ? { v: 'Present' } : null;
            return fmtDate(j.end, field);
        }
        return null;
      }
      const e = level ? edu.find((x) => x.level === level) : edu[idx];
      if (!e) return null;
      switch (attr) {
        case 'degree': return e.degree ? { v: e.degree } : null;
        case 'spec': return e.specialization ? { v: e.specialization } : null;
        case 'institute': return e.institute ? { v: e.institute } : null;
        case 'board': return e.board || e.institute ? { v: e.board || e.institute } : null;
        case 'pct':
          if (/cgpa|\bgpa\b|\bcpi\b/.test(d) && !/percent/.test(d)) return e.cgpa ? { v: e.cgpa } : null;
          return e.percentage ? { v: String(e.percentage).replace(/%/, '') } : null;
        case 'start': return fmtDate(e.start, field);
        case 'end': return fmtDate(e.end, field);
      }
      return null;
    }

    // Month and year parts of one date are separate fields, not a second entry.
    const part = (attr, field) => {
      if (attr !== 'start' && attr !== 'end') return attr;
      const d = field.desc, m = /\bmonth\b/.test(d), y = /\byears?\b/.test(d);
      return attr + (m && !y ? '_m' : y && !m ? '_y' : '');
    };
    const out = (kind, idx, attr, field, level, fixed) => {
      const r = value(kind, idx, attr, field, level);
      mark(kind, idx, part(attr, field), field.el, level ? 0 : fixed);
      return r ? { key: `${kind}_${attr}`, v: r.v, alt: r.alt } : null;
    };

    return {
      // Explicit level ("10th percentage") or a field inside a job/education section (dates, location, description).
      early(field) {
        const t = field.label || field.attrs;
        if (!t || NOT_ME.test(t)) return undefined;
        for (const [level, re] of LEVELS) {
          if (!re.test(t)) continue;
          let attr = null;
          for (const [a, r] of EDU_ATTRS) if (r.test(t)) { attr = a; break; }
          if (!attr && /\byears?\b/.test(t)) attr = 'end';
          if (attr) return out('edu', 0, attr, field, level);
        }
        const kind = headingKind(field.el) || near(field.el)?.kind;
        if (!kind) return undefined;
        for (const [attr, re] of CONTEXT_ATTRS) {
          if (!re.test(t)) continue;
          if ((attr === 'start' || attr === 'end') && t.length > 45) continue;
          if (attr === 'location' && kind !== 'job') continue;
          if (attr === 'desc' && field.el.tagName !== 'TEXTAREA' && !field.el.isContentEditable) continue;
          return out(kind, pickIdx(kind, part(attr, field), field.el), attr, field);
        }
        if (kind === 'edu' && /^(year|passing year)$/.test(t)) return out('edu', pickIdx('edu', 'end', field.el), 'end', field);
        return undefined;
      },
      // Company / title / school / degree / percentage anywhere on the page.
      late(field) {
        const t = field.label || field.attrs;
        if (!t || NOT_ME.test(t)) return undefined;
        for (const [attr, re, skip] of JOB_ATTRS) {
          if (!re.test(t) || (skip && skip.test(t))) continue;
          let fixed = null;
          if (/\b(current|present|latest|most recent|last)\b/.test(t)) fixed = 0;
          else if (/\b(previous|former|past|prior)\b/.test(t)) fixed = 1;
          return out('job', fixed ?? pickIdx('job', attr, field.el), attr, field, null, fixed);
        }
        const eduCtx = headingKind(field.el) === 'edu' || near(field.el)?.kind === 'edu' || /college|universit|degree|qualification|education|school|institut|speciali/.test(t);
        for (const [attr, re, needCtx] of EDU_ATTRS) {
          if (!re.test(t) || needCtx || !eduCtx) continue;
          if (attr === 'degree' && /year|percent|grade|cgpa|gpa/.test(t)) continue;
          const fixed = /highest|latest|most recent/.test(t) ? 0 : null;
          return out('edu', fixed ?? pickIdx('edu', attr, field.el), attr, field, null, fixed);
        }
        return undefined;
      },
      // "I currently work here" checkbox
      currentBox(field) {
        if (!CURRENT_JOB.test(field.label || field.attrs)) return undefined;
        const n = near(field.el);
        const idx = n && n.kind === 'job' ? n.idx : Math.max(ptr.job, 0);
        return jobs[idx] ? !!jobs[idx].current : undefined;
      },
      orgFromAutocomplete(ac) {
        if (ac === 'organization') return jobs[0]?.company;
        if (ac === 'organization-title') return jobs[0]?.title;
        return undefined;
      },
    };
  }

  // ---------- main ----------
  window.__jobAutofill = function (data) {
    const P = data.profile, answers = data.answers || [], overwrite = !!data.overwrite;
    const report = { filled: [], skipped: [], missedRequired: [], resume: null };
    const controls = allControls(document);
    const radiosDone = new Set();
    const H = makeHistory(data);

    const resolve = (field) => {
      const ac = (field.el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
      const org = H.orgFromAutocomplete(ac);
      if (org) return { key: 'job_' + ac, v: org };
      const early = H.early(field);
      if (early !== undefined) return early;
      const key = matchRule(field);
      if (key) {
        const v = valueFor(key, P, field);
        if (v !== undefined && v !== null && v !== '') return { key, v };
      }
      const late = H.late(field);
      if (late !== undefined) return late;
      const a = matchAnswer(field.label || field.desc, answers);
      if (a) return { key: 'answer', v: a };
      return null;
    };

    for (const el of controls) {
      const tag = el.tagName;
      const type = (el.type || '').toLowerCase();
      if (el.disabled || el.readOnly) continue;
      if (['hidden', 'submit', 'button', 'reset', 'image', 'password', 'search', 'range', 'color'].includes(type)) continue;

      // "I currently work here" checkbox; other checkboxes are left alone.
      if (type === 'checkbox') {
        if (!visible(el)) continue;
        const f = describe(el);
        const want = H.currentBox({ el, ...f });
        if (want !== undefined && el.checked !== want) { el.click(); flash(el, true); report.filled.push({ field: f.label, value: want ? 'checked' : 'unchecked' }); }
        continue;
      }

      // File upload -> resume
      if (type === 'file') {
        const f = describe(el);
        const isResume = /resume|\bcv\b|curriculum|bio ?data|upload|attach|document/.test(f.desc) && !/cover|photo|picture|image|avatar|transcript|certificate/.test(f.desc);
        if (isResume && data.resume && (overwrite || !el.files.length)) {
          try {
            const bin = atob(data.resume.base64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const dt = new DataTransfer();
            dt.items.add(new File([bytes], data.resume.name, { type: data.resume.type || 'application/pdf' }));
            el.files = dt.files;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            report.resume = data.resume.name;
            report.filled.push({ field: f.label || 'resume upload', value: data.resume.name });
          } catch (e) { report.skipped.push({ field: 'resume upload', why: String(e) }); }
        }
        continue;
      }

      if (!visible(el)) continue;

      // Radio groups: answer the question, click the matching option.
      if (type === 'radio') {
        const groupKey = el.name || el.closest('[role=radiogroup], fieldset')?.id || Math.random();
        if (radiosDone.has(groupKey)) continue;
        radiosDone.add(groupKey);
        const group = el.name ? controls.filter((x) => x.type === 'radio' && x.name === el.name) : [el];
        if (!overwrite && group.some((r) => r.checked)) continue;
        const box = el.closest('fieldset, [role=radiogroup]') || el.parentElement?.parentElement?.parentElement;
        const legend = box?.querySelector('legend, [id$=label], .label, label:not(:has(input))');
        const qText = norm((legend ? textOf(legend) : '') + ' ' + (box?.getAttribute('aria-label') || '') + ' ' + textOf(box));
        const field = { el, label: qText, attrs: norm(el.name), desc: qText };
        const r = resolve(field);
        if (!r) continue;
        let best = null, bestScore = 0;
        group.forEach((rb) => {
          const lt = rb.labels?.[0] ? textOf(rb.labels[0]) : rb.value;
          const s = Math.max(optionScore(lt, r.v, r.key), optionScore(rb.value, r.v, r.key));
          if (s > bestScore) { best = rb; bestScore = s; }
        });
        if (best && bestScore >= 50) { best.click(); flash(best, true); report.filled.push({ field: qText.slice(0, 80), value: r.v }); }
        continue;
      }

      const hasValue = tag === 'SELECT' ? el.selectedIndex > 0 && !/select|choose/i.test(el.options[el.selectedIndex]?.text || '') : (el.value || el.textContent || '').trim() !== '';
      if (hasValue && !overwrite) continue;

      const f = describe(el);
      const field = { el, ...f };
      const r = resolve(field);
      if (!r) {
        if (el.required || el.getAttribute('aria-required') === 'true') { report.missedRequired.push(f.label || f.attrs); flash(el, false); }
        continue;
      }
      if (tag === 'SELECT') {
        const chosen = pickSelect(el, r.v, r.key, r.alt);
        if (chosen) { flash(el, true); report.filled.push({ field: f.label || f.attrs, value: chosen, key: r.key }); }
        else if (el.required) { report.missedRequired.push(f.label || f.attrs); flash(el, false); }
        continue;
      }
      let v = String(r.v);
      if (type === 'number') { const n = firstNumber(v); if (n === null) continue; v = String(n); }
      if (el.maxLength > 0 && v.length > el.maxLength) v = v.slice(0, el.maxLength);
      setValue(el, v);
      flash(el, true);
      report.filled.push({ field: f.label || f.attrs, value: v, key: r.key });
    }
    return report;
  };
})();
