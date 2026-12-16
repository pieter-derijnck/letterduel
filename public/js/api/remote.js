/**
 * Server-backend: praat met de Node-server uit /server.
 *   REST  : /api/auth/*, /api/doc, /api/add, /api/query, /api/lease
 *   Live  : /api/events  (Server-Sent Events met gewijzigde paden)
 */
import { API_BASE } from '../config.js';

const TOKEN_KEY = 'ld:token';
let token = localStorage.getItem(TOKEN_KEY);
const listeners = new Set();
let source = null;

async function api(path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(API_BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { code: data.code || 'http_' + res.status });
  return data;
}

function connectEvents() {
  source?.close();
  if (!token) return;
  source = new EventSource(API_BASE + '/api/events?token=' + encodeURIComponent(token));
  source.onmessage = e => { const { path } = JSON.parse(e.data); listeners.forEach(fn => fn(path)); };
  // Na een herverbinding kan er iets gemist zijn: alles opnieuw laden.
  source.onopen = () => listeners.forEach(fn => fn('*'));
}

export const driver = {
  get: async path => (await api('/api/doc?path=' + encodeURIComponent(path))).data,
  set: (path, data) => api('/api/doc', { op: 'set', path, data }),
  update: (path, data) => api('/api/doc', { op: 'update', path, data }),
  delete: path => api('/api/doc', { op: 'delete', path }),
  add: async (collection, data) => (await api('/api/add', { collection, data })).id,
  query: async q => (await api('/api/query', q)).rows,
  game: (action, args) => api('/api/game', { action, args }),
  subscribe(fn) {
    listeners.add(fn);
    if (!source) connectEvents();
    return () => listeners.delete(fn);
  },
};

function setToken(t) {
  token = t;
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
  connectEvents();
}

export const auth = {
  mode: 'server',
  needsPassword: true,
  async current() {
    if (!token) return null;
    // Alleen uitloggen als de server zegt dat de login ongeldig is (401),
    // niet bij een netwerkfout of een server die net herstart.
    for (let i = 0; ; i++) {
      try { return await api('/api/auth/me'); }
      catch (err) {
        if (err.code === 'unauthenticated' || err.code === 'http_401') { setToken(null); return null; }
        if (i >= 20) throw err;
        await new Promise(r => setTimeout(r, Math.min(10000, 1000 * (i + 1))));
      }
    }
  },
  async login({ name, password }) {
    const r = await api('/api/auth/login', { name, password });
    setToken(r.token);
    return r.user;
  },
  async register({ name, password }) {
    const r = await api('/api/auth/register', { name, password });
    setToken(r.token);
    return r.user;
  },
  /** Client-ID voor "Inloggen met Google", of null als dat op de server uit staat. */
  async googleClientId() {
    try { return (await api('/api/config')).googleClientId || null; } catch { return null; }
  },
  /** Geeft de gebruiker terug, of {needName, suggestion} als er nog een spelersnaam gekozen moet worden. */
  async loginGoogle({ credential, name }) {
    const r = await api('/api/auth/google', name == null ? { credential } : { credential, name });
    if (r.needName) return r;
    setToken(r.token);
    return r.user;
  },
  async logout() {
    try { await api('/api/auth/logout', {}); } catch { /* al uitgelogd */ }
    setToken(null);
  },
};

/** Draait de Letterduel-server op dit adres? */
export async function serverAvailable(timeout = 1500) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    const r = await fetch(API_BASE + '/api/health', { signal: ctrl.signal });
    clearTimeout(t);
    return r.ok && (await r.json()).app === 'letterduel';
  } catch { return false; }
}
