/**
 * Simpele opslag: alles in het geheugen, met periodiek een JSON-bestand op schijf.
 * Prima voor een paar honderd spelers. Wil je later een echte database
 * (SQLite, Postgres, MongoDB...), vervang dan alleen dit bestand: de rest van
 * de server gebruikt enkel de functies die hier geëxporteerd worden.
 */
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file) {
  const state = { docs: {}, users: {}, sessions: {} };
  if (fs.existsSync(file)) Object.assign(state, JSON.parse(fs.readFileSync(file, 'utf8')));

  let timer = null;
  function save() {
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
  }
  function flush() {
    clearTimeout(timer);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file); // atomisch vervangen
  }

  return {
    flush,
    // documenten
    getDoc: p => state.docs[p] ?? null,
    putDoc(p, data) { if (data == null) delete state.docs[p]; else state.docs[p] = data; save(); },
    entries: () => Object.entries(state.docs),
    // accounts
    getUser: nameL => state.users[nameL] ?? null,
    putUser(nameL, u) { state.users[nameL] = u; save(); },
    // sessies (login-tokens)
    getSession: t => state.sessions[t] ?? null,
    putSession(t, s) { if (s == null) delete state.sessions[t]; else state.sessions[t] = s; save(); },
    pruneSessions(maxAgeMs) {
      const now = Date.now();
      for (const [t, s] of Object.entries(state.sessions)) if (now - s.created > maxAgeMs) delete state.sessions[t];
      save();
    },
  };
}
