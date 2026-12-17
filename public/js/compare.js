/**
 * Spelers vergelijken (#vergelijk/{a}/{b}): stats naast elkaar en hun onderlinge duels.
 * De server rekent alles uit (actie 'compare'), de pagina toont het enkel.
 */
import { $, esc } from './ui/dom.js';
import { t, dec1, errText } from './i18n.js';
import { rankBadge, cheaterBadge } from './ranks.js';

let getDb = () => null, getPlayers = () => new Map(), myId = () => null, cur = [null, null], data = null, err = '', seq = 0;

export const compareLink = (a, b) => '#vergelijk/' + encodeURIComponent(a || '') + '/' + encodeURIComponent(b || '');

export function initCompare(api, players, me) {
  getDb = api; getPlayers = players; myId = me;
  const box = $('v-vergelijk');
  box.addEventListener('change', e => {
    const side = e.target.dataset?.side;
    if (side == null) return;
    const id = findByName(e.target.value);
    if (!id) { e.target.value = ''; return; }
    const next = [...cur]; next[+side] = id;
    location.hash = compareLink(next[0], next[1]);
  });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-swap]')) location.hash = compareLink(cur[1], cur[0]);
  });
}

function findByName(name) {
  const q = name.trim().toLowerCase();
  for (const [id, p] of getPlayers()) if ((p.nameL || p.name?.toLowerCase()) === q) return id;
  return null;
}

/** Route openen: a en b zijn uids (b mag leeg zijn: dan eerst een speler kiezen). */
export async function openCompare(a, b) {
  cur = [a || myId(), b || null];
  data = null; err = '';
  render();
  const db = getDb();
  if (!cur[0] || !cur[1] || cur[0] === cur[1] || !db) return;
  const my = ++seq;
  try { const r = await db.game('compare', { a: cur[0], b: cur[1] }); if (my === seq) data = r; }
  catch (e) { if (my === seq) err = errText(e); }
  if (my === seq) render();
}

const pct = x => x == null ? '–' : dec1(x) + '%';
const num = x => x == null ? '–' : esc(x);
const secs = ms => ms == null ? '–' : dec1(ms / 1000) + ' s';

// [label-sleutel, waarde, weergave, beter = 'hi' | 'lo' | null]
const ROWS = [
  ['cmp.elo', s => s.elo, num, 'hi'],
  ['cmp.peak', s => s.eloPeak, num, 'hi'],
  ['cmp.duels', s => s.games, num, null],
  ['cmp.wld', s => s.games ? `${s.w}${t('h.res.w')} ${s.l}${t('h.res.l')} ${s.d}${t('h.res.d')}` : null, x => x == null ? '–' : esc(x), null],
  ['cmp.winPct', s => s.winPct, pct, 'hi'],
  ['cmp.acc', s => s.acc, pct, 'hi'],
  ['cmp.avgPts', s => s.avgPts, num, 'hi'],
  ['cmp.solvePct', s => s.solvePct, pct, 'hi'],
  ['cmp.avgGuesses', s => s.avgGuesses, x => x == null ? '–' : dec1(x), 'lo'],
  ['cmp.bestMs', s => s.bestMs, secs, 'lo'],
  ['cmp.bestStreak', s => s.bestStreak, num, 'hi'],
  ['cmp.solo', s => s.solo, num, 'hi'],
  ['cmp.soloPeak', s => s.soloBest, num, 'hi'],
  ['cmp.soloGames', s => s.soloGames, num, null],
  ['cmp.soloPct', s => s.soloPct, pct, 'hi'],
  ['cmp.soloBestMs', s => s.soloBestMs, secs, 'lo'],
  ['cmp.ach', s => s.ach, num, 'hi'],
];

/** Spelerslijst binnen: namen in de kiezers bijwerken (zonder te storen tijdens het typen). */
export function refreshCompare() {
  if ($('v-vergelijk')?.hidden || document.activeElement?.classList.contains('cmpPick')) return;
  render();
}

function picker(side) {
  const p = getPlayers().get(cur[side]) || (data && [data.a, data.b][side]);
  return `<input class="cmpPick" data-side="${side}" list="cmpNames" placeholder="${esc(t('cmp.pick'))}" value="${esc(p?.name || '')}" autocomplete="off">`;
}

function head(s) {
  return `<a class="cmpName${s.banned ? ' cheat' : ''}" href="#speler/${encodeURIComponent(s.uid)}">${esc(s.name)}</a>${s.banned ? cheaterBadge() : rankBadge(s.elo)}`;
}

function render() {
  const box = $('cmpBody');
  if (!box) return;
  const names = [...getPlayers().values()].map(p => `<option value="${esc(p.name)}">`).join('');
  let h = `<datalist id="cmpNames">${names}</datalist><div class="cmpPicks">${picker(0)}<button class="ghost" data-swap title="${esc(t('cmp.swap'))}">⇄</button>${picker(1)}</div>`;
  if (!cur[0] || !cur[1] || cur[0] === cur[1]) { box.innerHTML = h + `<p class="empty">${t('cmp.choose')}</p>`; return; }
  if (err) { box.innerHTML = h + `<p class="empty">${esc(err)}</p>`; return; }
  if (!data) { box.innerHTML = h + `<p class="empty">${t('lb.loading')}</p>`; return; }
  const { a, b, h2h } = data;
  const cls = (x, y, better) => x == null || y == null || x === y || !better ? '' : (better === 'hi' ? x > y : x < y) ? ' best' : '';
  h += `<div class="cmpHead"><div>${head(a)}</div><div class="h2h"><div class="h2hScore"><b class="${h2h.a > h2h.b ? 'best' : ''}">${h2h.a}</b> – <b class="${h2h.b > h2h.a ? 'best' : ''}">${h2h.b}</b></div>
    <div class="lbl">${h2h.n ? t('cmp.h2h', { n: h2h.n, d: h2h.d }) : t('cmp.noH2h')}</div>${h2h.elo ? `<div class="lbl">${t('cmp.h2hElo', { name: esc(a.name), d: (h2h.elo > 0 ? '+' : '') + h2h.elo })}</div>` : ''}</div><div class="r">${head(b)}</div></div>`;
  h += `<table class="cmpTable"><tbody>${ROWS.map(([k, f, show, better]) => { const x = f(a), y = f(b);
    return `<tr><td class="${cls(x, y, better).trim()}">${show(x)}</td><th${k === 'cmp.acc' ? ` title="${esc(t('cmp.accTip'))}"` : ''}>${t(k)}${k === 'cmp.acc' ? ' ⓘ' : ''}</th><td class="${cls(y, x, better).trim()}">${show(y)}</td></tr>`; }).join('')}</tbody></table>`;
  if (h2h.games.length) {
    h += `<h2 class="cmpSub">${t('cmp.recent')}</h2><table class="cmpGames"><tbody>${h2h.games.map(g => {
      const res = g.r[0] > g.r[1] ? 'w' : g.r[0] < g.r[1] ? 'l' : 'd';
      const side = i => `${esc(g.r[i])} <span class="lbl">${g.n[i] ? g.n[i] + '/6 · ' + secs(g.ms[i]) : 'X'}</span>`;
      return `<tr class="res-${res}"><td>${side(0)}</td><td class="mid"><b>${esc((g.w || '?').toUpperCase())}</b><span class="lbl">${new Date(g.t).toLocaleDateString()}${g.k === 'p' ? ' · ' + t('hist.private') : g.d != null ? ` · ${g.d > 0 ? '+' : ''}${esc(g.d)}` : ''}</span></td><td class="r">${side(1)}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
  box.innerHTML = h;
}
