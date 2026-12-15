/** Kleine DOM-hulpjes. */
export const $ = id => document.getElementById(id);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function modal(html) {
  $('modal').innerHTML = html;
  $('overlay').hidden = false;
  const f = $('modal').querySelector('input,button');
  f && f.focus();
}
export function closeModal() { $('overlay').hidden = true; }
