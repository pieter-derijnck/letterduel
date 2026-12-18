/**
 * Opslag: alles in het geheugen, met periodiek een kopie op een blijvende plek.
 *
 * Twee manieren om te bewaren:
 *  - JSON-bestand (standaard): `DATA_FILE`, prima op je eigen pc of een VPS.
 *  - Supabase (gratis Postgres): zet `SUPABASE_URL` en `SUPABASE_KEY` (de
 *    secret / service_role key). Nodig op hosts zonder blijvende schijf, zoals
 *    het gratis plan van Render: daar is een bestand na elke herstart weg.
 *    De tabel maak je één keer aan met server/supabase.sql.
 *
 * De rest van de server gebruikt alleen de functies die hier geëxporteerd
 * worden en wacht bij het opstarten op `await store.ready`.
 */
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file, env = process.env) {
  const state = { docs: {}, users: {}, sessions: {} };
  const backend = env.SUPABASE_URL && env.SUPABASE_KEY
    ? supabaseBackend(env.SUPABASE_URL, env.SUPABASE_KEY, env.SUPABASE_TABLE || 'letterduel_kv')
    : fileBackend(file);

  const ready = backend.load(state);
  // Sleutels die deze server zelf veranderde: die neemt reload() niet over.
  const touched = new Set();
  const touch = (kind, id) => touched.add(kind + ':' + id);

  return {
    ready,
    describe: backend.describe,
    flush: () => backend.flush(state),
    /**
     * Opnieuw inlezen van de blijvende opslag. Nodig bij een deploy op Render: de
     * nieuwe server laadt de data bij het opstarten, maar de oude server speelt nog
     * even verder. Wat de oude daarna schreef, halen we hiermee op. Alleen sleutels
     * die deze server zelf niet aanraakte worden overgenomen.
     */
    async reload() {
      const fresh = { docs: {}, users: {}, sessions: {} };
      await backend.load(fresh);
      let n = 0;
      for (const kind of ['docs', 'users', 'sessions']) {
        for (const k of Object.keys(state[kind])) if (!(k in fresh[kind]) && !touched.has(kind + ':' + k)) { delete state[kind][k]; n++; }
        for (const [k, v] of Object.entries(fresh[kind])) {
          if (touched.has(kind + ':' + k)) continue;
          if (JSON.stringify(state[kind][k]) !== JSON.stringify(v)) { state[kind][k] = v; n++; }
        }
      }
      return n;
    },
    // documenten
    getDoc: p => state.docs[p] ?? null,
    putDoc(p, data) { touch('docs', p); if (data == null) delete state.docs[p]; else state.docs[p] = data; backend.changed('docs', p, data); },
    entries: () => Object.entries(state.docs),
    // accounts
    getUser: nameL => state.users[nameL] ?? null,
    putUser(nameL, u) { touch('users', nameL); state.users[nameL] = u; backend.changed('users', nameL, u); },
    // sessies (login-tokens)
    getSession: t => state.sessions[t] ?? null,
    putSession(t, s) { touch('sessions', t); if (s == null) delete state.sessions[t]; else state.sessions[t] = s; backend.changed('sessions', t, s); },
    pruneSessions(maxAgeMs) {
      const now = Date.now();
      for (const [t, s] of Object.entries(state.sessions)) {
        if (now - s.created > maxAgeMs) { touch('sessions', t); delete state.sessions[t]; backend.changed('sessions', t, null); }
      }
    },
  };
}

/* ---------- JSON-bestand ---------- */
function fileBackend(file) {
  let timer = null;
  let current = null;
  function flush(state = current) {
    clearTimeout(timer);
    if (!state) return Promise.resolve();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file); // atomisch vervangen
    return Promise.resolve();
  }
  return {
    describe: file,
    async load(state) {
      current ??= state; // alleen de echte staat wegschrijven, niet een verse kopie van reload()
      if (fs.existsSync(file)) { const d = JSON.parse(fs.readFileSync(file, 'utf8')); for (const k of ['docs', 'users', 'sessions']) Object.assign(state[k], d[k] || {}); }
    },
    changed() { clearTimeout(timer); timer = setTimeout(flush, 500); },
    flush,
  };
}

/* ---------- Supabase (PostgREST), zonder dependencies ---------- */
// Elke speler, elk document en elke sessie is één rij {k, v} in de tabel.
const PREFIX = { docs: 'd:', users: 'u:', sessions: 's:' };

function supabaseBackend(baseUrl, key, table) {
  const api = `${baseUrl.replace(/\/+$/, '')}/rest/v1/${encodeURIComponent(table)}`;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // oude JWT-sleutels

  const dirty = new Map();   // k -> v (null = verwijderen)
  let timer = null;
  let running = null;        // lopende flush
  let failures = 0;

  async function call(url, init) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...init, headers: { ...headers, ...init.headers } });
    if (!res.ok) throw new Error(`Supabase ${init.method || 'GET'} ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res;
  }

  async function writeOnce() {
    if (!dirty.size) return;
    const batch = [...dirty];
    dirty.clear();
    const upserts = batch.filter(([, v]) => v != null).map(([k, v]) => ({ k, v }));
    const deletes = batch.filter(([, v]) => v == null).map(([k]) => k);
    try {
      for (let i = 0; i < upserts.length; i += 500) {
        await call(`${api}?on_conflict=k`, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(upserts.slice(i, i + 500)),
        });
      }
      for (let i = 0; i < deletes.length; i += 100) {
        const list = deletes.slice(i, i + 100).map(k => `"${k.replace(/["\\]/g, '\\$&')}"`).join(',');
        await call(`${api}?k=in.(${encodeURIComponent(list)})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      }
      failures = 0;
    } catch (e) {
      // niets kwijtraken: wat mislukte opnieuw proberen, nieuwere wijzigingen gaan voor
      for (const [k, v] of batch) if (!dirty.has(k)) dirty.set(k, v);
      failures++;
      throw e;
    }
  }

  function flush() {
    clearTimeout(timer);
    if (running) return running.then(() => (dirty.size ? flush() : undefined));
    running = writeOnce()
      .catch(e => {
        console.error(e.message);
        schedule(Math.min(60000, 1000 * 2 ** failures));
      })
      .finally(() => { running = null; });
    return running;
  }
  function schedule(ms = 1000) { clearTimeout(timer); timer = setTimeout(flush, ms); }

  return {
    describe: `Supabase-tabel ${table}`,
    async load(state) {
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const res = await call(`${api}?select=k,v&order=k`, {
          headers: { Range: `${from}-${from + pageSize - 1}`, 'Range-Unit': 'items' },
        });
        const rows = await res.json();
        for (const { k, v } of rows) {
          const kind = Object.keys(PREFIX).find(x => k.startsWith(PREFIX[x]));
          if (kind) state[kind][k.slice(PREFIX[kind].length)] = v;
        }
        if (rows.length < pageSize) break;
      }
    },
    changed(kind, id, value) { dirty.set(PREFIX[kind] + id, value ?? null); schedule(); },
    flush,
  };
}
