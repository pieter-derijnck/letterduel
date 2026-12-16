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
  assert.equal(docs.get('players/a').elo, 1016);
  assert.ok(docs.get('players/a').ptsSum > 2000);
  assert.equal(docs.get('players/a').guessSum, 1);
  // geschiedenis: bord, tijden en ELO-verloop, alleen zelf leesbaar
  const ha = docs.get('history/a');
  assert.equal(ha.games.length, 1);
  assert.deepEqual(ha.games[0].me.g, [word]); assert.deepEqual(ha.games[0].me.ts, [10_000]);
  assert.equal(ha.games[0].on, 'Bert'); assert.equal(ha.games[0].d, 16);
  assert.deepEqual(ha.elo.map(x => x[1]), [1000, 1016]);
  assert.equal(docs.get('players/a').eloPeak, 1016); assert.equal(docs.get('players/a').bestMs, 10_000);
  assert.equal(docs.get('players/b').eloPeak, 1000);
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
  const { createEngine, HIST_GAMES } = await import('../public/js/game/engine.js');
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
  assert.ok(docs.get('players/a').solo < 1000);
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
