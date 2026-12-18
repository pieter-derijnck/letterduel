/**
 * Admin-pagina (#admin): alleen zichtbaar voor admins (de server controleert dat ook).
 * Toont verdachte spelers met redenen en zekerheid, de verdachtste potjes per gok,
 * en knoppen voor time-out, ban, opheffen en "bekeken".
 */
import { $, esc, modal, closeModal } from './ui/dom.js';
import { recapHtml, seasonName, rankBadge } from './ranks.js';
import { SEASON_BOOST, START_RATING } from './game/logic.js';
import { t, lang, dec1, errText } from './i18n.js';

let db = null, data = null, open = new Set(), openG = new Set(), busy = false, replay = null;
const when = ts => new Date(ts).toLocaleString(lang === 'nl' ? 'nl-BE' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const confCls = c => c >= 70 ? 'hi' : c >= 35 ? 'mid' : 'lo';

export function initAdmin(database) { db = database; }
export async function loadAdmin() {
  if (!db || busy) return;
  busy = true; $('adminBody').innerHTML = `<p class="empty">${t('lb.loading')}</p>`;
  try { data = await db.game('adminReport'); render(); }
  catch (err) { $('adminBody').innerHTML = `<p class="empty">${esc(errText(err))}</p>`; }
  finally { busy = false; }
}

function reason(r) {
  return t('adm.r.' + r.id, r) + ` <span class="lbl">(+${r.w})</span>`;
}
function guessCell(x) {
  if (x.r) return `<span class="gq" title="${esc(t('adm.routineTip'))}">#${x.i + 1} ${t('adm.routine')}</span>`;
  const c = x.eff >= 0.97 ? 'hot' : x.eff >= 0.9 ? 'warm' : '';
  return `<span class="gq ${c}" title="${esc(t('adm.guessTip', { i: x.i + 1, N: x.N, e: Math.round(x.eff * 100), p: Math.round(x.pct * 100) }))}">#${x.i + 1} ${Math.round(x.eff * 100)}%${x.dt != null ? ` · ${dec1(x.dt / 1000)}s` : ''}${x.aw >= 1500 ? ' · 👁' : ''}</span>`;
}
/** Het bord van een verdacht potje: elke gok met kleuren, efficiëntie, denktijd en of het venster weg was. */
function boardHtml(g, upto = Infinity) {
  const b = g.b; if (!b?.g?.length) return `<p class="lbl">${t('adm.noBoard')}</p>`;
  const byI = Object.fromEntries((g.a || []).map(x => [x.i, x]));
  const rows = b.g.map((w, i) => {
    const show = (b.ts[i] ?? 0) <= upto, x = byI[i];
    const tiles = [...w].map((c, j) => `<span class="${show ? 'c' + b.p[i][j] : ''}">${show ? esc(c.toUpperCase()) : ''}</span>`).join('');
    const info = !show ? '' : i === 0 ? `<span class="lbl">${t('adm.opener')}</span>` : x?.r ? `<span class="lbl" title="${esc(t('adm.routineTip'))}">${t('adm.routine')} · ${Math.round(x.eff * 100)}%</span>` : x ? `<span class="gq ${x.eff >= 0.97 ? 'hot' : x.eff >= 0.9 ? 'warm' : ''}">${Math.round(x.eff * 100)}%</span> <span class="lbl">${t('adm.left', { N: x.N })}</span>` : `<span class="lbl">${t('adm.few')}</span>`;
    const tm = show && b.ts[i] != null ? `${dec1(b.ts[i] / 1000)} s${i ? ` (+${dec1((b.ts[i] - (b.ts[i - 1] ?? 0)) / 1000)})` : ''}` : '';
    return `<div class="abrow"><div class="hb">${tiles}</div><span class="lbl tm">${tm}</span>${show && b.aw?.[i] >= 1500 ? `<span class="gq hot">👁 ${dec1(b.aw[i] / 1000)} s ${t('adm.away')}</span>` : ''}${info}</div>`;
  }).join('');
  return `<div class="aboard" data-board="${esc(g.k + ':' + g.id)}">${rows}<button class="ghost" data-replay="${esc(g.k + ':' + g.id)}">▶ ${t('h.replay')}</button></div>`;
}
function playerCard(r) {
  const st = r.ban ? (r.ban.until ? t('adm.timeoutUntil', { d: when(r.ban.until) }) : t('adm.banned')) : '';
  const games = r.games.map((g, gi) => `<tr class="arow-g" data-g="${esc(r.uid)}|${gi}" tabindex="0" title="${esc(t('adm.open'))}"><td>${esc(when(g.t))}</td><td>${g.k === 's' ? 'solo' : g.k === 'r' ? 'ranked' : t('hist.private')}${g.on ? ' vs ' + esc(g.on) : ''}</td><td><b>${esc((g.w || '?').toUpperCase())}</b> ${g.solved ? g.n + '/6' : 'X'}</td><td>${g.eff}%</td><td>${g.a.map(guessCell).join(' ')}${g.j ? ` <span class="gq hot">⚡${g.j}</span>` : ''}</td></tr>${openG.has(r.uid + '|' + gi) ? `<tr class="adetail"><td colspan="5">${boardHtml(g)}</td></tr>` : ''}`).join('');
  return `<div class="acard ${confCls(r.conf)}${r.seen ? ' seen' : ''}" data-uid="${esc(r.uid)}">
    <div class="ahead"><a class="nm" href="#speler/${encodeURIComponent(r.uid)}">${esc(r.name)}</a>${r.admin ? ' <span class="lbl">admin</span>' : ''}
      <div class="conf"><div class="bar"><i style="width:${r.conf}%"></i></div><b>${r.conf}%</b> <span class="lbl">${t('adm.conf')}</span></div></div>
    <div class="lbl">${t('adm.sample', { n: r.n, e: r.eff })}${st ? ' · <b class="bad">' + esc(st) + '</b>' : ''}${r.ban?.reason ? ' · ' + esc(r.ban.reason) : ''}${r.seen ? ' · ' + t('adm.seenAt', { c: r.seen.conf }) : ''}</div>
    ${r.reasons.length ? `<ul class="reasons">${r.reasons.map(x => `<li>${reason(x)}</li>`).join('')}</ul>` : `<p class="lbl">${t('adm.noReasons')}</p>`}
    <details${open.has(r.uid) ? ' open' : ''} data-open="${esc(r.uid)}"><summary>${t('adm.games')}</summary>
      <table class="agames"><tr><th>${t('adm.when')}</th><th>${t('adm.mode')}</th><th>${t('res.word')}</th><th>eff</th><th>${t('adm.perGuess')}</th></tr>${games || `<tr><td colspan="5" class="lbl">–</td></tr>`}</table></details>
    ${r.admin ? '' : `<div class="aact">
      <input class="areason" placeholder="${esc(t('adm.reasonPh'))}" maxlength="200">
      <button class="ghost" data-act="timeout" data-h="24">${t('adm.to24')}</button>
      <button class="ghost" data-act="timeout" data-h="168">${t('adm.to7')}</button>
      <button class="go danger" data-act="ban">${t('adm.ban')}</button>
      ${r.ban ? `<button class="ghost" data-act="unban">${t('adm.unban')}</button>` : ''}
      <button class="ghost" data-act="dismiss">${t('adm.dismiss')}</button></div>`}
  </div>`;
}
function render() {
  if (!data) return;
  stopReplay();
  const sus = data.list.filter(r => r.conf >= data.threshold && !r.seen), rest = data.list.filter(r => !sus.includes(r));
  $('adminBody').innerHTML = `<p class="sub">${t('adm.intro', { mu: data.pop.mu, sd: data.pop.sd, n: data.pop.n, p: data.pending })}</p>
    <h2>${t('adm.sus')} (${sus.length})</h2>${sus.length ? sus.map(playerCard).join('') : `<p class="empty">${t('adm.none')}</p>`}
    <h2>${t('adm.all')}</h2>${rest.map(playerCard).join('') || `<p class="empty">–</p>`}`;
}
// potje aanklikken: bord tonen of verbergen; afspelen volgt de echte tijden
document.addEventListener('click', e => {
  const rb = e.target.closest('[data-replay]');
  if (rb) return startReplay(rb);
  const row = e.target.closest('.arow-g'); if (!row) return;
  const k = row.dataset.g; openG.has(k) ? openG.delete(k) : openG.add(k); stopReplay(); render();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList?.contains('arow-g')) e.target.click(); });
function findGame(key) { for (const r of data?.list || []) for (const g of r.games) if (g.k + ':' + g.id === key) return g; }
function stopReplay() { clearInterval(replay); replay = null; }
function startReplay(btn) {
  stopReplay();
  const key = btn.dataset.replay, g = findGame(key); if (!g) return;
  const end = Math.max(...g.b.ts, 1000) + 800, t0 = performance.now();
  replay = setInterval(() => {
    const el = document.querySelector(`[data-board="${CSS.escape(key)}"]`);
    if (!el) return stopReplay();
    const now = (performance.now() - t0) * 2; // dubbele snelheid
    el.outerHTML = boardHtml(g, now);
    if (now > end) stopReplay();
  }, 100);
}
document.addEventListener('toggle', e => { const u = e.target.dataset?.open; if (u) e.target.open ? open.add(u) : open.delete(u); }, true);
document.addEventListener('click', async e => {
  const b = e.target.closest('.acard [data-act]'); if (!b || !db) return;
  const card = b.closest('.acard'), target = card.dataset.uid, kind = b.dataset.act;
  const why = card.querySelector('.areason')?.value || '';
  if ((kind === 'ban' || kind === 'timeout') && !confirmBox(card, b)) return;
  b.disabled = true;
  try { await db.game('adminAction', { target, kind, hours: +b.dataset.h || undefined, reason: why }); await loadAdmin(); }
  catch (err) { b.disabled = false; card.querySelector('.aact').insertAdjacentHTML('beforeend', `<span class="bad">${esc(errText(err))}</span>`); }
});
// tweede klik bevestigt (geen browser-popups)
function confirmBox(card, b) {
  if (b.dataset.sure) return true;
  card.querySelectorAll('[data-sure]').forEach(x => { delete x.dataset.sure; x.textContent = x.dataset.label; });
  b.dataset.label = b.textContent; b.dataset.sure = '1'; b.textContent = t('adm.sure');
  setTimeout(() => { if (b.isConnected && b.dataset.sure) { delete b.dataset.sure; b.textContent = b.dataset.label; } }, 4000);
  return false;
}

/* ---------- proefrun seizoenseinde (verandert niets) ---------- */
let preview = null;
export async function previewSeason() {
  const box = $('adminSeason');
  box.hidden = false; box.innerHTML = `<p class="empty">${t('lb.loading')}</p>`;
  try { preview = await db.game('adminSeasonPreview'); renderPreview(); }
  catch (err) { box.innerHTML = `<p class="empty">${esc(errText(err))}</p>`; }
}
function renderPreview() {
  const p = preview, M = ['🥇', '🥈', '🥉', '4.', '5.'];
  const list = (m, xs) => `<div><div class="lbl">${esc(t('recap.top', { m: m === 'elo' ? 'Duel' : 'Solo' }))}</div>${xs.length ? `<ol class="rcTop">${xs.map((x, i) => `<li><span>${M[i]}</span> <span class="nm">${esc(x.name)}</span> <b>${esc(x.rating)}</b></li>`).join('')}</ol>` : `<p class="lbl">${t('asp.none')}</p>`}</div>`;
  const col = (r, prev, n) => n ? `${esc(r)} → ${START_RATING}${prev > START_RATING ? ` <span class="gq">×${1 + SEASON_BOOST}</span>` : ''}` : '<span class="lbl">–</span>';
  const rows = p.players.map(x => `<tr><td>${esc(x.name)}${x.banned ? ` <span class="lbl">${t('asp.banned')}</span>` : ''}</td><td>${col(x.elo, x.prevElo, x.games)} <span class="lbl">(${x.games})</span></td><td>${col(x.solo, x.prevSolo, x.soloGames)} <span class="lbl">(${x.soloGames})</span></td>
    <td>${(x.recap?.badges || []).map(b => ['🥇', '🥈', '🥉'][b.p - 1] + (b.m === 'elo' ? ' duel' : ' solo')).join(' ') || ''}</td><td>${x.recap ? `<button class="ghost sm" data-recap="${esc(x.uid)}">${t('asp.popup')}</button>` : ''}</td></tr>`).join('');
  $('adminSeason').innerHTML = `<div class="acard"><div class="arow"><h2>${esc(t('asp.title', { s: seasonName(p.season) }))}</h2><button class="ghost" id="aspClose">✕</button></div>
    <p class="sub" style="margin:0">${esc(t('asp.intro', { n: p.players.length, w: p.writes }))}</p>
    <div class="rcTops">${list('elo', p.top5.elo)}${list('solo', p.top5.solo)}</div>
    ${p.players.length ? `<table class="aspTable"><thead><tr><th>${t('asp.player')}</th><th>Duel</th><th>Solo</th><th>Badges</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="lbl">${t('asp.nobody')}</p>`}</div>`;
}
document.addEventListener('click', e => {
  if (e.target.id === 'aspClose') { $('adminSeason').hidden = true; return; }
  const id = e.target.closest?.('[data-recap]')?.dataset.recap;
  if (!id || !preview) return;
  const x = preview.players.find(y => y.uid === id);
  modal(recapHtml({ uid: id, recap: x.recap, prevElo: x.prevElo, prevSolo: x.prevSolo }, SEASON_BOOST, START_RATING) + `<p class="lbl" style="margin:0;text-align:center">${t('asp.only')}</p>`);
  $('recapOk').onclick = () => closeModal();
});
