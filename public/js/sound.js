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

function tone(c, freq, at, dur, vol = 0.18, type = 'triangle') {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.015); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  o.connect(g).connect(c.destination); o.start(at); o.stop(at + dur + 0.02);
}

// [frequentie, start (s), duur (s), volume, golfvorm]
const SOUNDS = {
  found: [[523, 0, .25], [659, .1, .25], [784, .2, .25], [1047, .3, .3]],       // tegenstander gevonden
  invite: [[660, 0, .25], [880, .14, .25]],                                     // uitdaging, rematch, achievement
  type: [[1400, 0, .03, .05, 'sine']],                                          // letter typen
  bad: [[180, 0, .12, .12, 'square'], [150, .09, .14, .1, 'square']],           // geen geldig woord
  warn: [[880, 0, .12, .14], [880, .18, .12, .14]],                             // nog 30 s
  tick: [[1000, 0, .05, .08, 'sine']],                                          // laatste 10 s
  win: [[523, 0, .18], [659, .12, .18], [784, .24, .18], [1047, .36, .45, .2]], // gewonnen / geraden
  lose: [[392, 0, .25, .14], [330, .2, .25, .14], [262, .4, .5, .14]],          // verloren / niet geraden
  draw: [[523, 0, .25], [523, .2, .35]],
};

export function play(kind = 'found') {
  if (!on) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + 0.02;
  for (const [f, d, dur, vol = .18, type] of SOUNDS[kind] || []) tone(c, f, t + d, dur, vol, type);
}

/** Gok ingediend: een korte toon per letter, hoger voor geel en groen. */
export function playGuess(pattern) {
  if (!on) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + 0.02;
  [...pattern].forEach((p, i) => tone(c, [330, 494, 659][p], t + i * 0.06, 0.09, 0.07, 'sine'));
}
