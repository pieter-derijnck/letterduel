/**
 * Pure spelregels, zonder DOM of database. Makkelijk te testen en later ook
 * bruikbaar op de server (bv. om scores en ELO server-side te controleren).
 */

export const DUEL_MS = 180000;    // duur van een duel
export const K_DUEL = 32;         // ELO K-factor ranked duel
export const K_SOLO = 40;         // K-factor solo ladder
export const START_RATING = 600;   // iedereen begint (en elk seizoen opnieuw) op 600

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

/** Reeksbonus: vanaf de 2e winst (of geraden solo) op rij +1, oplopend tot +5. */
export const STREAK_MAX_BONUS = 5;
export const streakBonus = streak => Math.min(STREAK_MAX_BONUS, Math.max(0, streak - 1));

/**
 * Rangen op de ELO-ladder (start 1000). Namen: nl / en.
 * color = kleur van badge en grafiek.
 */
export const RANKS = [
  { min: -Infinity, id: 'dys',    nl: 'Dyslexie',          en: 'Dyslexic',          color: '#9a8c9e' },
  { min: 500,       id: 'soup',   nl: 'Lettersoep',        en: 'Alphabet Soup',     color: '#c98b5a' },
  { min: 800,       id: 'vowel',  nl: 'Klinkerklungel',    en: 'Vowel Fumbler',     color: '#c3ccd8' },
  { min: 1000,      id: 'juggle', nl: 'Woordjongleur',     en: 'Word Juggler',      color: '#f0c94a' },
  { min: 1200,      id: 'hero',   nl: 'Spellingsheld',     en: 'Spelling Hero',     color: '#3fd0a4' },
  { min: 1400,      id: 'beast',  nl: 'Taalbeest',         en: 'Grammar Beast',     color: '#4aa8ff' },
  { min: 1600,      id: 'smith',  nl: 'Woordsmid',         en: 'Wordsmith',         color: '#b57bff' },
  { min: 1800,      id: 'legend', nl: 'Lexicon-legende',   en: 'Lexicon Legend',    color: '#ff6b9a' },
  { min: 2000,      id: 'aura',   nl: 'Aura Word Wizard',  en: 'Aura Word Wizard',  color: '#ffe27a' },
];
export const rankOf = rating => { let r = RANKS[0]; for (const x of RANKS) if ((rating ?? START_RATING) >= x.min) r = x; return r; };

/* ---------- seizoenen: elke maand terug naar START_RATING ---------- */
export const SEASON_BOOST = 2;        // winst × (1 + 2 × afstand) net na de reset
export const SEASON_MAX_LOSSES = 5;   // na 5 verliezen in het seizoen geen inhaalbonus meer
export const SEASON_TZ = 'Europe/Brussels';

/** Seizoen-id 'JJJJ-MM' (maand in Belgische tijd). */
export function seasonId(t) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: SEASON_TZ, year: 'numeric', month: '2-digit' }).formatToParts(new Date(t));
  return p.find(x => x.type === 'year').value + '-' + p.find(x => x.type === 'month').value;
}

/** Afstand tot je ELO van vorig seizoen: 1 net na de reset, 0 als je er terug bent. */
export function seasonGap(prev, now) {
  if (!prev || prev <= START_RATING) return 0;
  return Math.max(0, Math.min(1, (prev - now) / (prev - START_RATING)));
}

/** Inhaalbonus bovenop een ELO-winst (nooit op verlies). */
export function seasonBonus(gain, prev, now, losses = 0) {
  if (gain <= 0 || losses >= SEASON_MAX_LOSSES) return 0;
  return Math.round(gain * SEASON_BOOST * seasonGap(prev, now));
}

/* ---------- woord van de dag ---------- */
/** Dag-id 'JJJJ-MM-DD' in Belgische tijd: om middernacht komt er een nieuw woord. */
export function dayId(t) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SEASON_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}
/** Volgorde van de daglijst: geraden eerst, dan minder pogingen, dan sneller. */
export const dailyOrder = (a, b) => (b.solved - a.solved) || (a.solved ? a.n - b.n : 0) || a.ms - b.ms;

/* ---------- achievements ---------- */
// p = speler NA het potje, e = het potje: { k: 'r'|'p'|'s'|'d', solved, n, ms, win, my, opp }
export const ACH = [
  { id: 'first', icon: '🎉', nl: ['Eerste zege', 'Win je eerste ranked duel'], en: ['First win', 'Win your first ranked duel'], test: (p, e) => e?.k === 'r' && e.win },
  { id: 'two', icon: '✌️', nl: ['Twee is genoeg', 'Raad een woord in 2 pogingen'], en: ['Two is enough', 'Solve a word in 2 guesses'], test: (p, e) => e?.solved && e.n === 2 },
  { id: 'ace', icon: '🎯', nl: ['In één keer', 'Raad een woord in 1 poging'], en: ['Hole in one', 'Solve a word in 1 guess'], test: (p, e) => e?.solved && e.n === 1 },
  { id: 'fast', icon: '⚡', nl: ['Bliksem', 'Raad een duelwoord in minder dan 15 s'], en: ['Lightning', 'Solve a duel word in under 15 s'], test: (p, e) => (e?.k === 'r' || e?.k === 'p') && e.solved && e.ms < 15000 },
  { id: 'clutch', icon: '⏱️', nl: ['Op het nippertje', 'Raad een duelwoord in de laatste 10 s'], en: ['Clutch', 'Solve a duel word in the last 10 s'], test: (p, e) => (e?.k === 'r' || e?.k === 'p') && e.solved && e.ms > DUEL_MS - 10000 },
  { id: 'giant', icon: '🗡️', nl: ['Reuzendoder', 'Versla iemand met 200+ ELO meer dan jij'], en: ['Giant slayer', 'Beat someone rated 200+ above you'], test: (p, e) => e?.k === 'r' && e.win && e.opp - e.my >= 200 },
  { id: 'streak5', icon: '🔥', nl: ['On fire', '5 ranked duels op rij gewonnen'], en: ['On fire', 'Win 5 ranked duels in a row'], test: p => (p.bestStreak || 0) >= 5 },
  { id: 'streak10', icon: '☄️', nl: ['Onstuitbaar', '10 ranked duels op rij gewonnen'], en: ['Unstoppable', 'Win 10 ranked duels in a row'], test: p => (p.bestStreak || 0) >= 10 },
  { id: 'solo10', icon: '🧠', nl: ['Woordenboek', '10 solo-woorden op rij geraden'], en: ['Walking dictionary', 'Solve 10 solo words in a row'], test: p => (p.soloBestStreak || 0) >= 10 },
  { id: 'duels50', icon: '⚔️', nl: ['Veteraan', 'Speel 50 ranked duels'], en: ['Veteran', 'Play 50 ranked duels'], test: p => (p.games || 0) >= 50 },
  { id: 'solo100', icon: '📚', nl: ['Boekenwurm', 'Speel 100 solo-potjes'], en: ['Bookworm', 'Play 100 solo games'], test: p => (p.soloGames || 0) >= 100 },
  { id: 'daily7', icon: '📅', nl: ['Dagelijkse kost', 'Speel 7 keer het woord van de dag'], en: ['Daily habit', 'Play the word of the day 7 times'], test: p => (p.dailyN || 0) >= 7 },
  { id: 'hero', icon: '🦸', nl: ['Spellingsheld', 'Haal 1200 ELO of solo-ELO'], en: ['Spelling hero', 'Reach 1200 ELO or solo ELO'], test: p => Math.max(p.elo || 0, p.solo || 0) >= 1200 },
  { id: 'aura', icon: '🧙', nl: ['Aura Word Wizard', 'Haal 2000 ELO of solo-ELO'], en: ['Aura Word Wizard', 'Reach 2000 ELO or solo ELO'], test: p => Math.max(p.elo || 0, p.solo || 0) >= 2000 },
];
/** Nieuwe achievements na een potje: [id, ...] die de speler nog niet had. */
export const newAch = (p, e) => ACH.filter(a => !p.ach?.[a.id] && a.test(p, e)).map(a => a.id);
