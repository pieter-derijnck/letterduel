/**
 * Schrijfregels: wat mag een speler rechtstreeks in de database schrijven?
 * Bijna niets: alles rond het spel gaat via de spelmotor (/api/game). Alleen
 * vriendschapsverzoeken schrijft de speler zelf. Gedeeld door de server
 * (echte beveiliging) en de lokale mock.
 *
 * @param {object} a
 * @param {string} a.uid      ingelogde speler
 * @param {string} a.path     documentpad
 * @param {object|null} a.before  huidige data (null = bestaat nog niet)
 * @param {object|null} a.after   nieuwe data (null = verwijderen)
 * @param {(path:string)=>object|null} a.getDoc  synchroon een ander document lezen
 * @returns {true|string} true, of een reden waarom het niet mag
 */
export function canWrite({ uid, path, before, after }) {
  if (!uid) return 'niet ingelogd';
  const s = path.split('/');

  // Spelers, wachtrij, duels, solo-potjes en geheimen: alleen de spelmotor
  // (js/game/engine.js) schrijft die, via /api/game. Zo kan niemand zijn ELO
  // aanpassen of het woord van een duel lezen.
  if (/^(players|lobby|matches|solos|secrets|history)$/.test(s[0])) return 'alleen via de spelmotor';

  // requests/{id}: vriendschapsverzoeken
  if (s[0] === 'requests' && s.length === 2) {
    if (!before) return after && after.from === uid && typeof after.to === 'string' && after.to !== uid ? true : 'ongeldig verzoek';
    if (before.from !== uid && before.to !== uid) return 'niet jouw verzoek';
    if (after && (after.from !== before.from || after.to !== before.to)) return 'van/naar liggen vast';
    if (after && after.status === 'accepted' && before.to !== uid) return 'alleen de ontvanger accepteert';
    return true;
  }
  return 'onbekend pad';
}

/**
 * Leesregels. Alles is leesbaar voor ingelogde spelers, behalve de live letters
 * van een duel (matches/{id}/live/{uid}): die ziet de tegenstander pas als hij
 * zelf klaar is met raden (meekijken zonder vals spelen).
 * @returns {true|string}
 */
export function canRead({ uid, path, getDoc }) {
  if (!uid) return 'niet ingelogd';
  const s = path.split('/');
  if (s[0] === 'secrets') return 'geheim';
  if (s[0] === 'history') return s[1] === uid && s.length === 2 ? true : 'alleen je eigen geschiedenis';
  if (s[0] === 'matches' && s.length >= 3 && s[2] === 'live') {
    if (s.length === 3) return 'niet per collectie';
    if (s[3] === uid) return true;
    const m = getDoc('matches/' + s[1]);
    if (!m || !Array.isArray(m.players) || !m.players.includes(uid)) return 'geen deelnemer';
    return getDoc(`matches/${s[1]}/p/${uid}`)?.done ? true : 'pas meekijken als je zelf klaar bent';
  }
  return true;
}
