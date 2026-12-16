/**
 * Eenmalige aanpassingen aan de data. Elke migratie draait één keer: de id's die
 * klaar zijn staan in secrets/migrations (niet leesbaar voor spelers), samen met
 * een back-up van wat er veranderd is, zodat het terug te zetten is.
 */
import { START_RATING } from '../public/js/game/logic.js';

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
];

export function runMigrations(store) {
  const doc = store.get('secrets/migrations') || { done: [], log: {} };
  let changed = false;
  for (const m of MIGRATIONS) {
    if (doc.done.includes(m.id)) continue;
    const result = m.run(store);
    console.log(`migratie ${m.id}:`, JSON.stringify(result.removed || result.skipped || 'ok'), result.after ? JSON.stringify(result.after) : '');
    doc.done.push(m.id);
    doc.log[m.id] = { at: new Date().toISOString(), ...result };
    changed = true;
  }
  if (changed) store.put('secrets/migrations', doc);
}
