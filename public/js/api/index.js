/**
 * Kiest de backend (lokaal of server) en geeft één uniforme API terug:
 *   const { db, auth, mode } = await connect();
 */
import { BACKEND } from '../config.js';
import { createDb } from './db.js';

export async function connect() {
  let useServer = BACKEND === 'server';
  if (BACKEND === 'auto') {
    const { serverAvailable } = await import('./remote.js');
    useServer = await serverAvailable();
  }
  const mod = useServer ? await import('./remote.js') : await import('./local.js');
  if (!useServer) globalThis.letterduelReset = mod.resetLocalData; // console-hulpje
  return { db: createDb(mod.driver), auth: mod.auth, mode: mod.auth.mode };
}
