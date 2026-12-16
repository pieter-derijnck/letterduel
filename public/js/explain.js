/**
 * Uitleg van punten en ELO, met de echte formules uit game/logic.js.
 * De voorbeelden worden met diezelfde functies berekend, dus ze kloppen altijd.
 */
import { DUEL_MS, K_DUEL, K_SOLO, eloDelta, soloDelta, pointParts, points, SOLO_MIN_WIN, SOLO_MAX_LOSS, RANKS, STREAK_MAX_BONUS, streakBonus, START_RATING, SEASON_BOOST, SEASON_MAX_LOSSES, seasonBonus } from './game/logic.js';
import { rankBadge } from './ranks.js';
import { lang } from './i18n.js';

const nl = () => lang === 'nl';
const sign = x => (x >= 0 ? '+' : '−') + Math.abs(x);
const mmss = ms => Math.floor(ms / 60000) + ':' + String(Math.round(ms / 1000) % 60).padStart(2, '0');

/** Puntenopbouw van één speler, voor het uitslagvenster. */
export function pointsLine(p) {
  if (!p) return '';
  if (p.solved) { const q = pointParts(p); return `${q.base} + ${q.guess} + ${q.time} = ${points(p)}`; }
  let best = null, bs = -1;
  for (const row of p.rows || []) {
    const g = [...row].filter(c => c === '2').length, y = [...row].filter(c => c === '1').length, s = g * 60 + y * 25;
    if (s > bs) { bs = s; best = { g, y }; }
  }
  if (!best) return '0';
  return nl() ? `beste rij: ${best.g}×60 + ${best.y}×25 = ${bs}` : `best row: ${best.g}×60 + ${best.y}×25 = ${bs}`;
}

function rankedHtml() {
  const A = { solved: true, n: 3, ms: 120000 }, B = { solved: true, n: 4, ms: 30000 };
  const pa = pointParts(A), pb = pointParts(B);
  const e1 = eloDelta(1000, 1000, 1), e2 = eloDelta(1000, 1200, 1), e3 = eloDelta(1000, 1200, 0), e4 = eloDelta(1200, 1000, 0);
  const secPer200 = Math.round(200 / 1000 * DUEL_MS / 1000);
  return nl() ? `<h2>Hoe werken punten en ELO? (ranked)</h2>
<h3>1. Punten in het duel</h3>
<p class="formula">Geraden: <b>1000</b> + <b>200 × (6 − pogingen)</b> + <b>tijdsbonus</b><br>tijdsbonus = 1000 × (1 − jouw tijd ÷ ${mmss(DUEL_MS)})</p>
<p class="formula">Niet geraden: je beste rij telt, <b>60</b> per groene en <b>25</b> per gele letter.</p>
<p>Wie de meeste punten heeft, wint het duel. Een poging minder is 200 punten waard, en dat is evenveel als <b>${secPer200} seconden</b> sneller zijn. Minder pogingen maar veel trager kan dus verliezen:</p>
<p class="formula">Speler A: 3 pogingen in 2:00 → ${pa.base} + ${pa.guess} + ${pa.time} = <b>${points(A)}</b><br>Speler B: 4 pogingen in 0:30 → ${pb.base} + ${pb.guess} + ${pb.time} = <b>${points(B)}</b> → B wint</p>
<h3>2. ELO na het duel</h3>
<p class="formula">verwacht = 1 ÷ (1 + 10<sup>(ELO tegenstander − jouw ELO) ÷ 400</sup>)<br>ELO-verandering = <b>${K_DUEL} × (uitslag − verwacht)</b><br>uitslag: winst = 1, gelijk = 0,5, verlies = 0</p>
<p>Alleen winst, verlies of gelijk telt voor je ELO, niet hoeveel punten verschil. Win je van een sterkere speler, dan krijg je meer:</p>
<p class="formula">1000 wint van 1000: ${sign(e1)} · 1000 wint van 1200: ${sign(e2)} · 1000 verliest van 1200: ${sign(e3)} · 1200 verliest van 1000: ${sign(e4)}</p>
<p class="lbl">Privé duels en botduels tellen niet mee voor je ELO.</p>`
  : `<h2>How do points and ELO work? (ranked)</h2>
<h3>1. Points in the duel</h3>
<p class="formula">Solved: <b>1000</b> + <b>200 × (6 − guesses)</b> + <b>time bonus</b><br>time bonus = 1000 × (1 − your time ÷ ${mmss(DUEL_MS)})</p>
<p class="formula">Not solved: your best row counts, <b>60</b> per green and <b>25</b> per yellow letter.</p>
<p>Whoever has the most points wins the duel. One guess fewer is worth 200 points, which is the same as being <b>${secPer200} seconds</b> faster. So fewer guesses but much slower can lose:</p>
<p class="formula">Player A: 3 guesses in 2:00 → ${pa.base} + ${pa.guess} + ${pa.time} = <b>${points(A)}</b><br>Player B: 4 guesses in 0:30 → ${pb.base} + ${pb.guess} + ${pb.time} = <b>${points(B)}</b> → B wins</p>
<h3>2. ELO after the duel</h3>
<p class="formula">expected = 1 ÷ (1 + 10<sup>(opponent ELO − your ELO) ÷ 400</sup>)<br>ELO change = <b>${K_DUEL} × (result − expected)</b><br>result: win = 1, draw = 0.5, loss = 0</p>
<p>Only win, loss or draw counts for your ELO, not the size of the point gap. Beating a stronger player gives you more:</p>
<p class="formula">1000 beats 1000: ${sign(e1)} · 1000 beats 1200: ${sign(e2)} · 1000 loses to 1200: ${sign(e3)} · 1200 loses to 1000: ${sign(e4)}</p>
<p class="lbl">Private duels and bot duels do not affect your ELO.</p>`;
}

function soloHtml() {
  const ex = [[3, 24], [4, 90], [5, 300], [6, 1200]].map(([n, s]) => [n, s, soloDelta({ rating: 1200, wordRating: 1200, solved: true, guesses: n, ms: s * 1000 })]);
  const fail = soloDelta({ rating: 1200, wordRating: 1200, solved: false, guesses: 6, ms: 0 });
  const t = s => s < 60 ? s + ' s' : mmss(s * 1000);
  const rows = ex.map(([n, s, d]) => `<tr><td>${n}</td><td>${t(s)}</td><td class="n">${sign(d)}</td></tr>`).join('');
  return nl() ? `<h2>Hoe werkt de solo-ELO?</h2>
<p>Je speelt tegen de rating van het woord. Het spel kiest woorden rond je eigen rating.</p>
<p class="formula">verwacht = 1 ÷ (1 + 10<sup>(woordrating − jouw rating) ÷ 800</sup>)</p>
<h3>Geraden</h3>
<p class="formula">prestatie = <b>0,6 × pogingscore</b> + <b>0,4 × snelheid</b><br>pogingscore: 1 → 1 · 2 → 0,95 · 3 → 0,85 · 4 → 0,7 · 5 → 0,55 · 6 → 0,4<br>snelheid: tot 30 s = 1, daarna 1 − log₂(tijd ÷ 30 s) ÷ log₂(40), na 20 min = 0<br>ELO-verandering = <b>${K_SOLO} × (0,55 + 0,45 × prestatie − verwacht)</b>, minstens <b>+${SOLO_MIN_WIN}</b></p>
<h3>Niet geraden (of opgegeven)</h3>
<p class="formula">ELO-verandering = <b>−${K_SOLO} × verwacht</b>, hooguit <b>−${SOLO_MAX_LOSS}</b></p>
<h3>Voorbeelden (rating 1200, woord 1200)</h3>
<table class="ex"><tr><th>Pogingen</th><th>Tijd</th><th class="n">ELO</th></tr>${rows}<tr><td colspan="2">niet geraden</td><td class="n">${sign(fail)}</td></tr></table>`
  : `<h2>How does solo ELO work?</h2>
<p>You play against the word's rating. The game picks words around your own rating.</p>
<p class="formula">expected = 1 ÷ (1 + 10<sup>(word rating − your rating) ÷ 800</sup>)</p>
<h3>Solved</h3>
<p class="formula">performance = <b>0.6 × guess score</b> + <b>0.4 × speed</b><br>guess score: 1 → 1 · 2 → 0.95 · 3 → 0.85 · 4 → 0.7 · 5 → 0.55 · 6 → 0.4<br>speed: up to 30 s = 1, then 1 − log₂(time ÷ 30 s) ÷ log₂(40), after 20 min = 0<br>ELO change = <b>${K_SOLO} × (0.55 + 0.45 × performance − expected)</b>, at least <b>+${SOLO_MIN_WIN}</b></p>
<h3>Not solved (or given up)</h3>
<p class="formula">ELO change = <b>−${K_SOLO} × expected</b>, at most <b>−${SOLO_MAX_LOSS}</b></p>
<h3>Examples (rating 1200, word 1200)</h3>
<table class="ex"><tr><th>Guesses</th><th>Time</th><th class="n">ELO</th></tr>${rows}<tr><td colspan="2">not solved</td><td class="n">${sign(fail)}</td></tr></table>`;
}

/** Winstreeks-bonus en rangen: zelfde regels voor ranked en solo. */
function streakRanksHtml(solo) {
  const ex = [1, 2, 3, 4, 5, 6, 7].map(n => `${n} → +${streakBonus(n)}`).join(' · ');
  const tiers = RANKS.map((r, i) => `<tr><td>${rankBadge(Math.max(0, r.min))}</td><td class="n">${i ? r.min : 0}${RANKS[i + 1] ? '–' + (RANKS[i + 1].min - 1) : '+'}</td></tr>`).join('');
  return nl() ? `<h3>Winstreeks-bonus</h3>
<p>${solo ? 'Woorden op rij geraden' : 'Ranked duels op rij gewonnen'} geven extra ELO bovenop de formule hierboven:</p>
<p class="formula">bonus = min(<b>${STREAK_MAX_BONUS}</b>, reeks − 1)<br>${ex}</p>
<p class="lbl">${solo ? 'Niet raden of opgeven zet je reeks terug op 0.' : 'Verlies zet je reeks terug op 0, gelijkspel laat hem staan.'}</p>
<h3>Rangen</h3>
<p>Je rang hangt alleen af van je ELO${solo ? ' (hier je solo-ELO)' : ''}:</p>
<table class="ex ranks">${tiers}</table>`
  : `<h3>Win streak bonus</h3>
<p>${solo ? 'Words solved in a row' : 'Ranked duels won in a row'} give extra ELO on top of the formula above:</p>
<p class="formula">bonus = min(<b>${STREAK_MAX_BONUS}</b>, streak − 1)<br>${ex}</p>
<p class="lbl">${solo ? 'Failing or giving up resets your streak to 0.' : 'A loss resets your streak to 0, a draw keeps it.'}</p>
<h3>Ranks</h3>
<p>Your rank depends only on your ELO${solo ? ' (here your solo ELO)' : ''}:</p>
<table class="ex ranks">${tiers}</table>`;
}

/** Seizoenen: maandelijkse reset en inhaalbonus. */
function seasonHtml() {
  const S = START_RATING, P = 1400, mid = (S + P) / 2;
  const ex = `${S} → +16 + ${seasonBonus(16, P, S)} = +${16 + seasonBonus(16, P, S)} · ${mid} → +16 + ${seasonBonus(16, P, mid)} = +${16 + seasonBonus(16, P, mid)} · ${P} → +16`;
  return nl() ? `<h3>Seizoenen</h3>
<p>Elk seizoen duurt een maand. Op de 1e van de maand (Belgische tijd) gaat iedereen terug naar <b>${S}</b>. De top 3 van de ranglijst houdt een seizoensbadge 🥇🥈🥉.</p>
<p class="formula">afstand = (ELO vorig seizoen − ELO nu) ÷ (ELO vorig seizoen − ${S}), tussen 0 en 1<br>inhaalbonus = ELO-winst × <b>${SEASON_BOOST} × afstand</b></p>
<p class="formula">Voorbeeld, vorig seizoen ${P}, een zege die normaal +16 geeft:<br>${ex}</p>
<p class="lbl">Alleen op winst, verlies telt altijd normaal. Na ${SEASON_MAX_LOSSES} verliezen in het seizoen vervalt de bonus. Niet gespeeld vorig seizoen? Dan geen bonus.</p>`
  : `<h3>Seasons</h3>
<p>Each season lasts one month. On the 1st of the month (Belgian time) everyone goes back to <b>${S}</b>. The top 3 of the leaderboard keep a season badge 🥇🥈🥉.</p>
<p class="formula">gap = (last season's ELO − current ELO) ÷ (last season's ELO − ${S}), between 0 and 1<br>catch-up bonus = ELO gain × <b>${SEASON_BOOST} × gap</b></p>
<p class="formula">Example, last season ${P}, a win that normally gives +16:<br>${ex}</p>
<p class="lbl">Only on wins, losses always count normally. After ${SEASON_MAX_LOSSES} losses in the season the bonus stops. Didn't play last season? Then no bonus.</p>`;
}

export const explainHtml = kind => `<div class="explain">${kind === 'solo' ? soloHtml() : rankedHtml()}${streakRanksHtml(kind === 'solo')}${seasonHtml()}</div>`;
