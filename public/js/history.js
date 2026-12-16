/**
 * Geschiedenis-tab: ELO-verloop (grafiek met hover) en je laatste potjes,
 * met het bord van beide spelers en een afspeelknop.
 * Data: history/{uid} (alleen zelf leesbaar), geschreven door de spelmotor.
 */
import { $, esc } from './ui/dom.js';
import { t, lang, dec1 } from './i18n.js';
import { modal, closeModal } from './ui/dom.js';

const NS = 'http://www.w3.org/2000/svg';
const locale = () => (lang === 'nl' ? 'nl-BE' : 'en-GB');
const when = ts => new Date(ts).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const sec = ms => ms == null ? '' : dec1(ms / 1000) + ' s';
const sign = x => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x);

let tab = 'r';
export function setupHistory(getState) {
  const go = k => { tab = k; $('hR').classList.toggle('on', k === 'r'); $('hS').classList.toggle('on', k === 's'); renderHistory(getState()); };
  $('hR').onclick = () => go('r');
  $('hS').onclick = () => go('s');
  $('hList').addEventListener('click', e => {
    const row = e.target.closest('[data-gi]'); if (!row) return;
    const g = getState().hist?.games?.[+row.dataset.gi]; if (g) showGame(g);
  });
}

let curState = null; // huidige staat, voor het potje-venster
/** state: { hist, me (spelerdoc van het profiel), self, uid, name, extra (knop-HTML) } */
export function renderHistory(state) {
  curState = state;
  const { hist, me, self, name, extra } = state;
  $('hHead').innerHTML = (self ? '' : `<a class="back" href="#ranglijst">${t('h.back')}</a>`)
    + `<div class="prow"><h1>${esc(me?.name || name)}${self && me ? ` <span class="you">${t('h.you')}</span>` : ''}</h1>${extra || ''}</div>`
    + (me ? `<div class="lbl">${esc(t('h.line', { e: me.elo, s: me.solo, g: me.games || 0, w: me.w || 0, l: me.l || 0, d: me.d || 0 }))}</div>` : self ? '' : `<div class="lbl">${t('h.noPlayer')}</div>`);
  const keep = document.querySelector('[data-i18n="h.keep"]'); if (keep) keep.textContent = t(self ? 'h.keep' : 'h.keepOther');
  const pts = (tab === 'r' ? hist?.elo : hist?.solo) || [];
  const cur = tab === 'r' ? me?.elo : me?.solo;
  const vals = pts.map(p => p[1]);
  const games = (hist?.games || []).map((g, i) => [g, i]).filter(([g]) => tab === 'r' ? g.k !== 's' : g.k === 's');
  const ranked = games.filter(([g]) => g.k === 'r');
  const won = ranked.filter(([g]) => g.r[0] > g.r[1]).length;
  const solved = games.filter(([g]) => g.me.s).length;
  const tiles = [
    [t('h.current'), cur ?? '–'],
    [t('h.peak'), vals.length ? Math.max(...vals) : (cur ?? '–')],
    [t('h.low'), vals.length ? Math.min(...vals) : (cur ?? '–')],
    tab === 'r'
      ? [t('h.winrate'), ranked.length ? Math.round(100 * won / ranked.length) + '%' : '–']
      : [t('h.solvedPct'), games.length ? Math.round(100 * solved / games.length) + '%' : '–'],
  ];
  $('hTiles').innerHTML = tiles.map(([l, v]) => `<div class="tile"><div class="lbl">${esc(l)}</div><div class="v">${esc(v)}</div></div>`).join('');
  drawChart(pts);
  $('hList').innerHTML = games.length ? games.map(([g, i]) => gameRow(g, i)).join('')
    : `<p class="empty">${t(tab === 'r' ? 'h.noDuels' : 'h.noSolo')}</p>`;
}

function gameRow(g, i) {
  const res = g.k === 's' ? (g.me.s ? 'w' : 'l') : g.r[0] > g.r[1] ? 'w' : g.r[0] < g.r[1] ? 'l' : 'd';
  const badge = `<span class="res ${res}">${t('h.res.' + res + (g.k === 's' ? 's' : ''))}</span>`;
  const title = g.k === 's' ? `${t('h.solo')} · ${t('solo.wordRating')} ${esc(g.wr)}` : `${t('h.vs')} ${esc(g.on)}${g.k === 'p' ? ` <span class="lbl">(${t('hist.private')})</span>` : ''}`;
  const detail = g.k === 's'
    ? (g.me.s ? t('h.inN', { n: g.me.p.length, s: sec(g.me.ms) }) : t('res.notSolved'))
    : `${esc(g.r[0])} – ${esc(g.r[1])}`;
  const d = g.d != null ? `<span class="dl ${g.d >= 0 ? 'up' : 'down'}">${sign(g.d)}</span>` : '<span class="dl"></span>';
  return `<button class="item hrow" data-gi="${i}">${badge}<span class="nm">${title}<span class="meta">${esc((g.w || '?').toUpperCase())} · ${detail}</span></span><span class="meta when">${esc(when(g.t))}</span>${d}</button>`;
}

/* ---------- ELO-grafiek (één lijn, kruisdraad + tooltip) ---------- */
function niceStep(range) {
  const raw = range / 4, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
function drawChart(pts) {
  const box = $('hChart'), tip = $('hTip');
  tip.hidden = true;
  if (pts.length < 2) { box.innerHTML = `<p class="empty chartEmpty">${t('h.noGraph')}</p>`; return; }
  const W = 800, H = 260, L = 48, R = 16, T = 14, B = 26;
  const vals = pts.map(p => p[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 40) { const m = (hi + lo) / 2; lo = m - 20; hi = m + 20; }
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const x = i => L + (W - L - R) * (i / (pts.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('h.chartAria'))}">`;
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  const n = pts.length - 1;
  svg += `<text class="ax" x="${L}" y="${H - 6}">${esc(t('h.start'))}</text><text class="ax" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(n === 1 ? t('h.games1') : t('h.games', { n }))}</text>`;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ');
  svg += `<path class="area" d="${d} L${x(n)} ${H - B} L${x(0)} ${H - B} Z"/><path class="ln" d="${d}"/>`;
  svg += `<circle class="last" cx="${x(n)}" cy="${y(pts[n][1])}" r="4.5"/>`;
  svg += `<line class="xh" id="hXh" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="dot" id="hDot" r="5" visibility="hidden"/>`;
  svg += `<rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}"/></svg>`;
  box.innerHTML = svg;
  const el = box.querySelector('svg'), hit = el.querySelector('.hit'), xh = el.querySelector('#hXh'), dot = el.querySelector('#hDot');
  const move = ev => {
    const r = el.getBoundingClientRect(), sx = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(n, Math.round((sx - L) / (W - L - R) * n)));
    const [ts, v] = pts[i], dv = i ? v - pts[i - 1][1] : 0;
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(v)); dot.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${v}</b>${i ? ` <span class="${dv >= 0 ? 'up' : 'down'}">${sign(dv)}</span>` : ''}<div class="lbl">${i ? esc(t('h.gameN', { n: i })) + ' · ' : esc(t('h.start')) + ' · '}${esc(when(ts))}</div>`;
    tip.hidden = false;
    const px = x(i) * r.width / W, py = y(v) * r.height / H;
    tip.style.left = Math.min(r.width - tip.offsetWidth - 4, Math.max(4, px - tip.offsetWidth / 2)) + 'px';
    tip.style.top = Math.max(0, py - tip.offsetHeight - 12) + 'px';
  };
  const leave = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', leave);
}

/* ---------- één potje bekijken en afspelen ---------- */
function boardHtml(b, label, sub, upto = Infinity) {
  const rows = Array.from({ length: 6 }, (_, i) => {
    const show = i < b.p.length && (b.ts[i] ?? 0) <= upto;
    const g = show ? (b.g[i] || '') : '', p = show ? b.p[i] : '';
    return `<div class="hb-row"><div class="hb">${Array.from({ length: 5 }, (_, j) => `<span class="${p ? 'c' + p[j] : ''}">${esc(g[j] || '')}</span>`).join('')}</div><span class="hb-t">${show && b.ts[i] != null ? sec(b.ts[i]) : ''}</span></div>`;
  }).join('');
  return `<div class="hboard"><div class="lbl">${esc(label)}</div><div class="hsub">${sub}</div>${rows}</div>`;
}
function result(b) { return b.s ? t('h.inN', { n: b.p.length, s: sec(b.ms) }) : b.l ? t('res.quit') : t('res.notSolved'); }
export function showGame(g) {
  const solo = g.k === 's';
  const who = curState?.self === false ? (curState.me?.name || curState.name) : t('res.you');
  const title = solo ? `${esc(t('h.solo'))} · ${esc((g.w || '?').toUpperCase())}` : `${esc(t('h.vs'))} <a href="#speler/${encodeURIComponent(g.o)}" data-close>${esc(g.on)}</a> · ${esc((g.w || '?').toUpperCase())}`;
  const head = solo
    ? `${t('solo.wordRating')} ${esc(g.wr)} · ${g.d != null ? sign(g.d) + ' solo-ELO' : ''}`
    : `${esc(g.r[0])} – ${esc(g.r[1])}${g.d != null ? ` · ${sign(g.d)} ELO` : ` · ${t('hist.private')}`}`;
  const draw = upto => {
    $('hgBoards').innerHTML = boardHtml(g.me, who, (solo ? '' : esc(g.r[0]) + ' · ') + result(g.me), upto)
      + (solo ? '' : boardHtml(g.op, g.on, esc(g.r[1]) + ' · ' + result(g.op), upto));
  };
  modal(`<div class="hgame"><h2>${title}</h2><div class="lbl">${head} · ${esc(when(g.t))}</div>
    <div id="hgBoards" class="hboards"></div>
    <div class="hgctl"><button class="ghost" id="hgPlay">▶ ${t('h.replay')}</button><span id="hgClock" class="lbl"></span></div>
    <button class="go" id="okBtn">${t('res.next')}</button></div>`);
  draw(Infinity);
  let timer = null;
  $('modal').querySelectorAll('[data-close]').forEach(a => a.addEventListener('click', () => { stop(); closeModal(); }));
  const stop = () => { clearInterval(timer); timer = null; $('hgClock') && ($('hgClock').textContent = ''); };
  $('hgPlay').onclick = () => {
    if (timer) { stop(); draw(Infinity); return; }
    const end = Math.max(...[...g.me.ts, ...(g.op?.ts || []), 1000]) + 500;
    const speed = Math.max(1, end / 12000); // hele potje in hooguit ~12 s
    const t0 = performance.now();
    timer = setInterval(() => {
      if (!$('hgBoards')) return stop();
      const el = (performance.now() - t0) * speed;
      draw(el); $('hgClock').textContent = sec(Math.min(el, end - 500)) + (speed > 1 ? ` · ${dec1(speed)}×` : '');
      if (el >= end) { clearInterval(timer); timer = null; }
    }, 50);
  };
  $('okBtn').onclick = () => { stop(); closeModal(); };
}
