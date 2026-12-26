import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evalGuess, points, eloDelta, enc, dec, DUEL_MS } from '../public/js/game/logic.js';
import { canWrite } from '../public/js/api/rules.js';
import { runQuery } from '../public/js/api/query.js';

test('evalGuess kleurt dubbele letters correct', () => {
  assert.equal(evalGuess('crane', 'crane'), '22222');
  assert.equal(evalGuess('eerie', 'there'), '10102');
  assert.equal(evalGuess('lllll', 'hello'), '00220');
});

test('punten: sneller en minder pogingen = meer', () => {
  assert.equal(points({ solved: true, n: 1, ms: 0 }), 3000);
  assert.equal(points({ solved: true, n: 6, ms: DUEL_MS }), 1000);
  assert.equal(points({ solved: false, rows: ['21000', '22100'] }), 145);
});

test('ELO is symmetrisch', () => {
  assert.equal(eloDelta(1000, 1000, 1), 16);
  assert.equal(eloDelta(1000, 1000, 0), -16);
});

test('enc/dec zijn elkaars inverse', () => assert.equal(dec(enc('quilt')), 'quilt'));

test('regels: spelers kunnen spel-data niet zelf schrijven', () => {
  const getDoc = () => null;
  for (const path of ['players/a', 'matches/m1', 'matches/m1/p/a', 'matches/m1/live/a', 'lobby/ranked', 'solos/s1', 'secrets/m1'])
    assert.notEqual(canWrite({ uid: 'a', path, before: null, after: { name: 'A' }, getDoc }), true, path);
  assert.equal(canWrite({ uid: 'a', path: 'requests/r1', before: null, after: { from: 'a', to: 'b', status: 'pending' }, getDoc }), true);
});

test('query: where, orderBy, limit', () => {
  const rows = runQuery([['players/a', { elo: 1 }], ['players/b', { elo: 3 }], ['matches/x', { elo: 9 }], ['players/c', { elo: 2 }]],
    { collection: 'players', where: [['elo', '>', 1]], orderBy: ['elo', 'desc'], limit: 5 });
  assert.deepEqual(rows.map(r => r.id), ['b', 'c']);
});

test('bot: geldige tijdlijn en lost meestal op', async () => {
  const { planBotGame, botState } = await import('../public/js/game/bot.js');
  const answers = ['crane', 'slate', 'brick', 'plumb', 'ghost', 'fight', 'trace', 'crate', 'stare', 'raise', 'arose', 'least', 'irate', 'later', 'saint', 'roast'];
  for (const level of ['easy', 'normal', 'hard']) {
    const moves = planBotGame('ghost', answers, level);
    assert.ok(moves.length >= 1 && moves.length <= 6);
    assert.ok(moves.every((m, i) => i === 0 || m.at > moves[i - 1].at));
    assert.ok(moves.at(-1).at <= DUEL_MS);
    const s = botState(moves, moves.length, true);
    assert.equal(s.done, true);
    assert.equal(s.n, moves.length);
  }
});

test('regels: live letters pas zichtbaar als je zelf klaar bent', async () => {
  const { canRead } = await import('../public/js/api/rules.js');
  const docs = { 'matches/m1': { players: ['a', 'b'] }, 'matches/m1/p/a': { done: false } };
  const getDoc = p => docs[p] ?? null;
  assert.equal(canRead({ uid: 'b', path: 'matches/m1/live/b', getDoc }), true);
  assert.notEqual(canRead({ uid: 'a', path: 'matches/m1/live/b', getDoc }), true);
  docs['matches/m1/p/a'].done = true;
  assert.equal(canRead({ uid: 'a', path: 'matches/m1/live/b', getDoc }), true);
  assert.notEqual(canRead({ uid: 'c', path: 'matches/m1/live/b', getDoc }), true);
  assert.equal(canRead({ uid: 'a', path: 'players/b', getDoc }), true);
});

test('spelmotor: duel van wachtrij tot ELO, woord blijft geheim', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const { canRead } = await import('../public/js/api/rules.js');
  const docs = new Map();
  let t = 1_000_000;
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const words = { VALID: new Set([...ANS, 'stare']), ANS, wordRating: i => 600 + i * 100 };
  const e = createEngine({ store, words, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bert' };
  e.call(A, 'hello'); e.call(B, 'hello');
  assert.deepEqual(e.call(A, 'queue'), { waiting: true });
  const { mid } = e.call(B, 'queue');
  assert.ok(mid);
  const m = docs.get('matches/' + mid);
  assert.equal(m.word, undefined, 'woord staat niet in het duel');
  assert.notEqual(canRead({ uid: 'a', path: 'secrets/' + mid, getDoc: store.get }), true);
  const word = docs.get('secrets/' + mid).word;
  e.call(A, 'start', { mid }); e.call(B, 'start', { mid });
  assert.throws(() => e.call(A, 'guess', { mid, word: 'zzzzz' }), { code: 'invalid_word' });
  t += 10_000;
  const r = e.call(A, 'guess', { mid, word });
  assert.equal(r.solved, true); assert.equal(r.pattern, '22222');
  assert.equal(docs.get('matches/' + mid).status, 'live');
  e.call(B, 'quit', { mid });
  const done = docs.get('matches/' + mid);
  assert.equal(done.status, 'done'); assert.equal(done.word, word);
  assert.equal(done.delta.a, 16); assert.equal(done.delta.b, -16);
  assert.equal(docs.get('players/a').elo, 616);
  assert.ok(docs.get('players/a').ptsSum > 2000);
  assert.equal(docs.get('players/a').guessSum, 1);
  // geschiedenis: bord, tijden en ELO-verloop, alleen zelf leesbaar
  const ha = docs.get('history/a');
  assert.equal(ha.games.length, 1);
  assert.deepEqual(ha.games[0].me.g, [word]); assert.deepEqual(ha.games[0].me.ts, [10_000]);
  assert.equal(ha.games[0].on, 'Bert'); assert.equal(ha.games[0].d, 16);
  assert.deepEqual(ha.elo.map(x => x[1]), [600, 616]);
  assert.equal(docs.get('players/a').eloPeak, 616); assert.equal(docs.get('players/a').bestMs, 10_000);
  assert.equal(docs.get('players/b').eloPeak, 600);
  assert.equal(docs.get('history/b').games[0].op.g[0], word);
  assert.equal(canRead({ uid: 'a', path: 'history/a', getDoc: store.get }), true);
  assert.equal(canRead({ uid: 'b', path: 'history/a', getDoc: store.get }), true, 'profielen zijn openbaar');
});

test('spelmotor: tijd op en solo', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map();
  let t = 0;
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: i => 600 + i * 100 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bert' };
  e.call(A, 'hello'); e.call(B, 'hello');
  e.call(A, 'queue'); const { mid } = e.call(B, 'queue');
  e.call(A, 'start', { mid });
  t += DUEL_MS + 60_000; e.tick();
  assert.equal(docs.get('matches/' + mid).status, 'done');
  const s = e.call(A, 'soloStart');
  const sw = docs.get('secrets/' + s.id).word;
  const r = e.call(A, 'soloGuess', { id: s.id, word: sw });
  assert.equal(r.solved, true); assert.equal(r.word, sw);
  assert.equal(docs.get('players/a').soloGames, 1);
  const hs = docs.get('history/a');
  assert.equal(hs.games[0].k, 's'); assert.deepEqual(hs.games[0].me.g, [sw]);
  assert.equal(hs.solo.length, 2);
});

test('solo-ELO: minstens +8 bij raden, hooguit -25 bij falen, snelheid telt', async () => {
  const { soloDelta } = await import('../public/js/game/logic.js');
  const d = (o) => soloDelta({ rating: 1200, wordRating: 1200, solved: true, guesses: 3, ms: 24000, ...o });
  assert.ok(d({ guesses: 6, ms: 30 * 60000, wordRating: 600 }) === 8);
  assert.ok(soloDelta({ rating: 1200, wordRating: 400, solved: false, guesses: 6, ms: 30 * 60000 }) === -25);
  assert.ok(d({}) > d({ ms: 300000 }));
  assert.ok(d({ guesses: 2 }) > d({ guesses: 5 }));
  assert.ok(d({}) >= 15);
});

test('geschiedenis: na 50 potjes vallen alleen oude borden weg, tellers blijven', async () => {
  const { createEngine } = await import('../public/js/game/engine.js'); const { HIST_GAMES } = await import('../public/js/game/logic.js');
  const docs = new Map(); let t = 0;
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: i => 600 + i * 100 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' };
  e.call(A, 'hello');
  for (let i = 0; i < HIST_GAMES + 7; i++) {
    t += 60_000;
    const s = e.call(A, 'soloStart'); t += 5000;
    e.call(A, 'soloGuess', { id: s.id, word: docs.get('secrets/' + s.id).word });
  }
  const pl = docs.get('players/a'), h = docs.get('history/a');
  assert.equal(pl.soloGames, HIST_GAMES + 7); assert.equal(pl.soloWins, HIST_GAMES + 7);
  assert.equal(h.games.length, HIST_GAMES);
  assert.equal(pl.soloBestMs, 5000);
});

test('herladen: duel en solo hervatten, zelfde klok en gokken', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = 0;
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: i => 600 + i * 100 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bert' };
  e.call(A, 'hello'); e.call(B, 'hello');
  e.call(A, 'queue'); const { mid } = e.call(B, 'queue');
  e.call(A, 'start', { mid }); e.call(B, 'start', { mid });
  const word = docs.get('secrets/' + mid).word, wrong = ANS.find(w => w !== word);
  t += 20_000; e.call(A, 'guess', { mid, word: wrong });
  t += 15_000;
  const r = e.call(A, 'resume', { mid });
  assert.deepEqual(r.guesses, [wrong]); assert.equal(r.rows.length, 1); assert.equal(r.elapsed, 35_000);
  // niet terugkomen: tijd op = gewoon afgerekend
  t += DUEL_MS; e.tick();
  assert.equal(docs.get('matches/' + mid).status, 'done');
  assert.equal(docs.get('players/a').games, 1);
  // solo
  const s = e.call(A, 'soloStart'); const sw = docs.get('secrets/' + s.id).word;
  t += 7000; e.call(A, 'soloGuess', { id: s.id, word: ANS.find(w => w !== sw) });
  t += 3000;
  const sr = e.call(A, 'soloResume');
  assert.equal(sr.id, s.id); assert.equal(sr.guesses.length, 1); assert.equal(sr.elapsed, 10_000);
  // nieuw solo-potje starten zonder het oude af te maken = verloren
  e.call(A, 'soloStart');
  assert.equal(docs.get('players/a').soloGames, 1); assert.equal(docs.get('players/a').soloWins, 0);
  assert.ok(docs.get('players/a').solo < 600);
});

test('rangen en winstreeks-bonus', async () => {
  const { rankOf, streakBonus, soloDelta } = await import('../public/js/game/logic.js');
  assert.equal(rankOf(0).id, 'dys'); assert.equal(rankOf(499).id, 'dys'); assert.equal(rankOf(500).id, 'soup');
  assert.equal(rankOf(1000).id, 'juggle'); assert.equal(rankOf(2000).id, 'aura'); assert.equal(rankOf(2600).id, 'aura');
  assert.deepEqual([1, 2, 3, 6, 20].map(streakBonus), [0, 1, 2, 5, 5]);
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = 0;
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 1000 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' };
  e.call(A, 'hello');
  const deltas = [];
  for (let i = 0; i < 4; i++) {
    t += 60_000;
    const before = docs.get('players/a').solo;
    const s = e.call(A, 'soloStart'); t += 20_000;
    const r = e.call(A, 'soloGuess', { id: s.id, word: docs.get('secrets/' + s.id).word });
    const base = soloDelta({ rating: before, wordRating: s.rating ?? 1000, solved: true, guesses: 1, ms: 20_000 });
    assert.equal(r.bonus, streakBonus(i + 1)); assert.equal(r.streak, i + 1); assert.equal(r.delta, base + r.bonus);
    deltas.push(r.delta);
  }
  assert.equal(docs.get('players/a').soloStreak, 4);
  // niet geraden: reeks terug naar 0, beste reeks blijft
  t += 60_000; const s = e.call(A, 'soloStart');
  for (const w of ['ghost', 'plumb', 'brick', 'slate', 'crane', 'ghost']) { if (docs.get('solos/' + s.id)?.status !== 'live') break; const word = docs.get('secrets/' + s.id)?.word; e.call(A, 'soloGuess', { id: s.id, word: w === word ? ANS.find(x => x !== word) : w }); }
  const pl = docs.get('players/a');
  assert.equal(pl.soloStreak, 0); assert.equal(pl.soloBestStreak, 4);
});

test('seizoenen: reset naar 600, top 3, inhaalbonus en herrekenen', async () => {
  const { seasonBonus, seasonId, seasonGap } = await import('../public/js/game/logic.js');
  assert.equal(seasonId(Date.parse('2026-12-31T22:59:00Z')), '2026-12');
  assert.equal(seasonId(Date.parse('2026-12-31T23:01:00Z')), '2027-01'); // Belgische tijd
  assert.equal(seasonGap(1400, 600), 1); assert.equal(seasonGap(1400, 1000), 0.5); assert.equal(seasonGap(1400, 1500), 0);
  assert.equal(seasonBonus(16, 1400, 600, 0), 32); assert.equal(seasonBonus(16, 1400, 1000, 0), 16);
  assert.equal(seasonBonus(16, 1400, 600, 5), 0); assert.equal(seasonBonus(-16, 1400, 600, 0), 0); assert.equal(seasonBonus(16, null, 600, 0), 0);

  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = Date.parse('2026-12-20T12:00:00Z');
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bob' };
  e.call(A, 'hello'); e.call(B, 'hello'); e.tick();
  assert.equal(docs.get('seasons/current').id, '2026-12');
  for (let i = 0; i < 3; i++) { t += 60_000; const s = e.call(A, 'soloStart'); t += 10_000; e.call(A, 'soloGuess', { id: s.id, word: docs.get('secrets/' + s.id).word }); }
  const before = docs.get('players/a').solo;
  t = Date.parse('2027-01-01T00:00:05+01:00'); e.tick();
  const pa = docs.get('players/a'), pb = docs.get('players/b');
  assert.equal(docs.get('seasons/current').id, '2027-01');
  assert.deepEqual(docs.get('seasons/2026-12').top.solo.map(x => x.uid), ['a']);
  assert.deepEqual(pa.badges, [{ s: '2026-12', m: 'solo', p: 1 }]);
  assert.equal(pa.solo, 600); assert.equal(pa.prevSolo, before); assert.equal(pa.prevElo, null); assert.equal(pb.prevSolo, null);
  // eerste solo na de reset: inhaalbonus
  const s = e.call(A, 'soloStart'); t += 10_000;
  const r = e.call(A, 'soloGuess', { id: s.id, word: docs.get('secrets/' + s.id).word });
  assert.ok(r.sbonus > 0, 'inhaalbonus');

  // herrekenen vanaf 600
  const { replayFrom600 } = await import('../server/migrations.js');
  docs.set('players/a', { ...docs.get('players/a'), solo: 1234 });
  const out = replayFrom600({ get: store.get, put: store.put, entries: store.entries }, t);
  assert.equal(out.replayed, 4);
  assert.ok(docs.get('players/a').solo > 600 && docs.get('players/a').solo < 1234);
  assert.equal(docs.get('history/a').solo.at(-1)[1], docs.get('players/a').solo);
});

test('rematch: zelfde modus, twee keer vragen start het duel', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = 1_000_000;
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bob' };
  e.call(A, 'hello'); e.call(B, 'hello');
  docs.set('matches/old', { players: ['a', 'b'], mode: 'ranked', status: 'done', createdAt: 1 });
  const r1 = e.call(A, 'challenge', { to: 'b', rematch: 'old' });
  assert.equal(docs.get('matches/' + r1.mid).mode, 'ranked'); assert.equal(docs.get('matches/' + r1.mid).status, 'invite');
  assert.equal(e.call(A, 'challenge', { to: 'b', rematch: 'old' }).mid, r1.mid); // geen dubbele
  const r2 = e.call(B, 'challenge', { to: 'a', rematch: 'old' });
  assert.equal(r2.mid, r1.mid); assert.equal(r2.live, true); assert.equal(docs.get('matches/' + r1.mid).status, 'live');
  assert.throws(() => e.call({ uid: 'c', name: 'C' }, 'challenge', { to: 'b', rematch: 'old' }));
});

test('woord van de dag: zelfde woord, één keer per dag, daglijst', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const { dailyOrder, dayId } = await import('../public/js/game/logic.js');
  const docs = new Map(); let t = Date.parse('2026-12-20T10:00:00Z');
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bob' };
  e.call(A, 'hello'); e.call(B, 'hello');
  const date = dayId(t);
  e.call(A, 'dailyStart'); e.call(B, 'dailyStart');
  const w = docs.get('secrets/daily_' + date).word, other = ANS.find(x => x !== w);
  t += 5000; e.call(A, 'dailyGuess', { word: other });
  // herladen: zelfde poging terug
  const st = e.call(A, 'dailyState'); assert.equal(st.live.guesses.length, 1);
  t += 5000; const ra = e.call(A, 'dailyGuess', { word: w });
  assert.equal(ra.solved, true); assert.equal(ra.n, 2); assert.equal(ra.word, w);
  t += 1000; const rb = e.call(B, 'dailyGuess', { word: w });
  assert.equal(rb.n, 1);
  assert.throws(() => e.call(A, 'dailyStart'), /al/);
  const list = Object.entries(docs.get('daily/' + date).results).map(([u, r]) => ({ u, ...r })).sort(dailyOrder);
  assert.deepEqual(list.map(x => x.u), ['b', 'a']);
  // opgeven telt als niet geraden, achteraan
  t = Date.parse('2026-12-21T10:00:00Z'); e.call(A, 'dailyStart'); assert.equal(e.call(A, 'dailyQuit').solved, false);
});

test('achievements: levels, uitlichten en met terugwerkende kracht', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const { showcase } = await import('../public/js/game/logic.js');
  const docs = new Map(); let t = Date.parse('2026-12-20T12:00:00Z');
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' };
  e.call(A, 'hello');
  for (let i = 0; i < 3; i++) { t += 60_000; const s = e.call(A, 'soloStart'); t += 3000; e.call(A, 'soloGuess', { id: s.id, word: docs.get('secrets/' + s.id).word }); }
  const pa = docs.get('players/a');
  assert.equal(pa.ac.ace, 3); assert.equal(pa.al.ace, 3); assert.equal(pa.al.solostreak, 1); assert.equal(pa.ac.greens, 15);
  assert.deepEqual(e.call(A, 'setShowcase', { ids: ['ace', 'wins', 'solos'] }).show, ['ace', 'solos']); // zonder level telt niet
  assert.deepEqual(showcase(docs.get('players/a')), ['ace', 'solos']);
  assert.throws(() => e.call(A, 'setShowcase', { ids: ['a', 'b', 'c', 'd'] }));
  const { achievementsBackfill } = await import('../server/migrations.js');
  docs.set('players/a', { ...docs.get('players/a'), ac: {}, al: {}, ach: { first: 1 } });
  achievementsBackfill({ get: store.get, put: store.put, entries: store.entries });
  const pb = docs.get('players/a');
  assert.equal(pb.ac.ace, 3); assert.equal(pb.al.ace, 3); assert.equal(pb.ach, undefined);
});

test('anti-cheat: analyse, admin-rapport, time-out en ban', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = Date.parse('2026-12-20T12:00:00Z');
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate', 'chewy', 'cheek', 'chest'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bob' };
  e.call(A, 'hello'); e.call(B, 'hello');
  docs.set('secrets/admins', { uids: ['a'] });
  assert.ok(e.call(A, 'hello').admin); assert.equal(e.call(B, 'hello').admin, undefined);
  const s = e.call(B, 'soloStart'), w = docs.get('secrets/' + s.id).word;
  for (const g of ANS.filter(x => x !== w).slice(0, 2)) { t += 4000; e.call(B, 'soloGuess', { id: s.id, word: g, aw: 2500 }); }
  t += 4000; e.call(B, 'soloGuess', { id: s.id, word: w });
  e.tick();
  const ana = docs.get('secrets/ana_b'); assert.equal(Object.keys(ana.g).length, 1);
  assert.throws(() => e.call(B, 'adminReport'), /toegang/);
  const rep = e.call(A, 'adminReport'); assert.equal(rep.list[0].uid, 'b'); assert.equal(rep.pending, 0);
  e.call(A, 'adminAction', { target: 'b', kind: 'timeout', hours: 1, reason: 'test' });
  assert.throws(() => e.call(B, 'soloStart'), /geschorst/); assert.equal(e.call(B, 'hello').ban.reason, 'test');
  t += 3600_001; e.call(B, 'soloStart'); // time-out voorbij
  e.call(A, 'adminAction', { target: 'b', kind: 'ban' }); assert.equal(docs.get('players/b').banned, true);
  assert.throws(() => e.call(B, 'queue'), /geschorst/);
  e.call(A, 'adminAction', { target: 'b', kind: 'unban' }); assert.equal(docs.get('players/b').banned, undefined);
  assert.throws(() => e.call(B, 'adminAction', { target: 'a', kind: 'ban' }), /toegang/);
});

test('geschiedenis: 50 duels en 50 solo\'s apart, duels terugzetten uit matches/', async () => {
  const { trimHistory } = await import('../public/js/game/logic.js');
  const { restoreDuelHistory } = await import('../server/migrations.js');
  const solos = Array.from({ length: 60 }, (_, i) => ({ t: 1000 + i, k: 's', id: 's' + i, me: {} }));
  const duels = Array.from({ length: 55 }, (_, i) => ({ t: 500 + i, k: 'r', id: 'm' + i, me: {} }));
  const kept = trimHistory([...solos, ...duels].sort((a, b) => b.t - a.t));
  assert.equal(kept.filter(g => g.k === 's').length, 50);
  assert.equal(kept.filter(g => g.k !== 's').length, 50);
  // store: speler a met enkel solo's in de geschiedenis, 3 duels in matches/
  const docs = new Map([['players/a', { name: 'A' }], ['players/b', { name: 'B' }],
    ['history/a', { games: solos.slice(0, 50).reverse().sort((x, y) => y.t - x.t), elo: [[99, 600], [100, 616], [200, 600]], solo: [] }]]);
  docs.set('matches/m1', { status: 'done', mode: 'ranked', players: ['a', 'b'], res: { a: 1500, b: 0 }, word: 'crane', doneAt: 100, delta: { a: 99, b: -16 } });
  docs.set('matches/m1/p/a', { rows: ['ggggg'], solved: true, ms: 9000 });
  docs.set('matches/m2', { status: 'done', mode: 'private', players: ['b', 'a'], res: { a: 0, b: 1200 }, word: 'slate', doneAt: 150 });
  docs.set('matches/m3', { status: 'done', mode: 'ranked', players: ['a', 'b'], res: { a: 0, b: 1300 }, word: 'pride', doneAt: 200 });
  const st = { get: k => docs.get(k), put: (k, v) => docs.set(k, v), entries: () => [...docs.entries()] };
  const r = restoreDuelHistory(st);
  const h = docs.get('history/a');
  assert.equal(h.games.filter(g => g.k === 's').length, 50);
  assert.deepEqual(h.games.filter(g => g.k !== 's').map(g => g.id), ['m3', 'm2', 'm1']);
  const m1 = h.games.find(g => g.id === 'm1');
  assert.equal(m1.e, 616); assert.equal(m1.d, 16); assert.equal(m1.on, 'B'); assert.equal(m1.me.s, true);
  assert.equal(h.games.find(g => g.id === 'm3').d, -16);
  assert.equal(r.after.a.restored, 3);
  // tweede keer: niets meer te doen
  assert.equal(restoreDuelHistory(st).after.a, undefined);
});

test('seizoenswissel: overzicht met eindstand, badges en top 5, één keer', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = Date.UTC(2026, 11, 20, 12);
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: i => 600 + i * 100 }, now: () => t });
  const us = ['a', 'b', 'c', 'd', 'e', 'f', 'x'].map((u, i) => ({ uid: u, name: 'P' + u }));
  for (const u of us) e.call(u, 'hello');
  e.tick();
  us.forEach((u, i) => docs.set('players/' + u.uid, { ...docs.get('players/' + u.uid), elo: 700 + i * 10, seasonGames: u.uid === 'x' ? 0 : 3, solo: 650, seasonSoloGames: u.uid === 'a' ? 2 : 0 }));
  t = Date.UTC(2027, 0, 1, 12); e.tick();
  const f = docs.get('players/f'), a = docs.get('players/a'), x = docs.get('players/x');
  assert.equal(f.recap.s, '2026-12');
  assert.deepEqual([f.recap.elo.r, f.recap.elo.rank, f.recap.elo.of, f.recap.elo.n], [750, 1, 6, 3]);
  assert.equal(f.recap.solo, null);
  assert.deepEqual(f.recap.badges, [{ s: '2026-12', m: 'elo', p: 1 }]);
  assert.deepEqual(f.recap.top5.elo.map(z => z.uid), ['f', 'e', 'd', 'c', 'b']);
  assert.equal(a.recap.elo.rank, 6); assert.equal(a.recap.solo.rank, 1);
  assert.equal(x.recap, undefined);
  assert.equal(f.elo, 600); assert.equal(f.prevElo, 750);
  e.call(us[5], 'seenRecap');
  assert.equal(docs.get('players/f').recap, undefined);
});

test('admin: proefrun seizoenseinde verandert niets', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(); let t = Date.UTC(2026, 11, 20, 12);
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: i => 600 + i * 100 }, now: () => t });
  const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bob' };
  e.call(A, 'hello'); e.call(B, 'hello'); e.tick();
  docs.set('secrets/admins', { uids: ['a'] });
  docs.set('players/b', { ...docs.get('players/b'), elo: 800, seasonGames: 4 });
  const before = JSON.stringify([...docs]);
  assert.throws(() => e.call(B, 'adminSeasonPreview'));
  const r = e.call(A, 'adminSeasonPreview');
  assert.equal(JSON.stringify([...docs]), before);
  assert.equal(r.top5.elo[0].uid, 'b');
  const b = r.players.find(x => x.uid === 'b');
  assert.deepEqual([b.elo, b.prevElo, b.recap.elo.rank, b.recap.badges[0].p], [800, 800, 1, 1]);
});

test('anti-cheat: vaste opening (abeng → scout) telt niet mee', async () => {
  const { playerReport, routines, population } = await import('../public/js/game/anticheat.js');
  const mk = (id, g2, eff2) => ({ t: id, k: 's', id: 's' + id, n: 4, solved: true, b: { g: ['abeng', g2, 'x' + id + 'xxx', 'yyyyy'], p: ['0000' + id, '00000', '00000', '22222'] },
    a: [{ i: 1, N: 300, eff: eff2, dt: 9000 }, { i: 2, N: 20, eff: 0.6, dt: 9000 }, { i: 3, N: 3, eff: 0.7, dt: 9000 }] });
  const games = [mk(1, 'scout', 0.99), mk(2, 'scout', 0.99), mk(3, 'scout', 0.99), mk(4, 'other', 0.5)];
  assert.deepEqual([...routines(games.map(g => g.b))], ['abeng,scout']);
  const r = playerReport(games, population([]));
  assert.equal(r.n, 9); // 3 × scout eruit
  const top = r.games.find(g => g.id === 's1');
  assert.equal(top.a.find(x => x.i === 1).r, 1);
  assert.equal(top.eff, 65);
  // zelfde woord, maar telkens na dezelfde kleuren: kan ook een solver zijn, dus geen vaste opening
  const same = games.map(g => ({ ...g, b: { ...g.b, p: ['00000', ...g.b.p.slice(1)] } }));
  assert.equal(routines(same.map(g => g.b)).size, 0);
});

test('anti-cheat: snel typen telt niet als plakken, een script wel', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const run = tt => {
    const docs = new Map(); let t = Date.parse('2026-12-20T12:00:00Z');
    const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
    const ANS = ['crane', 'ghost', 'plumb', 'brick', 'slate', 'fight'];
    const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
    const A = { uid: 'a', name: 'Anna' }, B = { uid: 'b', name: 'Bob' };
    e.call(A, 'hello'); e.call(B, 'hello');
    docs.set('matches/m', { status: 'live', mode: 'private', players: ['a', 'b'], liveAt: t, createdAt: t });
    docs.set('secrets/m', { word: 'fight' });
    docs.set('matches/m/p/a', { start: t, rows: [], ts: [], n: 0, done: false });
    ANS.slice(0, 4).forEach((word, n) => {
      t += 5000; e.call(A, 'guess', { mid: 'm', word, aw: 0, tt });
      // de laatste live-update van deze rij komt pas na de gok aan
      assert.equal(e.call(A, 'typing', { mid: 'm', cur: word, n }).ok, false);
      assert.equal(docs.get('matches/m/live/a').cur, '');
      assert.equal(e.call(A, 'typing', { mid: 'm', cur: 'gh', n: n + 1 }).ok, true);
    });
    return docs.get('matches/m/live/a').fast || 0;
  };
  assert.equal(run(240), 0);  // 60 ms per letter: heel snel, maar menselijk
  assert.equal(run(null), 0); // gsm (swipen) of een oude open pagina
  assert.equal(run(0), 4);    // script
});

test('anti-cheat: reeks- en inhaalbonus tellen niet mee als ELO-sprong', async () => {
  const { createEngine } = await import('../public/js/game/engine.js');
  const docs = new Map(), t = Date.parse('2026-12-20T12:00:00Z');
  const store = { get: p => docs.get(p) ?? null, put: (p, d) => (d == null ? docs.delete(p) : docs.set(p, structuredClone(d))), entries: () => [...docs] };
  const ANS = ['crane', 'ghost', 'slate'];
  const e = createEngine({ store, words: { VALID: new Set(ANS), ANS, wordRating: () => 700 }, now: () => t });
  docs.set('history/a', { games: [{ t, k: 'r', id: 'm', w: 'ghost', d: 40, b: 5, sb: 20, me: { g: ['crane', 'ghost'], p: ['00000', '22222'], ts: [1000, 9000], s: true, j: 2 } }] });
  e.tick();
  const g = docs.get('secrets/ana_a').g['r:m'];
  assert.equal(g.d, 15);
  assert.equal(g.j, undefined); // de oude, onbetrouwbare telling telt niet meer
});
