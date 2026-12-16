/**
 * Kiest de backend (lokaal of server) en geeft één uniforme API terug:
 *   const { db, auth, mode } = await connect();
 */
import { BACKEND } from '../config.js';
import { createDb } from './db.js';

/** Ontwikkelen op je eigen pc (Live Server): dan mag 'auto' terugvallen op de lokale mock. */
const devHost = () => location.protocol === 'file:' || /^(localhost|127\.|\[::1\]|0\.0\.0\.0|192\.168\.|10\.)/.test(location.hostname);

/**
 * @param {{onWait?: (attempt:number, ms:number) => void}} [o]
 *   onWait: de server antwoordt (nog) niet, bv. tijdens een deploy of het opstarten
 *   van een gratis server; er wordt automatisch opnieuw geprobeerd.
 */
export async function connect({ onWait } = {}) {
  let useServer = BACKEND === 'server';
  if (BACKEND === 'auto') {
    const { serverAvailable } = await import('./remote.js');
    useServer = await serverAvailable();
    // Online nooit stilletjes naar de lokale testmodus: wachten tot de server er is.
    for (let i = 1; !useServer && !devHost(); i++) {
      const ms = Math.min(10000, 1500 * i);
      onWait?.(i, ms);
      await new Promise(r => setTimeout(r, ms));
      useServer = await serverAvailable(5000);
    }
  }
  const mod = useServer ? await import('./remote.js') : await import('./local.js');
  if (!useServer) globalThis.letterduelReset = mod.resetLocalData; // console-hulpje
  return { db: createDb(mod.driver), auth: mod.auth, mode: mod.auth.mode };
}
