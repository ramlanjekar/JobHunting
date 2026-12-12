// DOM, formatting helpers and the page registry every view adds itself to.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDay = (d) => { if (!d) return '—'; const x = new Date(d.length === 10 ? d + 'T00:00:00' : d); return isNaN(x) ? d : `${x.getDate()} ${MON[x.getMonth()]}`; };
export const hm = (d) => { const x = new Date(d); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
export const daysAgo = (d) => (d ? Math.floor((Date.now() - new Date(d.length === 10 ? d + 'T00:00:00' : d)) / 86400000) : null);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const ext = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.5 2.5L5.5 6.5"/></svg>';
export const RPILL = (r) => `<span class="pill ${r === 'india' ? 'india' : 'world'}">${r === 'india' ? 'IN' : 'WORLD'}</span>`;

export const VIEWS = {};
