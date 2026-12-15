/**
 * Schrijfregels: wie mag welk document aanmaken, wijzigen of verwijderen.
 * Gedeeld door de server (echte beveiliging) en de lokale mock (zodat je
 * fouten al in de preview ziet). Lezen mag iedere ingelogde speler.
 *
 * @param {object} a
 * @param {string} a.uid      ingelogde speler
 * @param {string} a.path     documentpad
 * @param {object|null} a.before  huidige data (null = bestaat nog niet)
 * @param {object|null} a.after   nieuwe data (null = verwijderen)
 * @param {(path:string)=>object|null} a.getDoc  synchroon een ander document lezen
 * @returns {true|string} true, of een reden waarom het niet mag
 */
export function canWrite({ uid, path, before, after, getDoc }) {
  if (!uid) return 'niet ingelogd';
  const s = path.split('/');
  const isPlayerIn = d => !!d && Array.isArray(d.players) && d.players.includes(uid);

  // players/{uid}: alleen je eigen profiel
  if (s[0] === 'players' && s.length === 2) {
    if (s[1] !== uid) return 'alleen je eigen profiel';
    if (after && typeof after.name !== 'string') return 'naam ontbreekt';
    return true;
  }
  // lobby/ranked: gedeelde wachtrij voor ranked
  if (s[0] === 'lobby' && s.length === 2 && s[1] === 'ranked') return true;

  // matches/{id}: alleen deelnemers; spelers mogen niet veranderen
  if (s[0] === 'matches' && s.length === 2) {
    if (!before) return isPlayerIn(after) && after.players.length === 2 ? true : 'je moet zelf meespelen';
    if (!isPlayerIn(before)) return 'geen deelnemer';
    if (after && JSON.stringify(after.players) !== JSON.stringify(before.players)) return 'spelers liggen vast';
    return true;
  }
  // matches/{id}/p/{uid}: je eigen voortgang in een duel
  if (s[0] === 'matches' && s.length === 4 && s[2] === 'p') {
    if (s[3] !== uid) return 'alleen je eigen voortgang';
    return isPlayerIn(getDoc('matches/' + s[1])) ? true : 'geen deelnemer';
  }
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
