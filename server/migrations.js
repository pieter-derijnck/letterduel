/**
 * Eenmalige aanpassingen aan de data. Elke migratie draait één keer: de id's die
 * klaar zijn staan in secrets/migrations (niet leesbaar voor spelers), samen met
 * een back-up van wat er veranderd is, zodat het terug te zetten is.
 */
import { START_RATING, trimHistory, eloDelta, soloDelta, streakBonus, seasonId, achBump, achLevels } from '../public/js/game/logic.js';

const MIGRATIONS = [
  {
    // Op vraag van de eigenaar (16 dec 2026): zijn laatste 3 solo-potjes waren tests
    // van het herladen. Weg uit de geschiedenis, en rating en tellers terugzetten.
    id: 'remove-test-solos-2026-12-16',
    run({ get, put, entries }) {
      const hit = entries().find(([p, d]) => /^players\/[^/]+$/.test(p) && d?.nameL === 'an0ther_dude');
      if (!hit) return { skipped: 'speler niet gevonden' };
      const uid = hit[0].split('/')[1], pl = hit[1], h = get('history/' + uid);
      const until = Date.parse('2026-12-16T18:28:22Z'); // moment van de vraag
      const removed = (h?.games || []).filter(g => g.k === 's' && g.t <= until).slice(0, 3); // nieuwste eerst
      if (!removed.length) return { skipped: 'geen solo-potjes gevonden' };
      const ids = new Set(removed.map(g => g.id));
      const deltaSum = removed.reduce((a, g) => a + (g.d || 0), 0);

      // grafiek: punten van deze potjes weg, latere punten corrigeren
      const removedT = new Set(removed.map(g => g.t));
      let pts = (h.solo || []).filter(([t]) => !removedT.has(t));
      // punten na een verwijderd potje schuiven mee met wat er verwijderd is
      pts = pts.map(([t, v]) => [t, v - removed.filter(g => g.t < t).reduce((a, g) => a + (g.d || 0), 0)]);
      if (pts.length === 1) pts = []; // alleen het startpunt over

      const solo = Math.max(100, (pl.solo ?? START_RATING) - deltaSum);
      const remainingSolo = h.games.filter(g => g.k === 's' && !ids.has(g.id));
      const bestMs = Math.min(...remainingSolo.filter(g => g.me?.s && g.me.ms != null).map(g => g.me.ms));
      const soloBest = Math.max(START_RATING, solo, ...pts.map(p => p[1]),
        // een eerdere piek van vóór de grafiek blijft staan, tenzij die van deze potjes kwam
        ...(removed.some(g => g.e >= (pl.soloBest ?? 0)) ? [] : [pl.soloBest ?? START_RATING]));
      const newPl = {
        ...pl, solo,
        soloGames: Math.max(0, (pl.soloGames || 0) - removed.length),
        soloWins: Math.max(0, (pl.soloWins || 0) - removed.filter(g => g.me?.s).length),
        soloBest,
      };
      if (Number.isFinite(bestMs)) newPl.soloBestMs = bestMs; else delete newPl.soloBestMs;
      put('players/' + uid, newPl);
      put('history/' + uid, { ...h, games: h.games.filter(g => !(g.k === 's' && ids.has(g.id))), solo: pts });
      for (const id of ids) put('solos/' + id, null);
      return {
        uid, removed: removed.map(g => ({ id: g.id, t: new Date(g.t).toISOString(), word: g.w, d: g.d })),
        before: { player: pl, history: h }, after: { solo, soloGames: newPl.soloGames, soloWins: newPl.soloWins, soloBest },
      };
    },
  },
  {
    // Op vraag van de eigenaar (16 dec 2026): seizoenen. Iedereen start op 600 en de
    // huidige ratings worden herrekend door alle gespeelde potjes opnieuw af te spelen.
    id: 'season-start-600-2026-12',
    run: replayFrom600,
  },
  {
    // Spelers zonder geschiedenis hadden een lege grafiek: opnieuw herrekenen, nu met
    // grafiek en potjes voor iedereen (alle potjes staan nog in matches/ en solos/).
    id: 'history-backfill-2026-12-16',
    run: replayFrom600,
  },
  {
    // Achievements toekennen voor wat al gespeeld is (oude duels, solo's, woorden van de dag).
    id: 'achievements-backfill-2026-12-16',
    run: achievementsBackfill,
  },
  {
    // Op vraag van de eigenaar (17 dec 2026): verborgen admin-rang, voorlopig alleen hij.
    id: 'admin-owner-2026-12-17',
    run({ get, put, entries }) {
      const hit = entries().find(([p, d]) => /^players\/[^/]+$/.test(p) && d?.nameL === 'an0ther_dude');
      if (!hit) return { skipped: 'speler niet gevonden' };
      const uid = hit[0].split('/')[1], cur = get('secrets/admins')?.uids || [];
      put('secrets/admins', { uids: [...new Set([...cur, uid])] });
      return { after: { admin: uid } };
    },
  },
  {
    // Achievements met levels: alle tellers opnieuw opbouwen uit de bewaarde potjes.
    id: 'achievements-levels-2026-12-16',
    run: achievementsBackfill,
  },
  {
    // Op vraag van de eigenaar (17 dec 2026): de laatste 50 apart per modus, en de duels
    // die door solo's uit de geschiedenis geduwd waren terugzetten vanuit matches/.
    id: 'history-per-mode-2026-12-17',
    run: restoreDuelHistory,
  },
];

const histBoard = (p, lv) => ({ g: lv?.guesses || [], p: p?.rows || [], ts: p?.ts || [], s: !!p?.solved, ms: p?.ms ?? null, ...(p?.left ? { l: 1 } : {}), ...(lv?.aw ? { aw: lv.aw } : {}), ...(lv?.jumps ? { j: lv.jumps } : {}) });

export function restoreDuelHistory({ get, put, entries }) {
  const all = entries();
  const names = new Map(all.filter(([p]) => /^players\/[^/]+$/.test(p)).map(([p, d]) => [p.split('/')[1], d?.name]));
  const byUid = new Map();
  for (const [p, m] of all) {
    const s = p.split('/');
    if (s.length !== 2 || s[0] !== 'matches' || m?.status !== 'done' || !m.res || !(m.mode === 'ranked' || m.mode === 'private')) continue;
    for (const u of m.players) if (names.has(u)) (byUid.get(u) || byUid.set(u, []).get(u)).push([s[1], m]);
  }
  const after = {}, backup = {};
  for (const [uid, list] of byUid) {
    const h = get('history/' + uid) || { games: [], elo: [], solo: [] };
    const have = new Set((h.games || []).map(g => g.k + g.id));
    const pts = h.elo || [];
    const added = [];
    for (const [id, m] of list) {
      const k = m.mode === 'ranked' ? 'r' : 'p';
      if (have.has(k + id)) continue;
      const i = m.players.indexOf(uid), o = m.players[1 - i], t = m.doneAt ?? m.createdAt ?? 0;
      const g = { t, k, id, w: m.word, o, on: names.get(o) || '?', r: [m.res[uid] ?? 0, m.res[o] ?? 0],
        me: histBoard(get(`matches/${id}/p/${uid}`), get(`matches/${id}/live/${uid}`)), op: histBoard(get(`matches/${id}/p/${o}`), get(`matches/${id}/live/${o}`)) };
      if (k === 'r') {
        // ELO na het potje uit de grafiek (zelfde tijdstip), anders uit het matchdocument
        const j = pts.findIndex(x => x[0] === t);
        if (j > 0) { g.e = pts[j][1]; g.d = pts[j][1] - pts[j - 1][1]; } else if (m.delta?.[uid] != null) g.d = m.delta[uid];
        if (m.bonus?.[uid]) g.b = m.bonus[uid];
        if (m.sbonus?.[uid]) g.sb = m.sbonus[uid];
      }
      added.push(g);
    }
    const games = trimHistory([...(h.games || []), ...added].sort((x, y) => y.t - x.t));
    const before = (h.games || []).length;
    if (!added.length && games.length === before) continue;
    backup[uid] = (h.games || []).map(g => [g.k, g.id]);
    put('history/' + uid, { ...h, games });
    after[uid] = { name: names.get(uid), restored: games.length - before, duels: games.filter(g => g.k !== 's').length, solos: games.filter(g => g.k === 's').length };
  }
  return { after, backup };
}

export function replayFrom600({ get, put, entries }, t0 = Date.now()) {
  const all = entries();
  const pls = new Map(all.filter(([p]) => /^players\/[^/]+$/.test(p)).map(([p, d]) => [p.split('/')[1], d]));
  const st = new Map([...pls.keys()].map(u => [u, { elo: START_RATING, solo: START_RATING, streak: 0, bestStreak: 0, soloStreak: 0, soloBestStreak: 0,
    eloPeak: START_RATING, soloBest: START_RATING, seasonGames: 0, seasonLosses: 0, seasonSoloGames: 0, seasonSoloLosses: 0, elo_pts: [], solo_pts: [], d: {}, games: [] }]));
  // potje opnieuw opbouwen voor de geschiedenis (zelfde vorm als engine.js)
  const board = (p, lv) => ({ g: lv?.guesses || [], p: p?.rows || [], ts: p?.ts || [], s: !!p?.solved, ms: p?.ms ?? null, ...(p?.left ? { l: 1 } : {}) });
  const duelEntry = (e, u, o, r) => ({ t: e.t, k: e.k, id: e.id, w: e.m.word, o, on: pls.get(o)?.name || '?', r: [e.m.res[u] ?? 0, e.m.res[o] ?? 0],
    me: board(get(`matches/${e.id}/p/${u}`), get(`matches/${e.id}/live/${u}`)), op: board(get(`matches/${e.id}/p/${o}`), get(`matches/${e.id}/live/${o}`)),
    ...(r ? { d: r.d, e: r.e, ...(r.b ? { b: r.b } : {}) } : {}) });
  const ev = [];
  for (const [p, m] of all) {
    const s = p.split('/');
    if (s.length !== 2) continue;
    if (s[0] === 'matches' && m.status === 'done' && m.res && (m.mode === 'ranked' || m.mode === 'private')) ev.push({ k: m.mode === 'ranked' ? 'r' : 'p', id: s[1], t: m.doneAt ?? m.createdAt ?? 0, m });
    if (s[0] === 'solos' && m.status === 'done' && pls.has(m.uid)) ev.push({ k: 's', id: s[1], t: (m.start ?? 0) + (m.ms ?? 0), m });
  }
  ev.sort((a, b) => a.t - b.t);
  for (const e of ev) {
    if (e.k === 'p') {
      const [a, b] = e.m.players;
      for (const [u, o] of [[a, b], [b, a]]) st.get(u)?.games.push(duelEntry(e, u, o, null));
    } else if (e.k === 'r') {
      const [a, b] = e.m.players, A = st.get(a), B = st.get(b);
      const ra = A?.elo ?? START_RATING, rb = B?.elo ?? START_RATING;
      const sa = e.m.res[a] > e.m.res[b] ? 1 : e.m.res[a] < e.m.res[b] ? 0 : 0.5;
      for (const [X, mine, theirs, s] of [[A, ra, rb, sa], [B, rb, ra, 1 - sa]]) {
        if (!X) continue;
        X.streak = s === 1 ? X.streak + 1 : s === 0 ? 0 : X.streak;
        X.bestStreak = Math.max(X.bestStreak, X.streak);
        const bonus = s === 1 ? streakBonus(X.streak) : 0, d = eloDelta(mine, theirs, s) + bonus;
        X.elo = mine + d; X.eloPeak = Math.max(X.eloPeak, X.elo);
        X.seasonGames++; X.seasonLosses += s === 0;
        X.elo_pts.push([e.t, X.elo]); X.d['r' + e.id] = { d, e: X.elo, b: bonus };
      }
      for (const [u, o] of [[a, b], [b, a]]) st.get(u)?.games.push(duelEntry(e, u, o, st.get(u).d['r' + e.id]));
    } else {
      const X = st.get(e.m.uid), R = X.solo, solved = !!e.m.solved;
      X.soloStreak = solved ? X.soloStreak + 1 : 0;
      X.soloBestStreak = Math.max(X.soloBestStreak, X.soloStreak);
      const bonus = solved ? streakBonus(X.soloStreak) : 0;
      const ns = Math.max(100, R + soloDelta({ rating: R, wordRating: e.m.rating, solved, guesses: e.m.n, ms: e.m.ms ?? 0 }) + bonus);
      X.solo = ns; X.soloBest = Math.max(X.soloBest, ns);
      X.seasonSoloGames++; X.seasonSoloLosses += solved ? 0 : 1;
      X.solo_pts.push([e.t, ns]); X.d['s' + e.id] = { d: ns - R, e: ns, b: bonus };
      X.games.push({ t: e.t, k: 's', id: e.id, w: e.m.word, wr: e.m.rating, d: ns - R, e: ns, ...(bonus ? { b: bonus } : {}),
        me: { g: e.m.guesses || [], p: e.m.rows || [], ts: e.m.ts || [], s: solved, ms: e.m.ms ?? 0 } });
    }
  }
  const backup = {}, after = {};
  for (const [uid, pl] of pls) {
    const X = st.get(uid), h = get('history/' + uid);
    backup[uid] = { player: { elo: pl.elo, solo: pl.solo, eloPeak: pl.eloPeak, soloBest: pl.soloBest, streak: pl.streak, bestStreak: pl.bestStreak, soloStreak: pl.soloStreak, soloBestStreak: pl.soloBestStreak },
      history: h ? { elo: h.elo, solo: h.solo, games: (h.games || []).map(g => [g.k, g.id, g.d, g.e, g.b]) } : null };
    const { elo_pts, solo_pts, d, games: rebuilt, ...vals } = X;
    put('players/' + uid, { ...pl, ...vals });
    after[uid] = { name: pl.name, elo: X.elo, solo: X.solo };
    {
      // ook spelers zonder geschiedenis krijgen hun grafiek en potjes meteen
      const start = pts => pts.length ? [[pts[0][0] - 1, START_RATING], ...pts].slice(-500) : [];
      const have = new Set((h?.games || []).map(g => g.k + g.id));
      const old = (h?.games || []).map(g => {
        const r = d[(g.k === 's' ? 's' : 'r') + g.id];
        if (!r || g.k === 'p') return g;
        const { b, ...rest } = g;
        return { ...rest, d: r.d, e: r.e, ...(r.b ? { b: r.b } : {}) };
      });
      const games = [...old, ...rebuilt.filter(g => !have.has(g.k + g.id))].sort((x, y) => y.t - x.t); const kept = trimHistory(games);
      if (h || games.length || elo_pts.length || solo_pts.length) put('history/' + uid, { ...(h || {}), games: kept, elo: start(elo_pts), solo: start(solo_pts) });
    }
  }
  put('seasons/current', { id: seasonId(t0), start: t0 });
  return { replayed: ev.length, after, backup };
}

export function achievementsBackfill({ get, put, entries }) {
  // Tellers vanaf nul opbouwen (zelfde regels als de spelmotor), dus veilig om opnieuw te draaien.
  const all = entries(), ac = new Map();
  const pls = new Map(all.filter(([p]) => /^players\/[^/]+$/.test(p)).map(([p, d]) => [p.split('/')[1], d]));
  const give = (uid, e) => { if (pls.has(uid)) ac.set(uid, achBump(ac.get(uid), e)); };
  for (const [path, m] of all) {
    const s = path.split('/');
    if (s.length !== 2) continue;
    if (s[0] === 'matches' && m.status === 'done' && m.res && (m.mode === 'ranked' || m.mode === 'private')) {
      m.players.forEach((u, i) => {
        const o = m.players[1 - i], p = get(`matches/${s[1]}/p/${u}`);
        give(u, { k: m.mode === 'ranked' ? 'r' : 'p', solved: !!p?.solved, n: p?.n, ms: p?.ms, win: m.res[u] > m.res[o], loss: m.res[u] < m.res[o], draw: m.res[u] === m.res[o],
          my: m.elo?.[u], opp: m.elo?.[o], rows: p?.rows, rematch: !!m.rematchOf, t: m.doneAt ?? m.createdAt });
      });
    } else if (s[0] === 'solos' && m.status === 'done') give(m.uid, { k: 's', solved: !!m.solved, n: m.n, ms: m.ms, rows: m.rows, t: (m.start ?? 0) + (m.ms ?? 0) });
    else if (s[0] === 'daily') for (const [u, r] of Object.entries(m.results || {})) give(u, { k: 'd', solved: r.solved, n: r.n, ms: r.ms, rows: r.rows, t: r.at });
  }
  const after = {};
  for (const [uid, p] of pls) {
    const { ach, dailyN, ...rest } = p;
    const np = { ...rest, ac: ac.get(uid) || {} };
    np.al = achLevels(np);
    put('players/' + uid, np);
    after[uid] = { name: p.name, al: np.al };
  }
  return { replayed: Object.keys(after).length, after };
}

export function runMigrations(store) {
  const doc = store.get('secrets/migrations') || { done: [], log: {} };
  let changed = false;
  for (const m of MIGRATIONS) {
    if (doc.done.includes(m.id)) continue;
    const result = m.run(store);
    console.log(`migratie ${m.id}:`, JSON.stringify(result.removed || result.skipped || result.replayed || 'ok'), result.after ? JSON.stringify(result.after) : '');
    doc.done.push(m.id);
    doc.log[m.id] = { at: new Date().toISOString(), ...result };
    changed = true;
  }
  if (changed) store.put('secrets/migrations', doc);
}
