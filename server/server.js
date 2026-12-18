/**
 * Letterduel-server: serveert de front-end uit /public én de API.
 * Geen dependencies nodig, alleen Node.js 18 of nieuwer.
 *
 *   npm start                 -> http://localhost:3000
 *   PORT=8080 npm start       -> andere poort
 *   DATA_FILE=/pad/db.json    -> waar de data bewaard wordt
 *
 * API (JSON):
 *   GET  /api/health
 *   POST /api/auth/register  {name, password}  -> {token, user}
 *   POST /api/auth/login     {name, password}  -> {token, user}
 *   GET  /api/config                          -> {googleClientId}
 *   POST /api/auth/google    {credential, name?} -> {token, user} of {needName, suggestion}
 *   POST /api/auth/logout
 *   GET  /api/auth/me                          -> {uid, name}
 *   GET  /api/doc?path=players/u_1             -> {data}
 *   POST /api/doc   {op:'set'|'update'|'delete', path, data}
 *   POST /api/add   {collection, data}         -> {id}
 *   POST /api/query {collection, where, orderBy, limit} -> {rows}
 *   POST /api/lease {op:'acquire'|'release', path, ttlMs} -> {acquired}
 *   GET  /api/events?token=...                 -> Server-Sent Events {path}
 * Alles behalve health/register/login vereist  Authorization: Bearer <token>.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createStore } from './store.js';
import { runMigrations } from './migrations.js';
import { runQuery, isDocPath, isCollectionPath, newId } from '../public/js/api/query.js';
import { canWrite, canRead } from '../public/js/api/rules.js';
import { createEngine, GameError } from '../public/js/game/engine.js';
import { parseWords } from '../public/js/game/words.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_FILE = process.env.DATA_FILE || path.join(ROOT, 'server', 'data', 'db.json');
const SESSION_MAX_AGE = 30 * 24 * 3600 * 1000;
const MAX_BODY = 100 * 1024;

const store = createStore(DATA_FILE);
await store.ready;                 // data inladen (bestand of Supabase) vóór we verzoeken aannemen
store.pruneSessions(SESSION_MAX_AGE);
const streams = new Set();         // open SSE-verbindingen

/* ---------- spelmotor: de server is scheidsrechter ---------- */
const words = parseWords(JSON.parse(fs.readFileSync(path.join(PUBLIC, 'data', 'words.json'), 'utf8')));
const changed = new Set();
// alle schrijfacties gaan via store.putDoc, dus ze worden ook bewaard (bestand of Supabase)
const engineStore = { get: store.getDoc, put: (p, d) => { store.putDoc(p, d); changed.add(p); }, entries: store.entries };
const engine = createEngine({ words, store: engineStore });
function flushChanges() { for (const p of changed) broadcast(p); changed.clear(); }

/*
 * Overname bij een deploy: deze server neemt pas het werk over bij het eerste echte
 * verzoek (geen /api/health). Dan leest hij de data opnieuw in, zodat alles wat de
 * vorige server intussen schreef mee is, en pas dan loopt de spelklok (tick).
 * Een paar keer kort daarna nog eens, voor de laatste schrijfacties van de oude server.
 */
let active = null;
function activate() {
  return active ??= (async () => {
    try { const n = await store.reload(); if (n) console.log(`overname: ${n} gewijzigde sleutels ingelezen`); }
    catch (e) { console.error('overname: opnieuw inlezen mislukt:', e.message); }
    try { runMigrations({ get: engineStore.get, put: engineStore.put, entries: store.entries }); } catch (e) { console.error('migratie mislukt:', e); }
    setInterval(() => {
      const t0 = performance.now();
      try { engine.tick(); } catch (e) { console.error(e); }
      flushChanges();
      const dt = performance.now() - t0;
      diag.tickMax = Math.max(diag.tickMax, dt);
      if (dt > 2000) console.warn(`traag: tick duurde ${Math.round(dt)} ms`);
    }, 1000);
    for (const ms of [3000, 15000, 60000]) setTimeout(() => store.reload().then(n => n && console.log(`overname: nog ${n} sleutels bijgewerkt`)).catch(() => {}), ms);
  })();
}

/* ---------- hulpjes ---------- */
class HttpError extends Error {
  constructor(status, code, msg) { super(msg || code); this.status = status; this.code = code; }
}
const send = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};
async function readBody(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw new HttpError(413, 'too_large'); chunks.push(c); }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'bad_json'); }
}
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function broadcast(p) {
  const msg = `data: ${JSON.stringify({ path: p })}\n\n`;
  for (const s of streams) s.write(msg);
}

/* ---------- accounts ---------- */
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
function newSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  store.putSession(token, { uid: user.uid, name: user.name, created: Date.now() });
  return { token, user: { uid: user.uid, name: user.name } };
}
function userFrom(req, url) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
  const s = token && store.getSession(token);
  if (!s || Date.now() - s.created > SESSION_MAX_AGE) throw new HttpError(401, 'unauthenticated', 'niet ingelogd');
  return { ...s, token };
}
/* Inloggen met Google: de browser krijgt via Google Identity Services een
 * ID-token (JWT). Wij controleren handtekening (Google-sleutels), afzender,
 * doelgroep (onze client-ID) en vervaldatum. Zonder GOOGLE_CLIENT_ID staat dit uit. */
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
let googleKeys = { at: 0, keys: {} };
async function googleKey(kid) {
  if (!googleKeys.keys[kid] || Date.now() - googleKeys.at > 3600 * 1000) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!r.ok) throw new HttpError(502, 'google_unreachable', 'Google niet bereikbaar');
    const { keys } = await r.json();
    googleKeys = { at: Date.now(), keys: Object.fromEntries(keys.map(k => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])) };
  }
  return googleKeys.keys[kid];
}
async function verifyGoogle(credential) {
  const bad = () => new HttpError(401, 'bad_google', 'Google-login ongeldig');
  if (typeof credential !== 'string' || credential.length > 4096) throw bad();
  const [h, p, sig] = credential.split('.');
  let header, claims;
  try { header = JSON.parse(Buffer.from(h, 'base64url')); claims = JSON.parse(Buffer.from(p, 'base64url')); }
  catch { throw bad(); }
  if (header.alg !== 'RS256' || !sig) throw bad();
  const key = await googleKey(header.kid);
  if (!key || !crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(sig, 'base64url'))) throw bad();
  if (claims.aud !== GOOGLE_CLIENT_ID) throw bad();
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) throw bad();
  if (!(claims.exp * 1000 > Date.now()) || typeof claims.sub !== 'string') throw bad();
  return claims;
}
const googleLinkKey = sub => 'google:' + sub; // kan niet botsen met namen (geen ':' toegestaan)
function suggestName(claims) {
  const base = String(claims.given_name || claims.name || 'speler').normalize('NFD').replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) || 'speler';
  let n = base.length >= 3 ? base : base + '_' + Math.floor(100 + Math.random() * 900);
  for (let i = 0; store.getUser(n.toLowerCase()) && i < 50; i++) n = base.slice(0, 12) + Math.floor(100 + Math.random() * 900);
  return n;
}

function checkCreds(body) {
  const { name, password } = body;
  if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new HttpError(400, 'bad_name', 'ongeldige naam');
  if (typeof password !== 'string' || password.length < 6 || password.length > 200) throw new HttpError(400, 'bad_password', 'wachtwoord te kort');
  return { name, password };
}

/* ---------- documenten ---------- */
function write(uid, p, after) {
  if (!isDocPath(p)) throw new HttpError(400, 'bad_path');
  if (after != null && !isPlainObject(after)) throw new HttpError(400, 'bad_data');
  const before = store.getDoc(p);
  const ok = canWrite({ uid, path: p, before, after, getDoc: store.getDoc });
  if (ok !== true) throw new HttpError(403, 'permission_denied', ok);
  store.putDoc(p, after);
  broadcast(p);
}

/* ---------- routes ---------- */
const routes = {
  'GET /api/health': () => ({ ok: true, app: 'letterduel' }),

  'POST /api/auth/register': async ({ req }) => {
    const { name, password } = checkCreds(await readBody(req));
    const nameL = name.toLowerCase();
    if (store.getUser(nameL)) throw new HttpError(409, 'name_taken', 'naam bezet');
    const salt = crypto.randomBytes(16).toString('hex');
    const user = { uid: 'u_' + newId(), name, salt, hash: hashPw(password, salt), created: Date.now() };
    store.putUser(nameL, user);
    return newSession(user);
  },
  'POST /api/auth/login': async ({ req }) => {
    const { name, password } = checkCreds(await readBody(req));
    const user = store.getUser(name.toLowerCase());
    const ok = user && user.hash && crypto.timingSafeEqual(Buffer.from(user.hash, 'hex'), Buffer.from(hashPw(password, user.salt), 'hex'));
    if (!ok) throw new HttpError(401, 'bad_login', 'naam of wachtwoord klopt niet');
    return newSession(user);
  },
  'GET /api/config': () => ({ googleClientId: GOOGLE_CLIENT_ID || null }),
  // {credential} -> sessie, of {needName, suggestion} bij de eerste keer; dan opnieuw met {credential, name}
  'POST /api/auth/google': async ({ req }) => {
    if (!GOOGLE_CLIENT_ID) throw new HttpError(404, 'google_off', 'Google-login staat uit');
    const body = await readBody(req);
    const claims = await verifyGoogle(body.credential);
    const link = store.getUser(googleLinkKey(claims.sub));
    const existing = link && store.getUser(link.nameL);
    if (existing) return newSession(existing);
    if (body.name == null) return { needName: true, suggestion: suggestName(claims) };
    const name = body.name;
    if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new HttpError(400, 'bad_name', 'ongeldige naam');
    const nameL = name.toLowerCase();
    if (store.getUser(nameL)) throw new HttpError(409, 'name_taken', 'naam bezet');
    const user = { uid: 'u_' + newId(), name, google: claims.sub, created: Date.now() };
    store.putUser(nameL, user);
    store.putUser(googleLinkKey(claims.sub), { nameL });
    return newSession(user);
  },
  'POST /api/auth/logout': ({ user }) => { store.putSession(user.token, null); return { ok: true }; },
  'GET /api/auth/me': ({ user }) => ({ uid: user.uid, name: user.name }),

  'GET /api/doc': ({ url, user }) => {
    const p = url.searchParams.get('path');
    if (!isDocPath(p)) throw new HttpError(400, 'bad_path');
    const ok = canRead({ uid: user.uid, path: p, getDoc: store.getDoc });
    if (ok !== true) throw new HttpError(403, 'permission_denied', ok);
    return { data: store.getDoc(p) };
  },
  'POST /api/doc': async ({ req, user }) => {
    const { op, path: p, data } = await readBody(req);
    if (op === 'set') write(user.uid, p, data);
    else if (op === 'update') {
      const cur = store.getDoc(p);
      if (!cur) throw new HttpError(404, 'not_found', 'document bestaat niet');
      if (!isPlainObject(data)) throw new HttpError(400, 'bad_data');
      write(user.uid, p, { ...cur, ...data });
    } else if (op === 'delete') write(user.uid, p, null);
    else throw new HttpError(400, 'bad_op');
    return { ok: true };
  },
  'POST /api/add': async ({ req, user }) => {
    const { collection, data } = await readBody(req);
    if (!isCollectionPath(collection)) throw new HttpError(400, 'bad_path');
    const id = newId();
    write(user.uid, collection + '/' + id, data);
    return { id };
  },
  'POST /api/query': async ({ req, user }) => {
    const q = await readBody(req);
    if (!isCollectionPath(q.collection)) throw new HttpError(400, 'bad_path');
    const ops = ['==', '!=', '<', '<=', '>', '>=', 'array-contains', 'in'];
    if (q.where && !(Array.isArray(q.where) && q.where.every(w => Array.isArray(w) && w.length === 3 && ops.includes(w[1])))) throw new HttpError(400, 'bad_query');
    const limit = Math.min(Number(q.limit) || 500, 500);
    const rows = runQuery(store.entries(), { collection: q.collection, where: q.where, orderBy: q.orderBy })
      .filter(r => canRead({ uid: user.uid, path: q.collection + '/' + r.id, getDoc: store.getDoc }) === true);
    return { rows: rows.slice(0, limit) };
  },
  'POST /api/game': async ({ req, user }) => {
    const { action, args } = await readBody(req);
    try { return engine.call(user, action, args || {}); }
    catch (e) {
      if (e instanceof GameError) throw new HttpError(e.code === 'not_found' ? 404 : 400, e.code, e.message);
      throw e;
    }
    finally { flushChanges(); }
  },
};
const PUBLIC_ROUTES = new Set(['GET /api/health', 'GET /api/config', 'POST /api/auth/register', 'POST /api/auth/login', 'POST /api/auth/google']);

/* ---------- live updates (SSE) ---------- */
function events(req, res, url) {
  userFrom(req, url); // alleen ingelogde spelers
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 2000\n\n');
  streams.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); streams.delete(res); });
}

/* ---------- statische bestanden ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Niet gevonden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // CORS, voor als de front-end op een ander domein draait (zie API_BASE in public/js/config.js)
  res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try {
    if (url.pathname !== '/api/health') await activate();
    if (url.pathname === '/api/events') return events(req, res, url);
    if (url.pathname.startsWith('/api/')) {
      const key = `${req.method} ${url.pathname}`, route = routes[key];
      if (!route) throw new HttpError(404, 'not_found', 'onbekende API-route');
      const user = PUBLIC_ROUTES.has(key) ? null : userFrom(req, url);
      return send(res, 200, await route({ req, res, url, user }));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed');
    serveStatic(req, res, url);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.message, code: e.code || 'server_error' });
  }
});

server.listen(PORT, HOST, () => console.log(`Letterduel draait op http://localhost:${PORT}  (data: ${store.describe})`));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
  console.log(`${sig}: data wegschrijven en stoppen`);
  // nooit blijven hangen bij het afsluiten: hooguit 10 s wachten op de laatste schrijfactie
  try { await Promise.race([store.flush(), new Promise(r => setTimeout(r, 10000))]); } finally { process.exit(0); }
});

/* ---------- gezondheid: diagnose in het log + waakhond ---------- */
// Elke 10 minuten een statusregel (geheugen, vertraging van de event loop, traagste tick).
// Een aparte thread houdt de event loop in de gaten: hangt die langer dan 45 s (de site
// geeft dan 502), dan schrijft hij dat in het log en stopt hij het proces, zodat Render
// het meteen opnieuw start in plaats van het vast te laten zitten.
const diag = { tickMax: 0, lagMax: 0 };
const beat = new Int32Array(new SharedArrayBuffer(4));
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  diag.lagMax = Math.max(diag.lagMax, now - last - 1000); last = now;
  Atomics.store(beat, 0, Math.floor(Date.now() / 1000) & 0x7fffffff);
}, 1000).unref();
setInterval(() => {
  const m = process.memoryUsage(), mb = x => Math.round(x / 1048576);
  console.log(`status: geheugen ${mb(m.rss)} MB (heap ${mb(m.heapUsed)}/${mb(m.heapTotal)} MB), ${store.entries().length} docs, ${streams.size} live verbindingen, max vertraging ${Math.round(diag.lagMax)} ms, traagste tick ${Math.round(diag.tickMax)} ms`);
  diag.lagMax = diag.tickMax = 0;
}, 600000).unref();
const dog = new Worker(`
  const { workerData } = require('node:worker_threads');
  const fs = require('node:fs');
  const beat = new Int32Array(workerData);
  setInterval(() => {
    const age = Math.floor(Date.now() / 1000) - Atomics.load(beat, 0);
    if (Atomics.load(beat, 0) && age > 45) {
      // rechtstreeks naar stderr: console van een worker loopt via de (vastgelopen) hoofdthread
      fs.writeSync(2, 'waakhond: de server reageert al ' + age + ' s niet (event loop vast), proces wordt herstart\\n');
      process.kill(process.pid, 'SIGKILL');
    }
  }, 5000);
`, { eval: true, workerData: beat.buffer });
dog.unref();
