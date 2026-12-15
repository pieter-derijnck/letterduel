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

test('regels: alleen je eigen profiel', () => {
  const getDoc = () => null;
  assert.equal(canWrite({ uid: 'a', path: 'players/a', before: null, after: { name: 'A' }, getDoc }), true);
  assert.notEqual(canWrite({ uid: 'a', path: 'players/b', before: null, after: { name: 'B' }, getDoc }), true);
});

test('regels: voortgang alleen in je eigen duel', () => {
  const getDoc = p => (p === 'matches/m1' ? { players: ['a', 'b'] } : null);
  assert.equal(canWrite({ uid: 'a', path: 'matches/m1/p/a', before: null, after: {}, getDoc }), true);
  assert.notEqual(canWrite({ uid: 'c', path: 'matches/m1/p/c', before: null, after: {}, getDoc }), true);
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
