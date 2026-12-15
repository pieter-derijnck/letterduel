/**
 * Configuratie van de front-end.
 *
 * BACKEND
 *   'auto'   : gebruikt de server als die bereikbaar is (/api/health), anders de
 *              lokale mock. Live Server  -> lokaal,  `npm start` -> server.
 *   'local'  : altijd de lokale mock (localStorage, alleen in deze browser).
 *   'server' : altijd de server.
 *
 * API_BASE
 *   Leeg = dezelfde host als de pagina. Host je de front-end ergens anders dan
 *   de API (bv. statische hosting + aparte Node-server), zet hier de API-URL,
 *   bv. 'https://api.mijndomein.nl'.
 */
export const BACKEND = 'auto';
export const API_BASE = '';
