/**
 * Letterbot: een computertegenstander voor het oefenduel.
 * De bot speelt het hele potje vooraf uit (het antwoord ligt vast, dus de
 * feedback ook) en levert een tijdlijn op: wanneer hij welke rij invult.
 * De UI speelt die tijdlijn af alsof het een echte tegenstander is.
 */
import { evalGuess, DUEL_MS } from './logic.js';

export const BOT_LEVELS = {
  easy:   { label: 'Makkelijk', think: [14000, 26000] },
  normal: { label: 'Normaal',   think: [9000, 17000] },
  hard:   { label: 'Moeilijk',  think: [5000, 10000] },
};

const OPENERS = ['crane', 'slate', 'trace', 'crate', 'stare', 'raise', 'arose', 'least', 'irate', 'later', 'saint', 'roast'];
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

/** Past woord w bij alle eerdere feedback? `loose` (makkelijk) negeert de gele letters. */
function fits(w, history, loose) {
  for (const [g, p] of history) {
    if (!loose) { if (evalGuess(g, w) !== p) return false; continue; }
    for (let i = 0; i < 5; i++) {
      if (p[i] === '2' && w[i] !== g[i]) return false;
      // grijze letter die nergens anders in de gok groen/geel is: mag niet in het woord
      if (p[i] === '0' && ![...g].some((c, j) => c === g[i] && p[j] !== '0') && w.includes(g[i])) return false;
    }
  }
  return true;
}

/** Kies het woord dat de kandidaten het best opsplitst (meeste verschillende patronen). */
function bestSplit(cands) {
  if (cands.length <= 2) return cands[0];
  const pool = cands.length > 150 ? Array.from({ length: 150 }, () => pick(cands)) : cands;
  let best = cands[0], bestScore = -1;
  for (const g of pool) {
    const groups = new Set();
    for (const a of cands) groups.add(evalGuess(g, a));
    if (groups.size > bestScore) { bestScore = groups.size; best = g; }
  }
  return best;
}

/**
 * @param {string} answer      het te raden woord
 * @param {string[]} answers   oplossingenpool (de bot gokt alleen hieruit)
 * @param {'easy'|'normal'|'hard'} level
 * @returns {{at:number, pattern:string, guess:string}[]}  tijdlijn in ms na de start
 */
export function planBotGame(answer, answers, level = 'normal') {
  const cfg = BOT_LEVELS[level] || BOT_LEVELS.normal;
  const history = [], moves = [];
  let t = 0;
  for (let n = 0; n < 6; n++) {
    let guess;
    if (n === 0) guess = pick(OPENERS);
    else {
      let cands = answers.filter(w => fits(w, history, level === 'easy') && !history.some(([g]) => g === w));
      if (!cands.length) cands = answers.filter(w => !history.some(([g]) => g === w));
      guess = level === 'hard' ? bestSplit(cands) : pick(cands);
    }
    t += rand(...cfg.think);
    if (t > DUEL_MS) break; // tijd op
    const pattern = evalGuess(guess, answer);
    history.push([guess, pattern]);
    moves.push({ at: Math.round(t), pattern, guess });
    if (pattern === '22222') break;
  }
  return moves;
}

/** Stand van de bot na een aantal zetten, in hetzelfde formaat als een online speler. */
export function botState(moves, shown, timeUp) {
  const done = moves.slice(0, shown);
  const solved = done.length > 0 && done[done.length - 1].pattern === '22222';
  const finished = solved || done.length === 6 || (shown >= moves.length && timeUp);
  return {
    rows: done.map(m => m.pattern),
    n: done.length,
    solved,
    done: finished,
    ms: solved ? done[done.length - 1].at : DUEL_MS,
  };
}
