/**
 * Korte geluidjes met de Web Audio API (geen bestanden nodig).
 * Aan/uit wordt bewaard in localStorage; browsers laten geluid pas toe na een klik.
 */
const KEY = 'letterduel.sound';
let ctx = null;
let on = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })();

export const soundOn = () => on;
export function setSound(v) { on = v; try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch {} }

function ac() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
// Eerste klik ontgrendelt het geluid, zodat het later zonder klik kan spelen.
addEventListener('pointerdown', () => { if (on) ac(); }, { once: true, capture: true });

function tone(c, freq, at, dur, vol = 0.18) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.015); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  o.connect(g).connect(c.destination); o.start(at); o.stop(at + dur + 0.02);
}

/** 'found': tegenstander gevonden, 'invite': uitdaging of rematch binnen. */
export function play(kind = 'found') {
  if (!on) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + 0.02;
  const notes = kind === 'invite' ? [[660, 0], [880, 0.14]] : [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3]];
  for (const [f, d] of notes) tone(c, f, t + d, 0.25);
}
