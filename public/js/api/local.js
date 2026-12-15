/**
 * Lokale backend: alles staat in localStorage van je browser.
 * Bedoeld voor de preview met VS Code Live Server, zonder server.
 *
 * Multiplayer testen: open het spel in twee tabbladen en log in met twee
 * verschillende namen. Tabbladen zien elkaars wijzigingen via het
 * `storage`-event, dus je kan een ranked duel tegen jezelf spelen.
 * (De login hoort bij het tabblad: sessionStorage.)
 */
import { runQuery, newId } from './query.js';
import { canWrite, canRead } from './rules.js';

const PREFIX = 'ld:doc:';
const SESSION_KEY = 'ld:local-user';
const listeners = new Set();
let uid = null;

const read = path => { const v = localStorage.getItem(PREFIX + path); return v == null ? null : JSON.parse(v); };
const notify = path => listeners.forEach(fn => fn(path));
addEventListener('storage', e => { if (e.key == null) notify('*'); else if (e.key.startsWith(PREFIX)) notify(e.key.slice(PREFIX.length)); });

function write(path, after) {
  const before = read(path);
  const ok = canWrite({ uid, path, before, after, getDoc: read });
  if (ok !== true) throw Object.assign(new Error(ok), { code: 'permission_denied' });
  if (after == null) localStorage.removeItem(PREFIX + path);
  else localStorage.setItem(PREFIX + path, JSON.stringify(after));
  notify(path);
}

function* entries() {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(PREFIX)) yield [k.slice(PREFIX.length), JSON.parse(localStorage.getItem(k))];
  }
}

/** Atomisch over tabbladen heen dankzij de Web Locks API. */
const critical = (name, fn) => navigator.locks ? navigator.locks.request('ld:' + name, fn) : fn();

export const driver = {
  async get(path) {
    const ok = canRead({ uid, path, getDoc: read });
    if (ok !== true) throw Object.assign(new Error(ok), { code: 'permission_denied' });
    return read(path);
  },
  async set(path, data) { write(path, data); },
  async update(path, data) {
    const cur = read(path);
    if (!cur) throw Object.assign(new Error('document bestaat niet'), { code: 'not_found' });
    write(path, { ...cur, ...data });
  },
  async delete(path) { write(path, null); },
  async add(col, data) { const id = newId(); write(col + '/' + id, data); return id; },
  async query(q) { return runQuery(entries(), q).filter(r => canRead({ uid, path: q.collection + '/' + r.id, getDoc: read }) === true); },
  async acquire(path, ttlMs) {
    return critical('lease:' + path, () => {
      const k = 'ld:lease:' + path, now = Date.now();
      const l = JSON.parse(localStorage.getItem(k) || 'null');
      if (l && l.holder !== uid && l.until > now) return false;
      localStorage.setItem(k, JSON.stringify({ holder: uid, until: now + ttlMs }));
      return true;
    });
  },
  async release(path) {
    const k = 'ld:lease:' + path, l = JSON.parse(localStorage.getItem(k) || 'null');
    if (l && l.holder === uid) localStorage.removeItem(k);
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

const idForName = name => 'local_' + name.toLowerCase();

export const auth = {
  mode: 'local',
  needsPassword: false,
  async current() {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    uid = s?.uid || null;
    return s;
  },
  async login({ name }) {
    const user = { uid: idForName(name), name };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    uid = user.uid;
    return user;
  },
  register(args) { return this.login(args); },
  async logout() { sessionStorage.removeItem(SESSION_KEY); uid = null; },
};

/** Handig in de console: wis alle lokale testdata. */
export function resetLocalData() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('ld:')) localStorage.removeItem(k);
  notify('*');
}
