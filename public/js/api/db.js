/**
 * Kleine Firestore-achtige database-API bovenop een "driver".
 * De game praat alleen met deze API; de driver bepaalt waar de data echt staat:
 *   - local.js  : localStorage in de browser (voor Live Server / offline testen)
 *   - remote.js : de Node-server in /server (REST + Server-Sent Events)
 *
 * Een driver implementeert:
 *   get(path) -> data|null
 *   set(path, data) / update(path, partial) / delete(path)
 *   add(collection, data) -> id
 *   query({collection, where, orderBy, limit}) -> [{id, data}]
 *   acquire(path, ttlMs) -> boolean      (korte lease/lock, voor matchmaking)
 *   release(path)
 *   subscribe(fn(changedPath))  -> unsubscribe     ('*' = alles opnieuw laden)
 */
import { parentOf, idOf, newId } from './query.js';

const docSnap = (path, data) => ({
  id: idOf(path),
  exists: data != null,
  data: () => (data == null ? undefined : structuredClone(data)),
  metadata: { fromCache: false },
});
const querySnap = rows => ({
  docs: rows.map(r => ({ id: r.id, exists: true, data: () => structuredClone(r.data) })),
  size: rows.length,
  empty: rows.length === 0,
});

/** Roept `load` opnieuw aan zodra een relevant pad wijzigt (gebundeld per tick). */
function live(driver, isRelevant, load, onNext, onError) {
  let alive = true, pending = false;
  const run = async () => {
    pending = false;
    try { const v = await load(); if (alive) onNext(v); }
    catch (e) { if (alive && onError) onError(e); }
  };
  const schedule = () => { if (!pending) { pending = true; setTimeout(run, 0); } };
  const unsub = driver.subscribe(p => { if (p === '*' || isRelevant(p)) schedule(); });
  schedule();
  return () => { alive = false; unsub(); };
}

export function createDb(driver) {
  function doc(path) {
    return {
      id: idOf(path),
      path,
      async get() { return docSnap(path, await driver.get(path)); },
      set: data => driver.set(path, data),
      update: data => driver.update(path, data),
      delete: () => driver.delete(path),
      /** Lease voor korte kritieke secties (bv. de ranked-lobby). */
      async acquire({ ttlMs = 5000 } = {}) { return { acquired: await driver.acquire(path, ttlMs) }; },
      release: () => driver.release(path),
      onSnapshot(next, error) {
        return live(driver, p => p === path, async () => docSnap(path, await driver.get(path)), next, error);
      },
      collection: name => collection(path + '/' + name),
    };
  }

  function query(col, q) {
    const run = async () => querySnap(await driver.query({ collection: col, ...q }));
    return {
      where: (f, op, v) => query(col, { ...q, where: [...(q.where || []), [f, op, v]] }),
      orderBy: (f, dir = 'asc') => query(col, { ...q, orderBy: [f, dir] }),
      limit: n => query(col, { ...q, limit: n }),
      get: run,
      onSnapshot: (next, error) => live(driver, p => parentOf(p) === col, run, next, error),
    };
  }

  function collection(path) {
    return {
      ...query(path, {}),
      path,
      doc: id => doc(path + '/' + (id || newId())),
      async add(data) { const id = await driver.add(path, data); return doc(path + '/' + id); },
    };
  }

  return { doc, collection };
}
