/**
 * Pure spelregels, zonder DOM of database. Makkelijk te testen en later ook
 * bruikbaar op de server (bv. om scores en ELO server-side te controleren).
 */

export const DUEL_MS = 180000;    // duur van een duel
export const K_DUEL = 32;         // ELO K-factor ranked duel
export const K_SOLO = 40;         // K-factor solo ladder
export const START_RATING = 1000;

/** Patroon per letter: 2 = juiste plek, 1 = zit erin, 0 = zit er niet in. */
export function evalGuess(guess, answer) {
  const r = [0, 0, 0, 0, 0], left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) r[i] = 2;
    else left[answer[i]] = (left[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (r[i] !== 2 && left[guess[i]] > 0) { r[i] = 1; left[guess[i]]--; }
  }
  return r.join('');
}

/** Opbouw van de punten bij een geraden woord: basis, pogingenbonus, tijdsbonus. */
export const pointParts = p => ({ base: 1000, guess: (6 - p.n) * 200, time: Math.max(0, Math.round(1000 * (1 - p.ms / DUEL_MS))) });

/** Punten in een duel: geraden = 1000 + 200 per bespaarde poging + tijdsbonus tot 1000. */
export function points(p) {
  if (!p) return 0;
  if (p.solved) { const q = pointParts(p); return q.base + q.guess + q.time; }
  let best = 0;
  for (const row of p.rows || []) {
    let s = 0;
    for (const c of row) s += c === '2' ? 60 : c === '1' ? 25 : 0;
    best = Math.max(best, s);
  }
  return best;
}

export const expected = (ra, rb, scale = 400) => 1 / (1 + 10 ** ((rb - ra) / scale));

/** ELO-verschil voor een duel. score: 1 winst, 0.5 gelijk, 0 verlies. */
export const eloDelta = (mine, theirs, score) => Math.round(K_DUEL * (score - expected(mine, theirs)));

/** Solo: je speelt tegen de rating van het woord.
 *  Geraden: prestatie = 60% pogingen + 40% snelheid (tot 30 s telt als volle snelheid, na 20 min nul),
 *  omgezet naar een score tussen 0.55 en 1. Altijd minstens +SOLO_MIN_WIN.
 *  Niet geraden: score 0, maar nooit meer dan SOLO_MAX_LOSS eraf. */
export const SOLO_MIN_WIN = 8, SOLO_MAX_LOSS = 25;
const GUESS_SCORE = [1, 0.95, 0.85, 0.7, 0.55, 0.4];
export function soloSpeed(ms) {
  const s = Math.max(ms, 0) / 1000;
  return s <= 30 ? 1 : Math.max(0, 1 - Math.log2(s / 30) / Math.log2(40));
}
export function soloDelta({ rating, wordRating, solved, guesses, ms }) {
  const E = expected(rating, wordRating, 800); // vlakkere curve dan duels: woordmoeilijkheid weegt minder zwaar dan je eigen prestatie
  if (!solved) return Math.max(-SOLO_MAX_LOSS, Math.min(-1, Math.round(-K_SOLO * E)));
  const perf = 0.6 * GUESS_SCORE[Math.min(6, Math.max(1, guesses)) - 1] + 0.4 * soloSpeed(ms);
  return Math.max(SOLO_MIN_WIN, Math.round(K_SOLO * (0.55 + 0.45 * perf - E)));
}

/** Het duelwoord staat licht versleuteld in de database, zodat het niet meteen leesbaar is. */
export const enc = w => [...w].map((c, i) => String.fromCharCode(97 + (c.charCodeAt(0) - 97 + 7 * (i + 3)) % 26)).join('');
export const dec = w => [...w].map((c, i) => String.fromCharCode(97 + ((c.charCodeAt(0) - 97 - 7 * (i + 3)) % 26 + 26) % 26)).join('');
