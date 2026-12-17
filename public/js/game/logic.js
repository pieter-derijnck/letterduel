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

/* ---------- achievements met levels ---------- */
// Elk achievement heeft 8 levels (drempels in lv). v(p) geeft de waarde van de speler:
// een teller in p.ac (bijgehouden door de spelmotor) of een vaste teller zoals bestStreak.
// x: 1 = extra achievement (onder "toon meer").
export const ACH_LEVELS = 8;
const T = [1, 5, 10, 25, 50, 100, 250, 500];
const cnt = k => p => p.ac?.[k] || 0;
export const ACH = [
  { id: 'wins', icon: '🏆', v: cnt('wins'), lv: T, nl: ['Winnaar', 'Win {n} ranked duels'], en: ['Winner', 'Win {n} ranked duels'] },
  { id: 'two', icon: '✌️', v: cnt('two'), lv: [1, 3, 5, 10, 25, 50, 100, 200], nl: ['Twee is genoeg', 'Raad {n}× een woord in 2 pogingen'], en: ['Two is enough', 'Solve a word in 2 guesses {n}×'] },
  { id: 'ace', icon: '🎯', v: cnt('ace'), lv: [1, 2, 3, 5, 8, 12, 20, 30], nl: ['In één keer', 'Raad {n}× een woord in 1 poging'], en: ['Hole in one', 'Solve a word in 1 guess {n}×'] },
  { id: 'fast', icon: '⚡', v: cnt('fast'), lv: [1, 3, 5, 10, 20, 40, 75, 150], nl: ['Bliksem', 'Raad {n}× een duelwoord in minder dan 15 s'], en: ['Lightning', 'Solve a duel word in under 15 s {n}×'] },
  { id: 'clutch', icon: '⏱️', v: cnt('clutch'), lv: [1, 2, 3, 5, 8, 12, 20, 30], nl: ['Op het nippertje', 'Raad {n}× een duelwoord in de laatste 10 s'], en: ['Clutch', 'Solve a duel word in the last 10 s {n}×'] },
  { id: 'giant', icon: '🗡️', v: cnt('giant'), lv: [1, 2, 3, 5, 10, 15, 25, 40], nl: ['Reuzendoder', 'Versla {n}× iemand met 200+ ELO meer dan jij'], en: ['Giant slayer', 'Beat someone rated 200+ above you {n}×'] },
  { id: 'streak', icon: '🔥', v: p => p.bestStreak || 0, lv: [3, 5, 7, 10, 12, 15, 20, 25], nl: ['On fire', 'Win {n} ranked duels op rij'], en: ['On fire', 'Win {n} ranked duels in a row'] },
  { id: 'solostreak', icon: '🧠', v: p => p.soloBestStreak || 0, lv: [3, 5, 10, 15, 20, 30, 40, 50], nl: ['Woordenboek', 'Raad {n} solo-woorden op rij'], en: ['Walking dictionary', 'Solve {n} solo words in a row'] },
  { id: 'duels', icon: '⚔️', v: p => p.games || 0, lv: [1, 10, 25, 50, 100, 250, 500, 1000], nl: ['Veteraan', 'Speel {n} ranked duels'], en: ['Veteran', 'Play {n} ranked duels'] },
  { id: 'solos', icon: '📚', v: p => p.soloGames || 0, lv: [1, 10, 25, 50, 100, 250, 500, 1000], nl: ['Boekenwurm', 'Speel {n} solo-potjes'], en: ['Bookworm', 'Play {n} solo games'] },
  { id: 'daily', icon: '📅', v: cnt('daily'), lv: [1, 3, 7, 14, 30, 60, 100, 365], nl: ['Dagelijkse kost', 'Speel {n}× het woord van de dag'], en: ['Daily habit', 'Play the word of the day {n}×'] },
  { id: 'rating', icon: '🧙', v: p => Math.max(p.eloPeak || 0, p.soloBest || 0, p.elo || 0, p.solo || 0), lv: [700, 800, 1000, 1200, 1400, 1600, 1800, 2000], nl: ['Klimmer', 'Haal {n} ELO of solo-ELO (level 8 = Aura Word Wizard)'], en: ['Climber', 'Reach {n} ELO or solo ELO (level 8 = Aura Word Wizard)'] },
  // extra (achter "toon meer")
  { id: 'sixth', x: 1, icon: '😅', v: cnt('sixth'), lv: [1, 3, 5, 10, 20, 35, 50, 100], nl: ['Net op tijd', 'Raad {n}× een woord bij je 6e poging'], en: ['Just in time', 'Solve a word on your 6th guess {n}×'] },
  { id: 'greens', x: 1, icon: '🟩', v: cnt('greens'), lv: [10, 50, 100, 250, 500, 1000, 2500, 5000], nl: ['Groene vingers', 'Kleur {n} letters groen'], en: ['Green fingers', 'Turn {n} letters green'] },
  { id: 'blind', x: 1, icon: '🙈', v: cnt('blind'), lv: [1, 3, 5, 10, 20, 35, 50, 100], nl: ['Volle mis', 'Doe {n}× een gok zonder één gele of groene letter'], en: ['Total miss', 'Make a guess with no yellow or green letter {n}×'] },
  { id: 'dailyTop', x: 1, icon: '🌅', v: cnt('dailyTop'), lv: [1, 3, 5, 10, 20, 35, 50, 100], nl: ['Dagtopper', 'Raad {n}× het woord van de dag in 3 pogingen of minder'], en: ['Day star', 'Solve the word of the day in 3 guesses or fewer {n}×'] },
  { id: 'friends', x: 1, icon: '🤝', v: cnt('priv'), lv: T, nl: ['Vriendschappelijk', 'Speel {n} privé duels'], en: ['Friendly fire', 'Play {n} private duels'] },
  { id: 'rematch', x: 1, icon: '🔁', v: cnt('rematch'), lv: [1, 3, 5, 10, 25, 50, 100, 200], nl: ['Revanche!', 'Speel {n} rematches'], en: ['Run it back', 'Play {n} rematches'] },
  { id: 'draw', x: 1, icon: '⚖️', v: cnt('draw'), lv: [1, 2, 3, 5, 8, 12, 20, 30], nl: ['Broederlijk gedeeld', 'Speel {n}× gelijk'], en: ['Fair share', 'Draw {n} duels'] },
  { id: 'owl', x: 1, icon: '🦉', v: cnt('owl'), lv: [1, 3, 5, 10, 25, 50, 100, 200], nl: ['Nachtuil', 'Speel {n} potjes tussen middernacht en 5 uur'], en: ['Night owl', 'Play {n} games between midnight and 5 am'] },
  { id: 'grit', x: 1, icon: '🪨', v: cnt('loss'), lv: T, nl: ['Doorzetter', 'Verlies {n} ranked duels en blijf spelen'], en: ['Never give up', 'Lose {n} ranked duels and keep going'] },
];
export const achLevel = (a, p) => a.lv.filter(x => a.v(p) >= x).length;
/** Levels van een speler: { id: level } (alleen level 1+). */
export const achLevels = p => Object.fromEntries(ACH.map(a => [a.id, achLevel(a, p)]).filter(([, l]) => l > 0));

/** Tellers bijwerken na één potje. e = { k: 'r'|'p'|'s'|'d', solved, n, ms, win, loss, draw, my, opp, rows, rematch, t } */
export function achBump(ac = {}, e) {
  const o = { ...ac }, inc = (k, n = 1) => { if (n) o[k] = (o[k] || 0) + n; };
  const duel = e.k === 'r' || e.k === 'p';
  if (e.solved && e.n === 1) inc('ace');
  if (e.solved && e.n === 2) inc('two');
  if (e.solved && e.n === 6) inc('sixth');
  if (duel && e.solved && e.ms < 15000) inc('fast');
  if (duel && e.solved && e.ms > DUEL_MS - 10000) inc('clutch');
  if (e.k === 'r') { if (e.win) inc('wins'); if (e.loss) inc('loss'); if (e.win && e.opp - e.my >= 200) inc('giant'); }
  if (duel && e.draw) inc('draw');
  if (e.k === 'p') inc('priv');
  if (e.rematch) inc('rematch');
  if (e.k === 'd') { inc('daily'); if (e.solved && e.n <= 3) inc('dailyTop'); }
  const rows = e.rows || [];
  inc('greens', rows.reduce((s, r) => s + [...r].filter(c => c === '2').length, 0));
  inc('blind', rows.filter(r => r === '00000').length);
  if (e.t != null) {
    const h = +new Intl.DateTimeFormat('en-GB', { timeZone: SEASON_TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(e.t));
    if (h < 5) inc('owl');
  }
  return o;
}
/** De 3 uitgelichte achievements: eigen keuze, anders de hoogste levels. */
export function showcase(p) {
  const al = p?.al || {};
  const mine = (p?.show || []).filter(id => al[id]);
  if (mine.length) return mine.slice(0, 3);
  return ACH.filter(a => al[a.id]).sort((a, b) => al[b.id] - al[a.id]).slice(0, 3).map(a => a.id);
}


/* ---------- geschiedenis ---------- */
export const HIST_GAMES = 50;
/** Nieuwste eerst; houdt HIST_GAMES duels én HIST_GAMES solo's, zodat solo's geen duels wegduwen. */
export function trimHistory(games) {
  const n = { s: 0, d: 0 };
  return games.filter(g => ++n[g.k === 's' ? 's' : 'd'] <= HIST_GAMES);
}
