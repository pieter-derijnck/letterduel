/**
 * Spelersprofiel (rechts naast de ranglijst): kop met stats, lijst met potjes,
 * ELO-grafiek met piek-lijn, en de details van een aangeklikt potje (bord + afspelen).
 * Data: history/{uid}, geschreven door de spelmotor.
 */
import { $, esc } from './ui/dom.js';
import { t, lang, dec1 } from './i18n.js';
import { rankOf, seasonGap, SEASON_BOOST, SEASON_MAX_LOSSES, ACH, ACH_LEVELS } from './game/logic.js';
import { routines, isRoutine } from './game/anticheat.js';
import { rankBadge, cheaterBadge, rankName, tiersIn, seasonBadges, achTile } from './ranks.js';

const locale = () => (lang === 'nl' ? 'nl-BE' : 'en-GB');
const when = ts => new Date(ts).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const sec = ms => ms == null ? '' : dec1(ms / 1000) + ' s';
const clock = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const sign = x => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x);
function ago(ts) {
  const m = Math.max(0, (Date.now() - ts) / 60000);
  return m < 60 ? Math.max(1, Math.round(m)) + t('h.min') : m < 1440 ? Math.round(m / 60) + t('h.hr') : Math.round(m / 1440) + t('h.day');
}

let st = null, sel = null, timer = null;
/** getState() geeft { hist, me, self, uid, name, extra, mode:'elo'|'solo', rank } */
export function setupHistory(getState) {
  $('hList').addEventListener('click', e => {
    const row = e.target.closest('[data-gi]'); if (!row) return;
    sel = getState().hist?.games?.[+row.dataset.gi] || null;
    document.querySelectorAll('#hList .mrow').forEach(r => r.classList.toggle('sel', r === row));
    if (sel) showGame(sel);
    if (matchMedia('(max-width: 980px)').matches) $('hDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

export function renderHistory(state) {
  if (st?.uid !== state.uid || st?.mode !== state.mode) {
    sel = null; stopReplay();
    // zachte overgang bij een ander profiel of andere modus
    const m = document.querySelector('.lbmain'); m?.classList.remove('fade'); void m?.offsetWidth; m?.classList.add('fade');
  }
  st = state;
  const { hist, me, self, name, extra, mode, rank } = state;
  const solo = mode === 'solo';
  const pts = (solo ? hist?.solo : hist?.elo) || [];
  const vals = pts.map(p => p[1]);
  const rating = solo ? me?.solo : me?.elo;
  // Piek en snelste tijd komen van de vaste tellers op de speler (niet alleen uit de laatste 50 potjes).
  const peak = Math.max(rating ?? 0, ...vals, (solo ? me?.soloBest : me?.eloPeak) ?? 0);
  const all = (hist?.games || []).map((g, i) => [g, i]);
  const games = all.filter(([g]) => solo ? g.k === 's' : g.k !== 's');
  const best = Math.min((solo ? me?.soloBestMs : me?.bestMs) ?? Infinity, ...games.filter(([g]) => g.me.s && g.me.ms != null && (solo || g.k === 'r')).map(([g]) => g.me.ms));

  // kop
  const pc = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
  const avgP = me?.games && me.ptsSum != null ? Math.round(me.ptsSum / me.games) : null;
  const avgG = me?.solvedN ? dec1(me.guessSum / me.solvedN) : null;
  const bestTxt = Number.isFinite(best) ? `<b>${sec(best)}</b> ${t('h.bestTime')}` : '';
  const stk = solo ? [me?.soloStreak, me?.soloBestStreak] : [me?.streak, me?.bestStreak];
  const streakTxt = [stk[0] ? `<b class="fire">${esc(t('rank.streak', { n: stk[0] }))}</b>` : '', stk[1] ? esc(t('rank.bestStreak', { n: stk[1] })) : ''].filter(Boolean).join(' · ');
  const prev = solo ? me?.prevSolo : me?.prevElo, sLoss = (solo ? me?.seasonSoloLosses : me?.seasonLosses) || 0;
  const gap = prev ? seasonGap(prev, rating) : 0;
  const seasonTxt = prev ? [esc(t('season.prev', { r: prev })), gap > 0 && sLoss < SEASON_MAX_LOSSES ? `<b class="boost">${esc(t('season.boost', { x: dec1(1 + SEASON_BOOST * gap) }))}</b>` : ''].filter(Boolean).join(' · ') : '';
  const lines = !me ? [] : solo
    ? [`<b class="big">${esc(me.solo)}</b> solo-ELO · <b>${esc(peak)}</b> ${t('h.peakElo')}`,
       [`<b>${esc(me.soloGames || 0)}</b> ${t('h.soloGames')}`, `<b>${pc(me.soloWins || 0, me.soloGames)}</b> ${t('h.solvedW')}`, bestTxt].filter(Boolean).join(' · '), streakTxt, seasonTxt]
    : [`<b class="big">${esc(me.elo)}</b> ELO · <b>${esc(peak)}</b> ${t('h.peakElo')}`,
       `<b>${pc(me.w || 0, me.games)}</b> ${t('h.winW')} · <b>${esc(me.games || 0)}</b> duels (${esc(me.w || 0)}${t('h.res.w')} ${esc(me.l || 0)}${t('h.res.l')} ${esc(me.d || 0)}${t('h.res.d')})`,
       [avgP != null ? `<b>${avgP}</b> ${t('h.avgPts')}` : '', avgG ? `<b>${avgG}</b> ${t('h.avgGuesses')}` : '', bestTxt].filter(Boolean).join(' · '), streakTxt, seasonTxt];
  $('hHead').innerHTML = `<div class="prow"><h1${me?.banned ? ' class="cheat"' : ''}>${rank ? `<span class="rk">#${rank}</span> ` : ''}${esc(me?.name || name)}${self && me ? ` <span class="you">${t('h.you')}</span>` : ''}</h1>${me ? (me.banned ? cheaterBadge('lg') : rankBadge(rating, 'lg') + seasonBadges(me)) : ''}${extra || ''}</div>`
    + (me ? lines.filter(Boolean).map(l => `<div class="pline">${l}</div>`).join('') + achRow(me, self) : `<div class="lbl">${t(state.loading ? 'lb.loading' : self ? 'who.out' : 'h.noPlayer')}</div>`);

  // potjes + grafiek + details
  $('hCount').textContent = games.length ? t('h.count', { n: games.length }) : '';
  $('hList').innerHTML = games.length ? games.map(([g, i]) => gameRow(g, i)).join('')
    : `<p class="empty">${t(solo ? 'h.noSolo' : 'h.noDuels')}</p>`;
  drawChart(pts);
  if (sel) sel = games.map(([g]) => g).find(g => g.id === sel.id && g.t === sel.t) || null;
  if (sel) { if (!timer) showGame(sel); }
  else $('hDetail').innerHTML = `<p class="empty">${t('h.pick')}</p>`;
}

/** Achievements met levels. Eigen profiel: klik om er tot 3 uit te lichten. Extra's onder "toon meer". */
let moreOpen = false;
function achRow(me, self) {
  const al = me.al || {}, show = new Set(me.show || []);
  const tile = a => achTile(a, me, { pin: self && !!al[a.id], pinned: show.has(a.id) });
  const main = ACH.filter(a => !a.x), extra = ACH.filter(a => a.x);
  const lvls = ACH.reduce((s, a) => s + (al[a.id] || 0), 0);
  return `<div class="achbox"><div class="achs"><span class="lbl">${esc(t('ach.title'))} · ${t('ach.total', { l: lvls, m: ACH.length * ACH_LEVELS })}</span>${main.map(tile).join('')}</div>
    <details class="achmore"${moreOpen ? ' open' : ''}><summary>${esc(t('ach.more', { n: extra.length }))}</summary><div class="achs">${extra.map(tile).join('')}</div></details>
    ${self ? `<div class="lbl achhint">${esc(t('ach.pinHint'))}</div>` : ''}</div>`;
}
document.addEventListener('toggle', e => { if (e.target.classList?.contains('achmore')) moreOpen = e.target.open; }, true);

function gameRow(g, i) {
  const solo = g.k === 's';
  const res = solo ? (g.me.s ? 'w' : 'l') : g.r[0] > g.r[1] ? 'w' : g.r[0] < g.r[1] ? 'l' : 'd';
  const who = solo ? `${esc((g.w || '?').toUpperCase())} <span class="lbl">${esc(g.wr)}</span>` : `${esc(g.on)}${g.k === 'p' ? ` <span class="lbl">${t('hist.private')}</span>` : ''}`;
  const time = g.me.s ? `${g.me.p.length} · ${clock(g.me.ms)}` : g.me.l ? t('h.forfeit') : '—';
  const d = g.d != null ? `<span class="dl ${g.d >= 0 ? 'up' : 'down'}"${g.b ? ` title="${esc(t('rank.bonusShort', { b: g.b }))}"` : ''}>${sign(g.d)}${g.b ? '<i>🔥</i>' : ''}</span>` : '<span class="dl"></span>';
  const isSel = sel && g.id === sel.id && g.t === sel.t;
  return `<button class="mrow${isSel ? ' sel' : ''}" data-gi="${i}"><span class="who">${who}</span><span class="res ${res}">${t('h.R.' + res + (solo ? 's' : ''))}</span><span class="tm">${time}</span>${d}<span class="ago" title="${esc(when(g.t))}">${ago(g.t)}</span></button>`;
}

/* ---------- ELO-grafiek: één lijn, piek-lijn, kruisdraad + tooltip ---------- */
function niceStep(range) {
  const raw = range / 4, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
function drawChart(pts) {
  const box = $('hChart'), tip = $('hTip');
  tip.hidden = true;
  if (pts.length < 2) { box.innerHTML = `<p class="empty chartEmpty">${t('h.noGraph')}</p>`; return; }
  const W = 560, H = 300, L = 44, R = 12, T = 18, B = 26;
  const vals = pts.map(p => p[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 40) { const m = (hi + lo) / 2; lo = m - 20; hi = m + 20; }
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil((hi + step * 0.3) / step) * step;
  const n = pts.length - 1;
  const x = i => L + (W - L - R) * (i / n);
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('h.chartAria'))}">`;
  for (let v = lo; v <= hi + 1e-9; v += step)
    svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  svg += `<text class="ax" x="${L}" y="${H - 6}">${esc(t('h.agoN', { n }))}</text><text class="ax" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(t('h.last'))}</text>`;
  // rang-zones op de achtergrond en een lijn in de kleur van de rang op die hoogte
  const tiers = tiersIn(lo, hi), off = v => ((y(v) - T) / (H - T - B)).toFixed(4);
  svg += `<defs><linearGradient id="rkg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${T}" y2="${H - B}">`
    + tiers.map(z => `<stop offset="${off(z.top)}" stop-color="${z.r.color}"/><stop offset="${off(z.bottom)}" stop-color="${z.r.color}"/>`).join('') + '</linearGradient></defs>';
  svg = svg.replace('<line class="grid"', tiers.map(z => `<rect class="tier" x="${L}" width="${W - L - R}" y="${y(z.top)}" height="${y(z.bottom) - y(z.top)}" fill="${z.r.color}"/>`
    + (y(z.bottom) - y(z.top) >= 16 ? `<text class="tn" x="${L + 6}" y="${y(z.top) + 13}" fill="${z.r.color}">${esc(rankName(z.r))}</text>` : '')).join('') + '<line class="grid"');
  const pv = Math.max(...vals);
  svg += `<line class="peak" x1="${L}" x2="${W - R}" y1="${y(pv)}" y2="${y(pv)}"/><text class="pk" x="${W - R}" y="${y(pv) - 6}" text-anchor="end">${pv} · ${esc(t('h.peakElo'))}</text>`;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ');
  svg += `<path class="area" d="${d} L${x(n)} ${H - B} L${x(0)} ${H - B} Z"/><path class="ln" d="${d}"/>`;
  svg += `<circle class="last" cx="${x(n)}" cy="${y(pts[n][1])}" r="4.5" fill="${rankOf(pts[n][1]).color}"/>`;
  svg += `<line class="xh" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="dot" r="5" visibility="hidden"/>`;
  svg += `<rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}"/></svg>`;
  box.innerHTML = svg;
  const el = box.querySelector('svg'), hit = el.querySelector('.hit'), xh = el.querySelector('.xh'), dot = el.querySelector('.dot');
  const move = ev => {
    const r = el.getBoundingClientRect(), sx = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(n, Math.round((sx - L) / (W - L - R) * n)));
    const [ts, v] = pts[i], dv = i ? v - pts[i - 1][1] : 0;
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(v)); dot.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${v}</b>${i ? ` <span class="${dv >= 0 ? 'up' : 'down'}">${sign(dv)}</span>` : ''}<div class="lbl">${i ? esc(t('h.gameN', { n: i })) : esc(t('h.start'))} · ${esc(when(ts))}</div>`;
    tip.hidden = false;
    const bx = box.parentElement.getBoundingClientRect(), px = r.left - bx.left + x(i) * r.width / W, py = r.top - bx.top + y(v) * r.height / H;
    tip.style.left = Math.min(bx.width - tip.offsetWidth - 4, Math.max(4, px - tip.offsetWidth / 2)) + 'px';
    tip.style.top = Math.max(0, py - tip.offsetHeight - 12) + 'px';
  };
  const leave = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', leave);
}

/* ---------- details van één potje: bord(en) + afspelen ---------- */
function boardHtml(b, label, sub, upto = Infinity, ac = null, R = null) {
  const byI = ac ? Object.fromEntries(ac.map(([i, N, e, c]) => [i, { N, e, c }])) : null;
  const rows = Array.from({ length: 6 }, (_, i) => {
    const show = i < b.p.length && (b.ts[i] ?? 0) <= upto;
    const g = show ? (b.g[i] || '') : '', p = show ? b.p[i] : '';
    let acc = '';
    if (show && byI && b.g?.length) {
      const x = byI[i];
      acc = i === 0 ? `<span class="hb-a lbl">${t('h.opener')}</span>`
        : R && isRoutine(R, b.g, i) ? `<span class="hb-a lbl" title="${esc(t('adm.routineTip'))}">${t('adm.routine')}</span>`
        : x ? `<span class="hb-a" title="${esc(t('h.accTip', { N: x.N, e: x.e }) + ' ' + t('h.optsTip') + (p === '22222' ? ' ' + t('h.accHit') : ''))}">${p === '22222' ? '🎯 ' : ''}<b class="gq ${x.e >= 97 ? 'top' : x.e >= 85 ? 'good' : x.e >= 60 ? 'ok' : 'weak'}">${x.e}%</b> <span class="lbl">${esc(x.N === 1 ? t('h.opt1') : t('h.opts', { n: x.N }))}${x.c && x.N > 1 ? ': ' + esc(x.c.join(', ')) : ''}</span></span>` : '';
    }
    return `<div class="hb-row"><div class="hb">${Array.from({ length: 5 }, (_, j) => `<span class="${p ? 'c' + p[j] : ''}">${esc(g[j] || '')}</span>`).join('')}</div><div class="hb-side"><span class="hb-t">${show && b.ts[i] != null ? sec(b.ts[i]) : ''}</span>${acc}</div></div>`;
  }).join('');
  return `<div class="hboard"><div class="lbl">${label}</div><div class="hsub">${sub}${accAvg(b, ac, R)}</div>${rows}</div>`;
}
/** Gemiddelde nauwkeurigheid van een bord (zonder opening en vaste openingen). */
function accAvg(b, ac, R) {
  if (!ac) return b.g?.length > 1 ? ` · <span class="lbl">${t('h.accWait')}</span>` : '';
  const xs = ac.filter(([i]) => !(R && isRoutine(R, b.g, i)));
  return xs.length ? ` · ${t('h.acc')} <b>${Math.round(xs.reduce((s, x) => s + x[2], 0) / xs.length)}%</b>` : '';
}
const result = b => b.s ? t('h.inN', { n: b.p.length, s: sec(b.ms) }) : b.l ? t('res.quit') : t('res.notSolved');
function stopReplay() { clearInterval(timer); timer = null; }
function showGame(g) {
  stopReplay();
  const solo = g.k === 's';
  const who = st?.self === false ? esc(st.me?.name || st.name) : t('res.you');
  const opp = solo ? '' : `<a href="#speler/${encodeURIComponent(g.o)}">${esc(g.on)}</a>`;
  const title = `${esc((g.w || '?').toUpperCase())}${solo ? '' : ` <span class="vsl">${who} ${t('h.vs')} ${opp}</span>`}`;
  const head = solo
    ? `${t('solo.wordRating')} ${esc(g.wr)}${g.d != null ? ' · ' + sign(g.d) + ' solo-ELO' : ''}${g.b ? ' · ' + esc(t('rank.bonusShort', { b: g.b })) : ''}${g.sb ? ' · ' + esc(t('season.bonus', { b: g.sb })) : ''}`
    : `${esc(g.r[0])} – ${esc(g.r[1])}${g.d != null ? ` · ${sign(g.d)} ELO` : ` · ${t('hist.private')}`}${g.b ? ' · ' + esc(t('rank.bonusShort', { b: g.b })) : ''}${g.sb ? ' · ' + esc(t('season.bonus', { b: g.sb })) : ''}`;
  $('hDetail').innerHTML = `<div class="hgame"><div class="dhead"><h2>${title}</h2><div class="lbl">${head} · ${esc(when(g.t))}</div></div>
    <div id="hgBoards" class="hboards"></div>
    <div class="hgctl"><button class="ghost" id="hgPlay">▶ ${t('h.replay')}</button><span id="hgClock" class="lbl"></span></div></div>`;
  // vaste openingen van deze speler (zelfde eerste woorden in 3+ bewaarde potjes)
  const myR = routines((st?.hist?.games || []).map(x => x.me || {}));
  const draw = upto => {
    if (!$('hgBoards')) return;
    $('hgBoards').innerHTML = boardHtml(g.me, who, (solo ? '' : esc(g.r[0]) + ' · ') + result(g.me), upto, g.ac, myR)
      + (solo ? '' : boardHtml(g.op, opp, esc(g.r[1]) + ' · ' + result(g.op), upto, g.opac || (g.ac ? [] : null)));
  };
  draw(Infinity);
  $('hgPlay').onclick = () => {
    if (timer) { stopReplay(); $('hgClock').textContent = ''; draw(Infinity); return; }
    const end = Math.max(...[...g.me.ts, ...(g.op?.ts || []), 1000]) + 500;
    const speed = Math.max(1, end / 12000); // hele potje in hooguit ~12 s
    const t0 = performance.now();
    timer = setInterval(() => {
      if (!$('hgClock')) return stopReplay();
      const el = (performance.now() - t0) * speed;
      draw(el); $('hgClock').textContent = sec(Math.min(el, end - 500)) + (speed > 1 ? ` · ${dec1(speed)}×` : '');
      if (el >= end) stopReplay();
    }, 50);
  };
}
