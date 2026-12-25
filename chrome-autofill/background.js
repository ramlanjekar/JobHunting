import { fillActiveTab } from './fill.js';

// Fills run here, after the popup has closed, so the page has keyboard focus and the
// "typing" (execCommand insertText) produces real input events the site's validation accepts.
async function runFill() {
  let report;
  try {
    const r = await fillActiveTab();
    report = { ok: true, filled: r.filled.length, resume: r.resume, missed: [...new Set(r.missedRequired)].slice(0, 8), at: Date.now() };
    await chrome.action.setBadgeBackgroundColor({ color: r.missedRequired.length ? '#e5a000' : '#22a06b' });
    await chrome.action.setBadgeText({ text: String(r.filled.length) });
  } catch (e) {
    report = { ok: false, error: e.message, at: Date.now() };
    await chrome.action.setBadgeBackgroundColor({ color: '#d33' });
    await chrome.action.setBadgeText({ text: '!' });
  }
  await chrome.storage.local.set({ lastReport: report });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 8000);
}

chrome.commands.onCommand.addListener((cmd) => { if (cmd === 'fill-page') runFill(); });

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'fill') setTimeout(runFill, 250); // let the popup close and focus return to the page
});
