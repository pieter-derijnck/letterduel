/**
 * Spelmotor: de "scheidsrechter" van Letterduel.
 *
 * Alles wat vals spelen mogelijk zou maken gebeurt hier en niet in de browser
 * van de speler: het woord kiezen en geheim houden, gokken controleren, de tijd
 * meten, punten en ELO berekenen, matchmaking. Op de server draait deze code
 * in Node (server/server.js); in de lokale testmodus draait dezelfde code in de
 * browser (js/api/local.js), zodat beide precies hetzelfde werken.
 *
 * De motor praat met een simpele opslag:
 *   store.get(path) -> data|null      store.put(path, data|null)
 *   store.entries() -> [[path, data], ...]
 *
 * Paden die alleen de motor schrijft (spelers kunnen ze niet wijzigen):
 *   players/{uid}                 rating en statistieken
 *   lobby/ranked                  wie wacht op een ranked tegenstander
 *   matches/{id}                  duel (het woord staat er pas in als het duel klaar is)
 *   matches/{id}/p/{uid}          voortgang: kleurpatronen, aantal, klaar, tijd
 *   matches/{id}/live/{uid}       gokwoorden + wat je typt (voor meekijken)
 *   solos/{id}                    solo-potje
 *   secrets/{id}                  het geheime woord (nooit leesbaar voor spelers)
 */
import { DUEL_MS, START_RATING, evalGuess, points, eloDelta, soloDelta, streakBonus, seasonBonus, seasonId, dayId, achBump, achLevels, trimHistory } from './logic.js';
import { newId, parentOf } from '../api/query.js';
import { createAnalyzer, population, playerReport, SUS_CONF } from './anticheat.js';

export const QUEUE_MS = 60000;        // hoe lang een plek in de wachtrij geldig is zonder vernieuwen
export const START_GRACE_MS = 45000;  // binnen deze tijd moet je aan een duel beginnen
export const LATE_MS = 3000;          // speling op de duur (netwerkvertraging)
export const SOLO_MAX_MS = 30 * 60000;
export const HIST_POINTS = 500; // bewaarde punten voor de ELO-grafiek // een verlaten solo-potje telt na 30 min als niet geraden
const BAN_BLOCKS = new Set(['queue', 'challenge', 'respond', 'soloStart', 'dailyStart']);
export const INVITE_MS = 600000;      // uitdagingen vervallen na 10 min

export class GameError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}
const fail = (code, msg) => { throw new GameError(code, msg); };

export function newPlayer(name, now) {
  return { name, nameL: name.toLowerCase(), elo: START_RATING, games: 0, w: 0, l: 0, d: 0, solo: START_RATING, soloGames: 0, soloWins: 0, soloBest: START_RATING, seasonGames: 0, seasonSoloGames: 0, seen: now, created: now };
}

/**
 * @param {{store, words:{VALID:Set<string>, ANS:string[], wordRating:(i:number)=>number}, now?:()=>number}} o
 */
export function createEngine({ store, words, now = Date.now }) {
  const { VALID, ANS, wordRating } = words;
  const get = p => store.get(p);
  const put = (p, d) => store.put(p, d);
  const duelWord = () => ANS[Math.floor(Math.random() * Math.floor(ANS.length * 0.6))];

  function player(uid) { return get('players/' + uid) || fail('no_player', 'speler bestaat niet'); }
  function liveMatch(uid, mid) {
    if (typeof mid !== 'string' || !/^[A-Za-z0-9_-]+$/.test(mid)) fail('bad_args');
    const m = get('matches/' + mid);
    if (!m || !m.players.includes(uid)) fail('not_found', 'duel niet gevonden');
    if (m.status !== 'live') fail('not_live', 'dit duel loopt niet');
    return m;
  }
  function newMatch(fields) {
    const id = newId(), t = now();
    put('secrets/' + id, { word: duelWord() });
    put('matches/' + id, { createdAt: t, ...fields });
    return id;
  }
  const pPath = (mid, uid) => `matches/${mid}/p/${uid}`;
  const livePath = (mid, uid) => `matches/${mid}/live/${uid}`;

  /* ---------- geschiedenis: laatste potjes + ELO-verloop per speler ---------- */
  // history/{uid} = { games: [nieuwste eerst, max HIST_GAMES duels + HIST_GAMES solo's], elo: [[t, rating]], solo: [[t, rating]] }
  function addHistory(uid, entry, graph, before, after) {
    const h = get('history/' + uid) || { games: [], elo: [], solo: [] };
    const out = { ...h, games: trimHistory([entry, ...(h.games || [])]) };
    if (graph) {
      let pts = h[graph] || [];
      if (!pts.length) pts = [[entry.t - 1, before]]; // startpunt van de grafiek
      out[graph] = [...pts, [entry.t, after]].slice(-HIST_POINTS);
    }
    put('history/' + uid, out);
  }
  const board = (p, lv) => ({ g: lv?.guesses || [], p: p?.rows || [], ts: p?.ts || [], s: !!p?.solved, ms: p?.ms ?? null, ...(p?.left ? { l: 1 } : {}), ...(lv?.aw ? { aw: lv.aw } : {}), ...(lv?.fast ? { f: lv.fast } : {}) });
  const FAST_MS = 80; // 5 letters in 80 ms of minder: geen mens typt zo snel
  const awMs = x => Math.max(0, Math.min(600000, Math.round(+x) || 0));

  /* ---------- duel afrekenen ---------- */
  function settle(mid) {
    const m = get('matches/' + mid);
    if (!m || m.status !== 'live') return;
    const ps = m.players.map(u => get(pPath(mid, u)));
    if (!ps.every(p => p?.done)) return;
    const res = {}, delta = {}, bonus = {}, sbonus = {};
    m.players.forEach((u, i) => { res[u] = points(ps[i]); });
    if (m.mode === 'ranked') {
      const [a, b] = m.players;
      const sa = res[a] > res[b] ? 1 : res[a] < res[b] ? 0 : 0.5;
      for (const [u, o, s] of [[a, b, sa], [b, a, 1 - sa]]) {
        const pl = get('players/' + u);
        if (!pl) continue;
        // winstreeks: winst +1, verlies terug naar 0, gelijk laat de reeks staan
        const streak = s === 1 ? (pl.streak || 0) + 1 : s === 0 ? 0 : (pl.streak || 0);
        bonus[u] = s === 1 ? streakBonus(streak) : 0;
        const base = eloDelta(m.elo?.[u] ?? pl.elo, m.elo?.[o] ?? START_RATING, s);
        // inhaalbonus na de seizoensreset: alleen op winst, weg na 5 verliezen
        sbonus[u] = seasonBonus(base, pl.prevElo, pl.elo, pl.seasonLosses || 0);
        delta[u] = base + sbonus[u] + bonus[u];
        const pu = ps[m.players.indexOf(u)];
        put('players/' + u, {
          ...pl, elo: pl.elo + delta[u], games: pl.games + 1, seasonGames: (pl.seasonGames || 0) + 1, seasonLosses: (pl.seasonLosses || 0) + (s === 0), streak, bestStreak: Math.max(pl.bestStreak || 0, streak),
          // piek en snelste tijd als vaste tellers: blijven ook als oude potjes uit de geschiedenis vallen
          eloPeak: Math.max(pl.eloPeak ?? START_RATING, pl.elo, pl.elo + delta[u]), ...(pu.solved ? { bestMs: Math.min(pl.bestMs ?? Infinity, pu.ms) } : {}), w: pl.w + (s === 1), l: pl.l + (s === 0), d: pl.d + (s === 0.5),
          // voor gemiddelden: totaal punten, en pogingen van geraden duels
          ptsSum: (pl.ptsSum || 0) + res[u], solvedN: (pl.solvedN || 0) + (pu.solved ? 1 : 0), guessSum: (pl.guessSum || 0) + (pu.solved ? pu.n : 0),
        });
      }
    }
    const word = get('secrets/' + mid)?.word, t = now();
    m.players.forEach((u, i) => {
      const o = m.players[1 - i], pl = get('players/' + u);
      if (!pl) return;
      const entry = { t, k: m.mode === 'ranked' ? 'r' : 'p', id: mid, w: word, o, on: get('players/' + o)?.name || '?', r: [res[u], res[o]],
        me: board(ps[i], get(livePath(mid, u))), op: board(ps[1 - i], get(livePath(mid, o))) };
      if (m.mode === 'ranked') { entry.d = delta[u]; entry.e = pl.elo; if (bonus[u]) entry.b = bonus[u]; if (sbonus[u]) entry.sb = sbonus[u]; }
      addHistory(u, entry, m.mode === 'ranked' ? 'elo' : null, pl.elo - (delta[u] || 0), pl.elo);
    });
    m.players.forEach((u, i) => { const o = m.players[1 - i], my = m.elo?.[u], op = m.elo?.[o];
      award(u, { k: m.mode === 'ranked' ? 'r' : 'p', solved: !!ps[i].solved, n: ps[i].n, ms: ps[i].ms, win: res[u] > res[o], loss: res[u] < res[o], draw: res[u] === res[o], my, opp: op, rows: ps[i].rows, rematch: !!m.rematchOf }); });
    put('matches/' + mid, { ...m, status: 'done', res, ...(m.mode === 'ranked' ? { delta, bonus, sbonus } : {}), word, doneAt: t });
    put('secrets/' + mid, null);
  }

  function markDone(mid, uid, extra) {
    const p = get(pPath(mid, uid)) || { rows: [], n: 0 };
    if (p.done) return;
    put(pPath(mid, uid), { ...p, done: true, solved: false, ms: DUEL_MS, ...extra });
    const lv = get(livePath(mid, uid));
    if (lv?.cur) put(livePath(mid, uid), { ...lv, cur: '' });
    settle(mid);
  }

  /* ---------- solo afrekenen ---------- */
  function finishSolo(id, s, solved) {
    const t = now(), ms = Math.max(0, Math.min(t - s.start, SOLO_MAX_MS));
    const pl = get('players/' + s.uid);
    const R = pl?.solo ?? START_RATING;
    // solo-reeks: geraden op rij geeft dezelfde bonus; niet geraden of opgeven zet hem op 0
    const streak = solved ? (pl?.soloStreak || 0) + 1 : 0, bonus = solved ? streakBonus(streak) : 0;
    const base = soloDelta({ rating: R, wordRating: s.rating, solved, guesses: s.n, ms });
    const sbonus = pl ? seasonBonus(base, pl.prevSolo, R, pl.seasonSoloLosses || 0) : 0;
    let delta = base + sbonus + bonus;
    const word = get('secrets/' + id)?.word;
    if (pl) {
      const ns = Math.max(100, R + delta);
      delta = ns - R;
      put('players/' + s.uid, { ...pl, solo: ns, seasonSoloGames: (pl.seasonSoloGames || 0) + 1, seasonSoloLosses: (pl.seasonSoloLosses || 0) + (solved ? 0 : 1), soloStreak: streak, soloBestStreak: Math.max(pl.soloBestStreak || 0, streak), soloGames: pl.soloGames + 1, soloWins: pl.soloWins + (solved ? 1 : 0), soloBest: Math.max(pl.soloBest || START_RATING, ns), ...(solved ? { soloBestMs: Math.min(pl.soloBestMs ?? Infinity, ms) } : {}) });
      addHistory(s.uid, { t, k: 's', id, w: word, wr: s.rating, d: ns - R, e: ns, ...(bonus ? { b: bonus } : {}), ...(sbonus ? { sb: sbonus } : {}), me: { g: s.guesses || [], p: s.rows, ts: s.ts || [], aw: s.aw || [], s: solved, ms } }, 'solo', R, ns);
    }
    if (pl) award(s.uid, { k: 's', solved, n: s.n, ms, rows: s.rows });
    const done = { ...s, status: 'done', done: true, solved, ms, delta, bonus, sbonus, streak, before: R, word };
    put('solos/' + id, done);
    put('secrets/' + id, null);
    return done;
  }

  /* ---------- acties die een speler kan doen ---------- */
  const actions = {
    /** Na inloggen: profiel aanmaken als het nog niet bestaat. */
    hello({ uid, name }) {
      const t = now(), pl = get('players/' + uid);
      if (!pl) put('players/' + uid, newPlayer(name, t));
      else put('players/' + uid, { ...pl, seen: t });
      const ban = activeBan(uid);
      return { ok: true, ...(ban ? { ban: { until: ban.until, reason: ban.reason || '' } } : {}), ...(isAdmin(uid) ? { admin: { flags: flagged().length } } : {}) };
    },

    /** Ranked: in de wachtrij of meteen gekoppeld. */
    queue({ uid }) {
      const me = player(uid), t = now();
      const w = get('lobby/ranked')?.waiting;
      if (w && w.uid !== uid && t - w.at < QUEUE_MS && get('players/' + w.uid)) {
        const mid = newMatch({ players: [w.uid, uid], mode: 'ranked', status: 'live', by: uid, liveAt: t, elo: { [w.uid]: get('players/' + w.uid).elo, [uid]: me.elo } });
        put('lobby/ranked', { waiting: null });
        return { mid };
      }
      put('lobby/ranked', { waiting: { uid, elo: me.elo, at: t } });
      return { waiting: true };
    },
    heartbeat({ uid }) {
      const w = get('lobby/ranked')?.waiting;
      if (w?.uid !== uid) return { waiting: false };
      put('lobby/ranked', { waiting: { ...w, at: now() } });
      return { waiting: true };
    },
    unqueue({ uid }) {
      if (get('lobby/ranked')?.waiting?.uid === uid) put('lobby/ranked', { waiting: null });
      return { ok: true };
    },

    /** Privé duel: uitdagen, aannemen, weigeren, annuleren. */
    challenge({ uid, to, rematch }) {
      if (typeof to !== 'string' || to === uid) fail('bad_args');
      const me = player(uid), them = player(to);
      let mode = 'private';
      if (rematch != null) {
        // rematch: zelfde soort duel als het vorige, tussen dezelfde twee spelers
        const old = typeof rematch === 'string' ? get('matches/' + rematch) : null;
        if (!old || old.status !== 'done' || !old.players.includes(uid) || !old.players.includes(to)) fail('bad_args');
        if (old.mode === 'ranked') mode = 'ranked';
        const t = now();
        for (const [p, m] of store.entries()) {
          if (!p.startsWith('matches/') || m.rematchOf !== rematch || m.status !== 'invite' || t - m.createdAt > INVITE_MS) continue;
          const mid = p.split('/')[1];
          if (m.by === uid) return { mid, waiting: true };
          // de ander vroeg al een rematch: meteen starten
          put(p, { ...m, status: 'live', liveAt: t, elo: { [uid]: me.elo, [to]: them.elo } });
          return { mid, live: true };
        }
      }
      return { mid: newMatch({ players: [uid, to], mode, status: 'invite', by: uid, elo: { [uid]: me.elo, [to]: them.elo }, ...(rematch != null ? { rematchOf: rematch } : {}) }) };
    },
    respond({ uid, mid, answer }) {
      const m = get('matches/' + mid);
      if (!m || !m.players.includes(uid)) fail('not_found');
      if (m.status !== 'invite') fail('not_invite', 'deze uitdaging is niet meer open');
      // ELO op het moment van aannemen (telt bij een ranked rematch)
      if (answer === 'accept' && m.by !== uid) put('matches/' + mid, { ...m, status: 'live', liveAt: now(), elo: Object.fromEntries(m.players.map(u => [u, get('players/' + u)?.elo ?? m.elo?.[u]])) });
      else if (answer === 'decline' && m.by !== uid) put('matches/' + mid, { ...m, status: 'declined' });
      else if (answer === 'cancel' && m.by === uid) put('matches/' + mid, { ...m, status: 'cancelled' });
      else fail('bad_args');
      return { ok: true };
    },

    /** Na het aftellen: jouw klok begint te lopen. */
    start({ uid, mid }) {
      const m = liveMatch(uid, mid), t = now();
      const p = get(pPath(mid, uid));
      if (p) return { started: !p.done };
      if (t - m.liveAt > START_GRACE_MS) { markDone(mid, uid, { left: true }); return { started: false }; }
      put(pPath(mid, uid), { rows: [], n: 0, done: false, solved: false, start: t });
      put(livePath(mid, uid), { guesses: [], cur: '' });
      return { started: true };
    },

    /** Na herladen: terug in je lopende duel, met je gokken en de klok van de server. */
    resume({ uid, mid }) {
      liveMatch(uid, mid);
      const p = get(pPath(mid, uid));
      if (!p) return { started: false };
      const base = { rows: p.rows, guesses: get(livePath(mid, uid))?.guesses || [], elapsed: now() - p.start };
      // al klaar (geraden/opgegeven), maar de tegenstander speelt nog: terug naar het wachtscherm
      if (p.done) return { ...base, done: true, solved: p.solved, ms: p.ms, ...(p.left ? { left: true } : {}) };
      return base;
    },
    /** Een gok in een duel. Het antwoord geeft alleen het kleurpatroon terug. */
    guess({ uid, mid, word, aw, tt }) {
      liveMatch(uid, mid);
      const p = get(pPath(mid, uid));
      if (!p) fail('not_started', 'eerst starten');
      if (p.done) fail('done', 'je bent al klaar');
      if (typeof word !== 'string' || !/^[a-z]{5}$/.test(word) || !VALID.has(word)) fail('invalid_word', 'geen geldig woord');
      const t = now(), el = t - p.start;
      if (el > DUEL_MS + LATE_MS) { markDone(mid, uid); return { done: true, timeUp: true }; }
      const pattern = evalGuess(word, get('secrets/' + mid).word);
      const solved = pattern === '22222', n = p.n + 1, done = solved || n === 6;
      // p (kleuren) is voor iedereen zichtbaar; de woorden zelf staan in live (afgeschermd)
      put(pPath(mid, uid), { ...p, rows: [...p.rows, pattern], ts: [...(p.ts || []), Math.min(DUEL_MS, el)], n, done, solved, ms: Math.min(DUEL_MS, el) });
      const lv = get(livePath(mid, uid)) || {};
      // tt = tijd van de eerste tot de vijfde letter; zo kort kan je niet typen, een script of plakken wel
      const fast = Number.isFinite(tt) && tt >= 0 && tt <= FAST_MS;
      put(livePath(mid, uid), { ...lv, guesses: [...(lv.guesses || []), word], aw: [...(lv.aw || []), awMs(aw)], cur: '', ...(fast ? { fast: (lv.fast || 0) + 1 } : {}) });
      if (done) settle(mid);
      return { pattern, n, done, solved };
    },
    /** Wat je nu typt (alleen zichtbaar voor een tegenstander die al klaar is). */
    typing({ uid, mid, cur, n }) {
      liveMatch(uid, mid);
      if (typeof cur !== 'string' || !/^[a-z]{0,5}$/.test(cur)) fail('bad_args');
      const p = get(pPath(mid, uid));
      if (!p || p.done) return { ok: false };
      const lv = get(livePath(mid, uid)) || { guesses: [] };
      // update van een rij die intussen al ingediend is (kwam na de gok aan): negeren
      if (n != null && n !== (lv.guesses || []).length) return { ok: false };
      if (lv.cur !== cur) put(livePath(mid, uid), { ...lv, cur });
      return { ok: true };
    },
    quit({ uid, mid }) {
      const m = get('matches/' + mid);
      if (!m || !m.players.includes(uid)) fail('not_found');
      if (m.status === 'live') markDone(mid, uid, { left: true });
      return { ok: true };
    },

    /** Woord van de dag: iedereen hetzelfde woord, één poging per dag, telt niet voor ELO. */
    dailyState({ uid }) {
      const date = dayId(now()), res = get('daily/' + date)?.results?.[uid] || null, p = get(dPlay(uid));
      return { date, result: res, live: p && p.date === date && !res ? { guesses: p.guesses, rows: p.rows, elapsed: now() - p.start } : null };
    },
    dailyStart({ uid }) {
      const pl = player(uid), t = now(), date = dayId(t);
      if (get('daily/' + date)?.results?.[uid]) fail('done', 'je speelde het woord van vandaag al');
      const p = get(dPlay(uid));
      if (p && p.date === date) return { date, guesses: p.guesses, rows: p.rows, elapsed: t - p.start };
      if (p) finishDaily(uid, p, false); // nog een potje van gisteren open
      if (!get('secrets/daily_' + date)) put('secrets/daily_' + date, { word: duelWord() });
      if (!get('daily/' + date)) put('daily/' + date, { date, results: {} });
      put(dPlay(uid), { date, name: pl.name, start: t, rows: [], guesses: [], ts: [] });
      return { date, guesses: [], rows: [], elapsed: 0 };
    },
    dailyGuess({ uid, word, aw }) {
      const p = get(dPlay(uid));
      if (!p) fail('not_found', 'geen woord van de dag bezig');
      if (typeof word !== 'string' || !/^[a-z]{5}$/.test(word) || !VALID.has(word)) fail('invalid_word', 'geen geldig woord');
      const pattern = evalGuess(word, get('secrets/daily_' + p.date).word);
      const next = { ...p, rows: [...p.rows, pattern], guesses: [...p.guesses, word], ts: [...p.ts, now() - p.start], aw: [...(p.aw || []), awMs(aw)] };
      if (pattern === '22222' || next.rows.length === 6) return { pattern, ...finishDaily(uid, next, pattern === '22222') };
      put(dPlay(uid), next);
      return { pattern, done: false };
    },
    dailyQuit({ uid }) {
      const p = get(dPlay(uid));
      if (!p) fail('not_found');
      return finishDaily(uid, p, false);
    },

    /** Seizoensoverzicht gezien: niet meer tonen. */
    seenRecap({ uid }) {
      const pl = get('players/' + uid);
      if (pl?.recap) { const { recap, ...rest } = pl; put('players/' + uid, rest); }
      return { ok: true };
    },
    /** Twee spelers vergelijken: stats naast elkaar en hun onderlinge duels (alle bewaarde potjes). */
    compare({ a, b }) {
      if (typeof a !== 'string' || typeof b !== 'string' || a === b) fail('bad_args');
      const stats = uid => {
        const p = get('players/' + uid);
        if (!p) fail('no_player', 'speler bestaat niet');
        const ana = get('secrets/ana_' + uid), anaG = ana?.v === ANA_V ? Object.values(ana.g || {}) : [];
        const effOf = f => anaG.filter(f).flatMap(g => (g.a || []).filter(x => x.N >= 3).map(x => x.eff));
        const effs = effOf(() => true), effD = effOf(g => g.k !== 's'), effS = effOf(g => g.k === 's');
        const per = (x, n) => n ? Math.round(1000 * x / n) / 10 : null;
        const accOf = l => l.length >= 10 ? per(l.reduce((s, x) => s + Math.max(0, Math.min(1, x)), 0), l.length) : null;
        const avg = (l, d = 0) => l.length ? Math.round(10 ** d * l.reduce((s, x) => s + x, 0) / l.length) / 10 ** d : null;
        // solo's en woord van de dag uit alle bewaarde documenten
        const solos = store.entries().filter(([q, d]) => q.startsWith('solos/') && q.split('/').length === 2 && d?.uid === uid && d.status === 'done').map(([, d]) => d);
        const sOk = solos.filter(d => d.solved);
        const days = store.entries().filter(([q, d]) => q.startsWith('daily/') && d?.results?.[uid]).map(([, d]) => d.results[uid]);
        const dOk = days.filter(r => r.solved);
        return { uid, name: p.name, banned: !!p.banned, elo: p.elo, eloPeak: p.eloPeak ?? p.elo, solo: p.solo, soloBest: p.soloBest ?? p.solo,
          games: p.games || 0, w: p.w || 0, l: p.l || 0, d: p.d || 0, winPct: per(p.w || 0, p.games),
          avgPts: p.games ? Math.round((p.ptsSum || 0) / p.games) : null, solvePct: per(p.solvedN || 0, p.games), avgGuesses: p.solvedN ? Math.round(100 * (p.guessSum || 0) / p.solvedN) / 100 : null,
          bestMs: p.bestMs ?? null, bestStreak: p.bestStreak || 0, soloGames: p.soloGames || 0, soloPct: per(p.soloWins || 0, p.soloGames), soloBestMs: p.soloBestMs ?? null, soloBestStreak: p.soloBestStreak || 0,
          ach: Object.values(p.al || {}).reduce((s, x) => s + (x || 0), 0), acc: accOf(effs), accN: effs.length, accD: accOf(effD), accS: accOf(effS),
          soloWins: p.soloWins || 0, soloStreak: p.soloStreak || 0, soloAvgGuesses: avg(sOk.map(d => (d.rows || []).length), 2), soloAvgMs: avg(sOk.map(d => d.ms || 0)),
          soloAvgWord: avg(solos.map(d => d.rating).filter(x => x != null)), soloHardest: sOk.length ? Math.max(...sOk.map(d => d.rating || 0)) : null,
          dailyN: days.length, dailyPct: per(dOk.length, days.length), dailyAvgGuesses: avg(dOk.map(r => r.n), 2), dailyTop: p.ac?.dailyTop || 0 };
      };
      const A = stats(a), B = stats(b);
      const list = [];
      for (const [path, m] of store.entries()) {
        const s = path.split('/');
        if (s.length !== 2 || s[0] !== 'matches' || m?.status !== 'done' || !m.res || !m.players?.includes(a) || !m.players.includes(b)) continue;
        if (m.mode !== 'ranked' && m.mode !== 'private') continue;
        const pa = get(pPath(s[1], a)) || {}, pb = get(pPath(s[1], b)) || {};
        list.push({ id: s[1], t: m.doneAt ?? m.createdAt ?? 0, k: m.mode === 'ranked' ? 'r' : 'p', w: m.word, r: [m.res[a] ?? 0, m.res[b] ?? 0],
          n: [pa.solved ? pa.n : null, pb.solved ? pb.n : null], ms: [pa.solved ? pa.ms : null, pb.solved ? pb.ms : null], d: m.mode === 'ranked' && m.delta ? m.delta[a] ?? null : null });
      }
      list.sort((x, y) => y.t - x.t);
      const h2h = { n: list.length, a: list.filter(g => g.r[0] > g.r[1]).length, b: list.filter(g => g.r[0] < g.r[1]).length, d: list.filter(g => g.r[0] === g.r[1]).length,
        elo: list.reduce((s, g) => s + (g.d || 0), 0), solvedA: list.filter(g => g.n[0]).length, solvedB: list.filter(g => g.n[1]).length, games: list.slice(0, 20) };
      return { a: A, b: B, h2h };
    },

    /** Admin: verdachte spelers met redenen en zekerheid (alleen admins). */
    adminReport({ uid }) {
      needAdmin(uid);
      const { pop, list } = reports(), seen = get('secrets/acseen') || {};
      const bans = Object.fromEntries(store.entries().filter(([p]) => p.startsWith('secrets/ban_')).map(([p, b]) => [p.slice(12), b]).filter(([u]) => activeBan(u)));
      const pending = store.entries().filter(([p]) => p.startsWith('history/')).reduce((s, [p, h]) => { const d = get('secrets/ana_' + p.slice(8)), a = d?.v === ANA_V ? d.g : {}; return s + (h.games || []).filter(x => x.me?.g?.length && !a[x.k + ':' + x.id]).length; }, 0);
      return { pop: { mu: Math.round(pop.mu * 100), sd: Math.round(pop.sd * 100), n: pop.n }, pending, threshold: SUS_CONF,
        list: list.map(r => ({ ...r, name: get('players/' + r.uid)?.name || '?', seen: seen[r.uid] || null, ban: bans[r.uid] || null, admin: isAdmin(r.uid) })).sort((a, b) => b.conf - a.conf),
        bans: Object.entries(bans).map(([u, b]) => ({ uid: u, name: get('players/' + u)?.name || '?', ...b })) };
    },
    /** Admin: proefrun van het seizoenseinde. Zelfde code als de echte wissel, maar alles wordt
     *  enkel verzameld en teruggegeven: er wordt niets opgeslagen. */
    adminSeasonPreview({ uid }) {
      needAdmin(uid);
      const t = now(), cur = get('seasons/current') || { id: seasonId(t), start: t };
      const out = new Map();
      seasonRollover(cur, t, (path, doc) => out.set(path, doc));
      const season = out.get('seasons/' + cur.id);
      const players = [...out].filter(([p]) => /^players\/[^/]+$/.test(p)).map(([p, after]) => {
        const id = p.split('/')[1], before = get(p);
        return { uid: id, name: after.name, banned: !!after.banned, elo: before.elo, solo: before.solo, games: before.seasonGames || 0, soloGames: before.seasonSoloGames || 0,
          prevElo: after.prevElo, prevSolo: after.prevSolo, newBadges: (after.badges || []).length - (before.badges || []).length, recap: after.recap || null };
      }).filter(x => x.recap || x.banned && (x.games || x.soloGames)).sort((a, b) => (b.elo ?? 0) - (a.elo ?? 0));
      const mine = out.get('players/' + uid);
      return { season: cur.id, at: t, writes: out.size, top: season.top, top5: season.top5, players,
        me: mine?.recap ? { recap: mine.recap, prevElo: mine.prevElo, prevSolo: mine.prevSolo } : null };
    },
    /** Admin: time-out, ban, opheffen of als bekeken markeren. */
    adminAction({ uid, target, kind, hours, reason }) {
      needAdmin(uid);
      const pl = get('players/' + target);
      if (!pl || typeof target !== 'string') fail('no_player', 'speler bestaat niet');
      if (kind !== 'dismiss' && kind !== 'unban' && isAdmin(target)) fail('forbidden', 'een admin kan je niet bannen');
      const t = now(), why = typeof reason === 'string' ? reason.slice(0, 200) : '';
      if (kind === 'timeout') {
        const h = Math.max(1, Math.min(24 * 90, +hours || 24));
        put('secrets/ban_' + target, { until: t + h * 3600000, reason: why, by: uid, at: t });
      } else if (kind === 'ban') {
        put('secrets/ban_' + target, { until: null, reason: why, by: uid, at: t });
        put('players/' + target, { ...pl, banned: true });
      } else if (kind === 'unban') {
        put('secrets/ban_' + target, null);
        if (pl.banned) { const { banned, ...rest } = pl; put('players/' + target, rest); }
      } else if (kind === 'dismiss') {
        const r = reports().list.find(x => x.uid === target);
        put('secrets/acseen', { ...(get('secrets/acseen') || {}), [target]: { conf: r?.conf ?? 0, at: t } });
      } else fail('bad_args');
      if (kind === 'timeout' || kind === 'ban') {
        if (get('lobby/ranked')?.waiting?.uid === target) put('lobby/ranked', { waiting: null });
      }
      return { ok: true };
    },

    /** Tot 3 achievements uitlichten (je tegenstander ziet ze in een duel). */
    setShowcase({ uid, ids }) {
      const pl = player(uid);
      if (!Array.isArray(ids) || ids.length > 3) fail('bad_args');
      const show = [...new Set(ids)].filter(id => typeof id === 'string' && pl.al?.[id]);
      put('players/' + uid, { ...pl, show });
      return { show };
    },

    /** Solo: de motor kiest een woord dat past bij je solo-rating. */
    soloStart({ uid }) {
      const pl = player(uid), R = pl.solo ?? START_RATING, t = now();
      for (const [path, s] of store.entries()) {
        if (parentOf(path) === 'solos' && s.uid === uid && s.status === 'live') finishSolo(path.split('/')[1], s, false);
      }
      const seenDoc = get('secrets/seen_' + uid) || { words: [] };
      let lo = R - 60, hi = R + 60, cand = [];
      while (cand.length < 5 && hi - lo < 3000) {
        cand = ANS.map((w, i) => i).filter(i => { const r = wordRating(i); return r >= lo && r <= hi && !seenDoc.words.includes(ANS[i]); });
        lo -= 40; hi += 40;
      }
      if (!cand.length) cand = ANS.map((w, i) => i);
      const i = cand[Math.floor(Math.random() * cand.length)], id = newId();
      put('secrets/seen_' + uid, { words: [...seenDoc.words.slice(-300), ANS[i]] });
      put('secrets/' + id, { word: ANS[i] });
      put('solos/' + id, { uid, rating: wordRating(i), status: 'live', rows: [], n: 0, start: t, createdAt: t });
      return { id, rating: wordRating(i) };
    },
    soloGuess({ uid, id, word, aw }) {
      const s = get('solos/' + id);
      if (!s || s.uid !== uid) fail('not_found');
      if (s.status !== 'live') fail('done', 'dit potje is al klaar');
      if (typeof word !== 'string' || !/^[a-z]{5}$/.test(word) || !VALID.has(word)) fail('invalid_word', 'geen geldig woord');
      const pattern = evalGuess(word, get('secrets/' + id).word);
      const solved = pattern === '22222', next = { ...s, rows: [...s.rows, pattern], guesses: [...(s.guesses || []), word], ts: [...(s.ts || []), now() - s.start], aw: [...(s.aw || []), awMs(aw)], n: s.n + 1 };
      if (solved || next.n === 6) return { pattern, ...finishSolo(id, next, solved) };
      put('solos/' + id, next);
      return { pattern, n: next.n, done: false };
    },
    /** Na herladen: je lopende solo-potje terug (zelfde woord, gokken en klok). */
    soloResume({ uid }) {
      const t = now();
      for (const [path, s] of store.entries()) {
        if (parentOf(path) !== 'solos' || !s || s.uid !== uid || s.status !== 'live') continue;
        const id = path.split('/')[1];
        if (t - s.start > SOLO_MAX_MS) { finishSolo(id, s, false); continue; }
        return { id, rating: s.rating, rows: s.rows, guesses: s.guesses || [], elapsed: t - s.start };
      }
      return { none: true };
    },
    soloQuit({ uid, id }) {
      const s = get('solos/' + id);
      if (!s || s.uid !== uid) fail('not_found');
      if (s.status !== 'live') return s;
      return finishSolo(id, s, false);
    },
  };

  /** Klok: duels waarvan de tijd om is afsluiten. Roep dit regelmatig aan. */
  /* ---------- achievements: player.ac = tellers, player.al = { id: level } ---------- */
  function award(uid, e) {
    const pl = get('players/' + uid); if (!pl) return;
    const np = { ...pl, ac: achBump(pl.ac, { ...e, t: now() }) };
    put('players/' + uid, { ...np, al: achLevels(np) });
  }

  /* ---------- woord van de dag ---------- */
  // daily/{datum} = { date, results: { uid: { name, n, ms, solved, rows, at } } } (leesbaar, alleen kleuren)
  // secrets/daily_{datum} = het woord, secrets/dplay_{uid} = je lopende poging (niet leesbaar)
  const dPlay = uid => 'secrets/dplay_' + uid;
  function finishDaily(uid, p, solved) {
    const t = now(), ms = Math.max(0, Math.min(t - p.start, SOLO_MAX_MS));
    const doc = get('daily/' + p.date) || { date: p.date, results: {} };
    const res = { name: get('players/' + uid)?.name || p.name, n: p.rows.length, ms: solved ? (p.ts.at(-1) ?? ms) : ms, solved, rows: p.rows, at: t };
    put('daily/' + p.date, { ...doc, results: { ...doc.results, [uid]: res } });
    put(dPlay(uid), null);
    award(uid, { k: 'd', solved, n: res.n, ms: res.ms, rows: p.rows });
    return { done: true, solved, n: res.n, ms: res.ms, word: get('secrets/daily_' + p.date)?.word, date: p.date };
  }

  /* ---------- anti-cheat ---------- */
  // secrets/admins = { uids }  ·  secrets/ban_{uid} = { until|null, reason, by, at }
  // secrets/ana_{uid} = { g: { 'k:id': { t, k, id, w, n, solved, a, j, d } } }  ·  secrets/acseen = { uid: { conf, at } }
  let analyzer = null, summaryLogged = false;
  const ANA_V = 3; // hoger zetten = alles opnieuw analyseren
  const isAdmin = uid => !!get('secrets/admins')?.uids?.includes(uid);
  const needAdmin = uid => { if (!isAdmin(uid)) fail('forbidden', 'geen toegang'); };
  function activeBan(uid) {
    const b = get('secrets/ban_' + uid);
    if (!b) return null;
    if (b.until != null && b.until <= now()) { put('secrets/ban_' + uid, null); return null; }
    return b;
  }
  /** Eén nog niet geanalyseerd potje per tik (zo blijft de server vlot).
   *  De anti-cheat-analyse gaat naar secrets/ana_{uid}; de nauwkeurigheid per gok (ook die van de
   *  tegenstander) komt bij het potje in de geschiedenis te staan: ac / opac = [[gok, kandidaten, eff%]]. */
  const AC_V = 5; // versie van ac/opac: hoger zetten = alles opnieuw berekenen
  const acOf = a => a.map(x => x.c ? [x.i, x.N, Math.round(x.eff * 100), x.c] : [x.i, x.N, Math.round(x.eff * 100)]);
  function anaStep() {
    for (const [path, h] of store.entries()) {
      if (!path.startsWith('history/') || path.split('/').length !== 2) continue;
      const idx = (h.games || []).findIndex(x => x.me?.g?.length && x.acv !== AC_V);
      if (idx < 0) continue;
      const uid = path.split('/')[1], key = 'secrets/ana_' + uid, old = get(key), ana = old?.v === ANA_V ? old : { v: ANA_V, g: {} };
      const g = h.games[idx];
      analyzer ??= createAnalyzer(words);
      const res = { t: g.t, k: g.k, id: g.id, w: g.w, n: g.me.p.length, solved: !!g.me.s, a: analyzer.analyze(g.me), ...(g.me.f ? { f: g.me.f } : {}), ...(g.d != null ? { d: g.d - (g.b || 0) - (g.sb || 0) } : {}), ...(g.on ? { on: g.on } : {}), b: { g: g.me.g, p: g.me.p, ts: g.me.ts || [], aw: g.me.aw || [] } };
      if (!ana.g[g.k + ':' + g.id]) {
        const all = { ...ana.g, [g.k + ':' + g.id]: res };
        const keep = Object.entries(all).sort((a, b) => b[1].t - a[1].t).slice(0, 120);
        put(key, { v: ANA_V, g: Object.fromEntries(keep) });
      }
      const games = [...h.games];
      games[idx] = { ...g, acv: AC_V, ac: acOf(res.a), ...(g.op?.g?.length ? { opac: acOf(analyzer.analyze(g.op)) } : {}) };
      put(path, { ...h, games });
      return true;
    }
    // alles geanalyseerd: één keer per serverstart een samenvatting in het log
    if (!summaryLogged) {
      summaryLogged = true;
      for (const r of reports().list.sort((a, b) => b.conf - a.conf).slice(0, 10))
        console.log(`anti-cheat: ${get('players/' + r.uid)?.name} ${r.conf}% (${r.n} gokken, eff ${r.eff}%, weg ${r.away}) ${r.reasons.map(x => x.id + '=' + JSON.stringify({ ...x, id: undefined })).join(' ')}`);
    }
    return false;
  }
  function reports() {
    const anas = store.entries().filter(([p, d]) => p.startsWith('secrets/ana_') && d?.v === ANA_V).map(([p, d]) => [p.slice(12), Object.values(d.g || {}).sort((a, b) => b.t - a.t)]);
    const pop = population(anas.map(([, gs]) => gs.flatMap(g => g.a || [])));
    return { pop, list: anas.map(([uid, gs]) => ({ uid, ...playerReport(gs, pop) })) };
  }
  const flagged = () => { const seen = get('secrets/acseen') || {}; return reports().list.filter(r => r.conf >= SUS_CONF && !(seen[r.uid] && r.conf < seen[r.uid].conf + 15)); };

  /* ---------- seizoenen ---------- */
  // seasons/current = { id, start }; seasons/{id} = { id, start, end, top: { elo: [...], solo: [...] } }
  // Bij een nieuwe maand: top 3 bewaren (badge), ELO van dit seizoen onthouden voor de inhaalbonus,
  // en iedereen terug naar START_RATING.
  function seasonCheck(t) {
    const id = seasonId(t), cur = get('seasons/current');
    if (!cur) { put('seasons/current', { id, start: t }); return; }
    if (cur.id === id) return;
    seasonRollover(cur, t, put);
    put('seasons/current', { id, start: t });
  }
  /** De seizoenswissel zelf. `write` = put, of bij een proefrun (admin) een functie die enkel verzamelt. */
  function seasonRollover(cur, t, write) {
    const pls = store.entries().filter(([p]) => /^players\/[^/]+$/.test(p)).map(([p, d]) => [p.split('/')[1], d]);
    // eindstand per modus (gebande spelers tellen niet mee); top 3 krijgt een badge, top 5 komt in het seizoensoverzicht
    const standing = {
      elo: pls.filter(([, p]) => p.seasonGames > 0 && !p.banned).sort((a, b) => b[1].elo - a[1].elo).map(([uid, p]) => ({ uid, name: p.name, rating: p.elo })),
      solo: pls.filter(([, p]) => p.seasonSoloGames > 0 && !p.banned).sort((a, b) => b[1].solo - a[1].solo).map(([uid, p]) => ({ uid, name: p.name, rating: p.solo })),
    };
    const top = { elo: standing.elo.slice(0, 3), solo: standing.solo.slice(0, 3) };
    const top5 = { elo: standing.elo.slice(0, 5), solo: standing.solo.slice(0, 5) };
    write('seasons/' + cur.id, { id: cur.id, start: cur.start, end: t, top, top5 });
    for (const [uid, p] of pls) {
      const badges = [...(p.badges || [])];
      for (const m of ['elo', 'solo']) top[m].forEach((x, i) => { if (x.uid === uid) badges.push({ s: cur.id, m, p: i + 1 }); });
      const playedE = p.seasonGames > 0, playedS = p.seasonSoloGames > 0;
      // seizoensoverzicht: één keer getoond bij de eerste keer inloggen (actie seenRecap haalt het weg)
      const place = (m, played, r, n) => { if (!played) return null; const i = standing[m].findIndex(x => x.uid === uid); return { r, rank: i >= 0 ? i + 1 : null, of: standing[m].length, n }; };
      const recap = playedE || playedS ? { s: cur.id, elo: place('elo', playedE, p.elo, p.seasonGames), solo: place('solo', playedS, p.solo, p.seasonSoloGames),
        badges: badges.filter(b => b.s === cur.id), top5 } : null;
      const { recap: _old, ...rest } = p;
      write('players/' + uid, { ...rest, badges, prevElo: playedE ? p.elo : null, prevSolo: playedS ? p.solo : null, ...(recap ? { recap } : {}),
        elo: START_RATING, solo: START_RATING, seasonGames: 0, seasonSoloGames: 0, seasonLosses: 0, seasonSoloLosses: 0 });
      if (playedE || playedS) {
        const h = get('history/' + uid);
        if (h) write('history/' + uid, { ...h,
          ...(playedE && h.elo?.length ? { elo: [...h.elo, [t, START_RATING]].slice(-HIST_POINTS) } : {}),
          ...(playedS && h.solo?.length ? { solo: [...h.solo, [t, START_RATING]].slice(-HIST_POINTS) } : {}) });
      }
    }
  }

  function tick() {
    const t = now();
    seasonCheck(t);
    anaStep();
    for (const [path, m] of store.entries()) {
      const s = path.split('/');
      if (s.length !== 2) continue;
      if (s[0] === 'matches' && m.status === 'live') {
        for (const u of m.players) {
          const p = get(pPath(s[1], u));
          if (p?.done) continue;
          if (!p && t - m.liveAt > START_GRACE_MS) markDone(s[1], u, { left: true });
          else if (p && t - p.start > DUEL_MS + LATE_MS) markDone(s[1], u);
        }
      } else if (s[0] === 'matches' && m.status === 'invite' && t - m.createdAt > INVITE_MS) {
        put(path, { ...m, status: 'expired' });
      } else if (s[0] === 'solos' && m.status === 'live' && t - m.start > SOLO_MAX_MS) {
        finishSolo(s[1], m, false);
      } else if (s[0] === 'secrets' && s[1].startsWith('dplay_') && t - m.start > SOLO_MAX_MS) {
        finishDaily(s[1].slice(6), m, false);
      }
    }
  }

  return {
    /** Voer een actie uit namens speler `user` ({uid, name}). */
    call(user, action, args = {}) {
      if (!user?.uid) fail('unauthenticated', 'niet ingelogd');
      const fn = Object.hasOwn(actions, action) ? actions[action] : null;
      if (!fn) fail('bad_action', 'onbekende actie');
      if (args === null || typeof args !== 'object') fail('bad_args');
      if (BAN_BLOCKS.has(action) && !(action === 'respond' && args.answer !== 'accept') && activeBan(user.uid)) fail('banned', 'je bent geschorst');
      return fn({ ...args, uid: user.uid, name: user.name });
    },
    tick,
  };
}

/** Kan dit pad alleen door de spelmotor geschreven worden? */
export const engineOnly = path => /^(players|lobby|matches|solos|secrets|history|seasons|daily)(\/|$)/.test(path);
