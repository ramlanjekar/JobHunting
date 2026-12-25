// Shared by popup and background: load saved data, inject filler.js into every frame, run it.
import { DEFAULT_PROFILE, DEFAULT_ANSWERS, DEFAULT_JOBS, DEFAULT_EDUCATION } from './defaults.js';

// Optional: a resume.pdf in this folder (git-ignored) is used until one is picked in the popup.
async function bundledResume() {
  const res = await fetch(chrome.runtime.getURL('resume.pdf')).catch(() => null);
  if (!res || !res.ok) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { name: 'Resume.pdf', type: 'application/pdf', base64: btoa(bin) };
}

export async function loadData() {
  const s = await chrome.storage.local.get(['profile', 'answers', 'resume', 'overwrite', 'jobs', 'education']);
  const out = {
    profile: { ...DEFAULT_PROFILE, ...(s.profile || {}) },
    answers: s.answers || DEFAULT_ANSWERS,
    jobs: s.jobs || DEFAULT_JOBS,
    education: s.education || DEFAULT_EDUCATION,
    resume: s.resume || null,
    overwrite: !!s.overwrite,
  };
  if (!out.resume) {
    out.resume = await bundledResume();
    if (out.resume) await chrome.storage.local.set({ resume: out.resume });
  }
  return out;
}

export async function fillActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:|^file:/.test(tab.url || '')) throw new Error('Open a job application page first.');
  const data = await loadData();
  const target = { tabId: tab.id, allFrames: true };
  await chrome.scripting.executeScript({ target, files: ['filler.js'] });
  const results = await chrome.scripting.executeScript({
    target,
    func: (d) => (window.__jobAutofill ? window.__jobAutofill(d) : null),
    args: [data],
  });
  const total = { filled: [], missedRequired: [], resume: null };
  for (const r of results) {
    if (!r.result) continue;
    total.filled.push(...r.result.filled);
    total.missedRequired.push(...r.result.missedRequired);
    total.resume = total.resume || r.result.resume;
  }
  return total;
}
