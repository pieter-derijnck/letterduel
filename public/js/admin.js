/**
 * Admin-pagina (#admin): alleen zichtbaar voor admins (de server controleert dat ook).
 * Toont verdachte spelers met redenen en zekerheid, de verdachtste potjes per gok,
 * en knoppen voor time-out, ban, opheffen en "bekeken".
 */
import { $, esc } from './ui/dom.js';
import { t, lang, dec1, errText } from './i18n.js';

let db = null, data = null, open = new Set(), busy = false;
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
  const c = x.eff >= 0.97 ? 'hot' : x.eff >= 0.9 ? 'warm' : '';
  return `<span class="gq ${c}" title="${esc(t('adm.guessTip', { i: x.i + 1, N: x.N, e: Math.round(x.eff * 100), p: Math.round(x.pct * 100) }))}">#${x.i + 1} ${Math.round(x.eff * 100)}%${x.dt != null ? ` · ${dec1(x.dt / 1000)}s` : ''}${x.aw >= 1500 ? ' · 👁' : ''}</span>`;
}
function playerCard(r) {
  const st = r.ban ? (r.ban.until ? t('adm.timeoutUntil', { d: when(r.ban.until) }) : t('adm.banned')) : '';
  const games = r.games.map(g => `<tr><td>${esc(when(g.t))}</td><td>${g.k === 's' ? 'solo' : g.k === 'r' ? 'ranked' : t('hist.private')}${g.on ? ' vs ' + esc(g.on) : ''}</td><td><b>${esc((g.w || '?').toUpperCase())}</b> ${g.solved ? g.n + '/6' : 'X'}</td><td>${g.eff}%</td><td>${g.a.map(guessCell).join(' ')}${g.j ? ` <span class="gq hot">⚡${g.j}</span>` : ''}</td></tr>`).join('');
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
  const sus = data.list.filter(r => r.conf >= data.threshold && !r.seen), rest = data.list.filter(r => !sus.includes(r));
  $('adminBody').innerHTML = `<p class="sub">${t('adm.intro', { mu: data.pop.mu, sd: data.pop.sd, n: data.pop.n, p: data.pending })}</p>
    <h2>${t('adm.sus')} (${sus.length})</h2>${sus.length ? sus.map(playerCard).join('') : `<p class="empty">${t('adm.none')}</p>`}
    <h2>${t('adm.all')}</h2>${rest.map(playerCard).join('') || `<p class="empty">–</p>`}`;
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
