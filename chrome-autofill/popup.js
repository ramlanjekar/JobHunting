import { PROFILE_FIELDS, JOB_FIELDS, EDU_FIELDS } from './defaults.js';
import { loadData } from './fill.js';

const $ = (id) => document.getElementById(id);
let data;

// Editable list of cards (jobs, education). schema: [key, label, type?, options?]
function listEditor(boxId, schema, titleOf) {
  const box = $(boxId);
  const renumber = () => [...box.children].forEach((c, i) => (c.querySelector('.n').textContent = `${titleOf} ${i + 1}`));
  function add(item = {}) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = '<div class="top"><span class="n"></span><span><button data-a="up" title="Move up">↑</button><button data-a="del" title="Remove">×</button></span></div>';
    for (const [key, label, type, options] of schema) {
      let inp;
      if (type === 'checkbox') {
        const l = document.createElement('label');
        l.className = 'f';
        inp = document.createElement('input');
        inp.type = 'checkbox';
        inp.checked = !!item[key];
        l.append(inp, ' ' + label);
        inp.dataset.key = key;
        card.append(l);
        continue;
      }
      const l = document.createElement('label');
      l.className = 'f';
      l.textContent = label;
      if (type === 'select') {
        inp = document.createElement('select');
        options.forEach((o) => inp.add(new Option(o, o)));
        inp.value = item[key] || options[0];
      } else {
        inp = document.createElement(type === 'textarea' ? 'textarea' : 'input');
        if (type !== 'textarea') inp.type = 'text';
        inp.value = item[key] || '';
      }
      inp.dataset.key = key;
      card.append(l, inp);
    }
    card.querySelector('[data-a=del]').onclick = () => { card.remove(); renumber(); };
    card.querySelector('[data-a=up]').onclick = () => { if (card.previousElementSibling) box.insertBefore(card, card.previousElementSibling); renumber(); };
    box.appendChild(card);
    renumber();
  }
  return {
    set(items) { box.innerHTML = ''; items.forEach(add); },
    add,
    get() {
      return [...box.children].map((c) => {
        const o = {};
        c.querySelectorAll('[data-key]').forEach((i) => (o[i.dataset.key] = i.type === 'checkbox' ? i.checked : i.value.trim()));
        return o;
      });
    },
  };
}
const jobsEd = listEditor('jobs', JOB_FIELDS, 'Job');
const eduEd = listEditor('education', EDU_FIELDS, 'Education');

function answerRow(a = { q: '', a: '' }) {
  const row = document.createElement('div');
  row.className = 'ans';
  row.innerHTML = '<input type="text" placeholder="question words"><input type="text" placeholder="answer"><button title="Remove">×</button>';
  row.children[0].value = a.q;
  row.children[1].value = a.a;
  row.children[2].onclick = () => row.remove();
  $('answers').appendChild(row);
}

async function render() {
  data = await loadData();
  $('overwrite').checked = data.overwrite;
  const box = $('profile');
  box.innerHTML = '';
  for (const [key, label] of PROFILE_FIELDS) {
    const l = document.createElement('label');
    l.className = 'f';
    l.textContent = label;
    const long = key === 'summary' || key === 'work_authorization';
    const inp = document.createElement(long ? 'textarea' : 'input');
    if (!long) inp.type = 'text';
    inp.dataset.key = key;
    inp.value = data.profile[key] || '';
    box.append(l, inp);
  }
  $('answers').innerHTML = '';
  data.answers.forEach(answerRow);
  $('resumeName').textContent = data.resume ? data.resume.name : 'none';
  jobsEd.set(data.jobs);
  eduEd.set(data.education);
}

async function save() {
  const profile = {};
  document.querySelectorAll('#profile [data-key]').forEach((i) => (profile[i.dataset.key] = i.value.trim()));
  const answers = [...document.querySelectorAll('#answers .ans')]
    .map((r) => ({ q: r.children[0].value.trim(), a: r.children[1].value.trim() }))
    .filter((a) => a.q && a.a);
  const jobs = jobsEd.get().filter((j) => j.company || j.title);
  const education = eduEd.get().filter((e) => e.degree || e.institute);
  await chrome.storage.local.set({ profile, answers, jobs, education, overwrite: $('overwrite').checked });
  $('saved').textContent = 'Saved';
  setTimeout(() => ($('saved').textContent = ''), 1500);
}

$('save').onclick = save;
$('addAns').onclick = () => answerRow();
$('addJob').onclick = () => jobsEd.add();
$('addEdu').onclick = () => eduEd.add();
$('overwrite').onchange = () => chrome.storage.local.set({ overwrite: $('overwrite').checked });

$('resumeFile').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  await chrome.storage.local.set({ resume: { name: file.name, type: file.type || 'application/pdf', base64: btoa(bin) } });
  $('resumeName').textContent = file.name;
};

$('fill').onclick = async () => {
  await save();
  chrome.runtime.sendMessage({ type: 'fill' });
  window.close(); // focus goes back to the page; the badge shows the count, reopen for details
};

async function showLastReport() {
  const { lastReport: r } = await chrome.storage.local.get('lastReport');
  if (!r || Date.now() - r.at > 10 * 60 * 1000) return;
  const st = $('status');
  if (!r.ok) { st.className = 'err'; st.textContent = 'Last fill: ' + r.error; return; }
  let msg = `Last fill: ✔ ${r.filled} field(s)${r.resume ? ' + resume attached' : ''}.`;
  if (r.missed.length) msg += `\n⚠ Required, not filled (orange): ${r.missed.join('; ')}`;
  msg += '\nCheck the page, then submit yourself.';
  st.className = r.filled ? 'ok' : 'warn';
  st.textContent = msg;
}

showLastReport();
render();
