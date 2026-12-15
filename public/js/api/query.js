/**
 * Gedeelde query-logica voor de document-store.
 * Wordt gebruikt door de lokale mock (browser) én door de Node-server,
 * zodat beide backends exact hetzelfde gedrag hebben.
 *
 * Een "pad" ziet er zo uit:  players/u_123   of   matches/abc/p/u_123
 * Een collectie is alles behalve het laatste segment: matches/abc/p
 */

export const parentOf = path => path.split('/').slice(0, -1).join('/');
export const idOf = path => path.split('/').pop();
export const isDocPath = path => typeof path === 'string' && /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(path) && path.split('/').length % 2 === 0;
export const isCollectionPath = path => typeof path === 'string' && /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(path) && path.split('/').length % 2 === 1;

export function newId() {
  const a = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  const r = (globalThis.crypto?.getRandomValues) ? globalThis.crypto.getRandomValues(new Uint8Array(20)) : Array.from({ length: 20 }, () => Math.random() * 256 | 0);
  for (const b of r) s += a[b % a.length];
  return s;
}

function match(doc, [field, op, value]) {
  const v = doc[field];
  switch (op) {
    case '==': return v === value;
    case '!=': return v !== value;
    case '<': return v < value;
    case '<=': return v <= value;
    case '>': return v > value;
    case '>=': return v >= value;
    case 'array-contains': return Array.isArray(v) && v.includes(value);
    case 'in': return Array.isArray(value) && value.includes(v);
    default: throw new Error('Onbekende operator: ' + op);
  }
}

/**
 * @param {Iterable<[string, object]>} entries  [pad, data]-paren van de hele store
 * @param {{collection:string, where?:Array, orderBy?:[string,'asc'|'desc'], limit?:number}} q
 * @returns {Array<{id:string, data:object}>}
 */
export function runQuery(entries, q) {
  const out = [];
  for (const [path, data] of entries) {
    if (parentOf(path) !== q.collection) continue;
    if ((q.where || []).every(w => match(data, w))) out.push({ id: idOf(path), data });
  }
  if (q.orderBy) {
    const [f, dir] = q.orderBy, s = dir === 'desc' ? -1 : 1;
    out.sort((a, b) => (a.data[f] < b.data[f] ? -1 : a.data[f] > b.data[f] ? 1 : 0) * s);
  }
  return q.limit ? out.slice(0, q.limit) : out;
}
