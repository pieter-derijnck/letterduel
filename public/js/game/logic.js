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

/** Punten in een duel: geraden = 1000 + 200 per bespaarde poging + tijdsbonus tot 1000. */
export function points(p) {
  if (!p) return 0;
  if (p.solved) return 1000 + (6 - p.n) * 200 + Math.max(0, Math.round(1000 * (1 - p.ms / DUEL_MS)));
  let best = 0;
  for (const row of p.rows || []) {
    let s = 0;
    for (const c of row) s += c === '2' ? 60 : c === '1' ? 25 : 0;
    best = Math.max(best, s);
  }
  return best;
}

export const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));

/** ELO-verschil voor een duel. score: 1 winst, 0.5 gelijk, 0 verlies. */
export const eloDelta = (mine, theirs, score) => Math.round(K_DUEL * (score - expected(mine, theirs)));

/** Solo: je speelt tegen de rating van het woord. */
export function soloDelta({ rating, wordRating, solved, guesses, ms }) {
  const S = solved ? Math.max(0.3, Math.min(1, 1 - (guesses - 1) * 0.11 - Math.min(0.15, ms / 1200000))) : 0;
  return Math.round(K_SOLO * (S - expected(rating, wordRating)));
}

/** Het duelwoord staat licht versleuteld in de database, zodat het niet meteen leesbaar is. */
export const enc = w => [...w].map((c, i) => String.fromCharCode(97 + (c.charCodeAt(0) - 97 + 7 * (i + 3)) % 26)).join('');
export const dec = w => [...w].map((c, i) => String.fromCharCode(97 + ((c.charCodeAt(0) - 97 - 7 * (i + 3)) % 26 + 26) % 26)).join('');
