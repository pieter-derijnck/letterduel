/**
 * Letterduel — hoofdbestand van de front-end.
 * UI, routing en het speelbord. Alle spelregels die tellen (woord, gokken, tijd,
 * punten, ELO, matchmaking) beslist de spelmotor via `db.game(...)`: op de server,
 * of in de lokale testmodus in de browser. Zo kan niemand vals spelen.
 */
import { connect } from './api/index.js';
import { loadWords } from './game/words.js';
import { DUEL_MS, START_RATING, evalGuess, points, dayId, dailyOrder, ACH } from './game/logic.js';
import { $, esc, fmt, modal, closeModal } from './ui/dom.js';
import { planBotGame, botState } from './game/bot.js';
import { t, lang, setLang, applyStatic, onLangChange, errText, dec1 } from './i18n.js';
import { explainHtml, pointsLine } from './explain.js';
import { initCompare, openCompare, compareLink, refreshCompare } from './compare.js';
import { rankBadge, recapHtml, cheaterBadge, seasonLine, seasonBadges, achText, levelName, showcaseHtml } from './ranks.js';
import { play, playGuess, soundOn, setSound } from './sound.js';
import { initShield } from './shield.js';
import { initAdmin, loadAdmin, previewSeason } from './admin.js';
import { rankOf, SEASON_BOOST } from './game/logic.js';
import { setupHistory, renderHistory } from './history.js';

let VALID = new Set(), ANS = [];
let db = null, auth = null, mode = null, myId = null, me = null;
let players = new Map(), matches = [], reqIn = [], reqOut = [], lobby = null, matchesLoaded = false;
let searching = null, game = null, lbMode = 'elo';
let unsubs = [], hist = null;
let playersLoaded = false, profileId = null, profUnsub = null, profHist = null, profPlayer = null; // bekeken spelersprofiel
const handled = new Set();

/* ---------- routing ---------- */
function show(v) {
  if (game && v !== 'game') return;
  // Ranglijst: links de lijst, rechts het profiel van wie je aanklikt.
  // Profiel ('geschiedenis'): hetzelfde profielpaneel, maar alleen jij en over de volle breedte.
  const page = v === 'geschiedenis' ? 'ranglijst' : v;
  // Nieuwe pagina: bovenaan beginnen (anders start een potje half weggescrold op gsm).
  if ($('v-' + page)?.hidden) scrollTo(0, 0);
  document.documentElement.classList.toggle('ingame', page === 'game');
  for (const s of ['spelen', 'ranglijst', 'vrienden', 'vergelijk', 'admin', 'game']) $('v-' + s).hidden = s !== page;
  $('v-ranglijst').classList.toggle('profPage', v === 'geschiedenis');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
}
function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('speler/')) { openProfile(decodeURIComponent(h.slice(7))); return show('ranglijst'); }
  if (h.startsWith('vergelijk')) { const [a, b] = h.split('/').slice(1).map(x => x ? decodeURIComponent(x) : null); show('vergelijk'); return openCompare(a, b); }
  if (h === 'geschiedenis') openProfile(null);
  if (h === 'admin' && isAdmin) { show('admin'); return loadAdmin(); }
  show(['ranglijst', 'geschiedenis', 'vrienden'].includes(h) ? h : 'spelen');
}
const profLink = id => '#speler/' + encodeURIComponent(id);
/** Profiel van een speler openen (null = jezelf): grafiek, stats en potjes. */
function openProfile(uid) {
  if (uid === myId) uid = null;
  if (uid === profileId && (uid === null || profUnsub)) return renderProfile();
  profUnsub?.(); profUnsub = null; profHist = null; profPlayer = null; profileId = uid;
  if (uid && db && myId) {
    const a = db.doc('history/' + uid).onSnapshot(s => { if (profileId === uid) { profHist = s.exists ? s.data() : null; renderProfile(); } }, () => {});
    const b = db.doc('players/' + uid).onSnapshot(s => { if (profileId === uid) { profPlayer = s.exists ? s.data() : null; renderProfile(); } }, () => {});
    profUnsub = () => { a(); b(); };
  }
  renderProfile();
}
function profState() {
  const self = !profileId;
  const pl = self ? me : (profPlayer || players.get(profileId) || null);
  const uid = profileId || myId;
  const rank = lbList().findIndex(([id]) => id === uid) + 1 || null;
  return { self, uid, loading: !!myId && !pl, hist: self ? hist : profHist, me: pl, name: pl?.name || t('player'), extra: (self ? '' : friendBtn(profileId)) + (myId ? `<a class="btnlink ghost" href="${compareLink(myId, self ? '' : profileId)}">${t('cmp.btn')}</a>` : ''), mode: lbMode, rank };
}
function renderProfile() { renderHistory(profState()); markSelected(); }
addEventListener('hashchange', route);
// De eerste route() staat onderaan, als alle functies en variabelen bestaan.

/* ---------- inloggen ---------- */
function askLogin(err = '') {
  const pw = auth.needsPassword;
  modal(`<h2>${pw ? t('login.title') : t('login.pick')}</h2>
  <p class="sub" style="margin:0">${pw ? t('login.text') : t('login.localText')}</p>
  <form id="lf">
    <input id="lName" maxlength="16" placeholder="${t('login.name')}" autocomplete="username">
    ${pw ? '<input id="lPw" type="password" placeholder="' + t('login.pw') + '" autocomplete="current-password" style="margin-top:8px">' : ''}
    <div id="lErr" class="lbl" style="color:var(--acc);margin:6px 0">${esc(err)}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="go" style="flex:1" data-act="login">${pw ? t('login.go') : t('login.play')}</button>
      ${pw ? '<button class="ghost" style="flex:1" data-act="register">' + t('login.register') + '</button>' : ''}
    </div>
  </form>
  <div id="gWrap" hidden><div class="lbl" style="text-align:center;margin:12px 0 8px">${t('login.or')}</div><div id="gBtn" style="display:flex;justify-content:center"></div></div>`);
  if (auth.googleClientId) showGoogleButton();
  let act = 'login';
  $('lf').querySelectorAll('[data-act]').forEach(b => b.onclick = () => { act = b.dataset.act; });
  $('lf').onsubmit = async e => {
    e.preventDefault();
    const name = $('lName').value.trim(), password = pw ? $('lPw').value : '';
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { $('lErr').textContent = t('login.badName'); return; }
    if (pw && password.length < 6) { $('lErr').textContent = t('login.shortPw'); return; }
    try {
      const user = await (act === 'register' ? auth.register({ name, password }) : auth.login({ name, password }));
      closeModal();
      startSession(user);
    } catch (err) {
      $('lErr').textContent = err.code === 'name_taken' ? t('login.taken')
        : err.code === 'bad_login' ? t('login.bad')
        : t('err.generic') + errText(err);
    }
  };
}
/* ---------- inloggen met Google ---------- */
let gisReady = null;
function loadGis() {
  return gisReady ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = ok; s.onerror = () => { gisReady = null; fail(new Error(t('login.googleDown'))); };
    document.head.appendChild(s);
  });
}
async function showGoogleButton() {
  const cid = await auth.googleClientId();
  if (!cid || !$('gBtn')) return;
  try { await loadGis(); } catch { return; }
  if (!$('gBtn')) return;
  google.accounts.id.initialize({ client_id: cid, callback: onGoogle, ux_mode: 'popup' });
  google.accounts.id.renderButton($('gBtn'), { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', locale: lang });
  $('gWrap').hidden = false;
}
async function onGoogle({ credential }) {
  try {
    const r = await auth.loginGoogle({ credential });
    if (r.needName) return askGoogleName(credential, r.suggestion);
    closeModal(); startSession(r);
  } catch (err) { if ($('lErr')) $('lErr').textContent = t('login.googleFail') + errText(err); }
}
function askGoogleName(credential, suggestion, err = '') {
  modal(`<h2>${t('login.pick')}</h2>
  <p class="sub" style="margin:0">${t('login.googleText')}</p>
  <form id="gf">
    <input id="gName" maxlength="16" placeholder="${t('login.name')}" value="${esc(suggestion || '')}">
    <div id="gErr" class="lbl" style="color:var(--acc);margin:6px 0">${esc(err)}</div>
    <button class="go" style="width:100%">${t('login.play')}</button>
  </form>`);
  $('gf').onsubmit = async e => {
    e.preventDefault();
    const name = $('gName').value.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { $('gErr').textContent = t('login.badName'); return; }
    try {
      const user = await auth.loginGoogle({ credential, name });
      closeModal(); startSession(user);
    } catch (err) {
      if (err.code === 'bad_google') return askLogin(t('login.googleExpired'));
      $('gErr').textContent = err.code === 'name_taken' ? t('login.taken') : t('err.generic') + errText(err);
    }
  };
}
async function logout() {
  if (game) return;
  globalThis.google?.accounts?.id?.disableAutoSelect();
  unsubs.forEach(u => u()); unsubs = [];
  await auth.logout();
  myId = me = hist = null; playersLoaded = false; players = new Map(); matches = []; reqIn = []; reqOut = [];
  profUnsub?.(); profUnsub = null; profileId = null;
  renderMe(); renderLB(); renderFriends(); renderMatches(); renderProfile();
  askLogin();
}

/* ---------- rendering ---------- */
const pname = id => players.get(id)?.name || t('player');
/** Gemiddelden over ranked duels: punten per duel en pogingen per geraden woord. */
const avgPts = p => p?.games && p.ptsSum != null ? Math.round(p.ptsSum / p.games) : null;
const avgGuesses = p => p?.solvedN ? dec1(p.guessSum / p.solvedN) : null;
function renderMe() {
  if (!me) { $('who').textContent = myId ? t('who.loading') : t('who.out'); return; }
  $('who').innerHTML = `<b>${esc(me.name)}</b>${mode === 'local' ? ` <span class="lbl">${t('who.local')}</span>` : ''} · <a href="#" id="logout" style="color:var(--mute)">${t('who.logout')}</a>`;
  $('logout').onclick = e => { e.preventDefault(); logout(); };
  $('myElo').textContent = me.elo; $('mySolo').textContent = me.solo;
  $('duelStats').textContent = me.games
    ? t('stats.duels', { n: me.games, w: me.w, l: me.l, d: me.d }) + (avgPts(me) != null ? t('stats.avg', { p: avgPts(me) }) : '') + (avgGuesses(me) ? t('stats.avgG', { g: avgGuesses(me) }) : '')
    : t('stats.noDuels');
  $('soloStats').textContent = me.soloGames ? t('stats.solo', { n: me.soloGames, w: me.soloWins, b: me.soloBest }) : t('stats.noSolo');
}
const lbPlayed = p => lbMode === 'elo' ? (p.seasonGames ?? p.games) > 0 : (p.seasonSoloGames ?? p.soloGames) > 0;
function lbList() { return [...players.entries()].filter(([, p]) => !p.banned && lbPlayed(p)).sort((a, b) => b[1][lbMode] - a[1][lbMode]); }
/** Weergave: gerankte spelers met plaats, gebande spelers ertussen op hun rating maar zonder plaats (telt niet mee). */
function lbRows() {
  const ranked = lbList().map((e, i) => [...e, i + 1]);
  const banned = [...players.entries()].filter(([, p]) => p.banned && lbPlayed(p)).map(e => [...e, null]);
  return [...ranked, ...banned].sort((a, b) => b[1][lbMode] - a[1][lbMode] || (a[2] == null) - (b[2] == null));
}
function renderLB() {
  $('lbSeason').textContent = seasonLine();
  const q = $('lbSearch').value.trim().toLowerCase();
  const list = lbRows().filter(([, p]) => !q || p.nameL?.includes(q) || p.name.toLowerCase().includes(q));
  $('lb').innerHTML = list.length
    ? list.map(([id, p, rk]) => `<a class="lbrow${id === myId ? ' me' : ''}${p.banned ? ' cheat' : ''}" href="${profLink(id)}" data-id="${esc(id)}"><span class="rk">${rk ?? '–'}</span><span class="nm">${esc(p.name)}${p.banned ? cheaterBadge('sm') : seasonBadges(p, lbMode, true) + rankBadge(p[lbMode], 'sm')}</span><span class="v">${esc(p[lbMode])}</span></a>`).join('')
    : `<p class="empty">${t(myId && !playersLoaded ? 'lb.loading' : q ? 'fr.noPlayers' : 'lb.empty')}</p>`;
  markSelected();
}
function markSelected() {
  const uid = profileId || myId;
  document.querySelectorAll('#lb .lbrow').forEach(r => r.classList.toggle('sel', r.dataset.id === uid));
}
function relation(id) {
  for (const r of reqOut) if (r.to === id) return r.status === 'accepted' ? 'friend' : 'sent';
  for (const r of reqIn) if (r.from === id) return r.status === 'accepted' ? 'friend' : 'pending';
  return null;
}
function friendBtn(id) {
  if (!me || id === myId) return '';
  const rel = relation(id);
  if (rel === 'friend') return `<button class="ghost" data-ch="${esc(id)}">${t('fr.challenge')}</button>`;
  if (rel === 'sent') return `<span class="lbl">${t('fr.sent')}</span>`;
  if (rel === 'pending') return `<button class="go" data-acc="${esc(id)}">${t('fr.accept')}</button>`;
  return `<button class="ghost" data-add="${esc(id)}">${t('fr.add')}</button>`;
}
const friendIds = () => [...reqOut.filter(r => r.status === 'accepted').map(r => r.to), ...reqIn.filter(r => r.status === 'accepted').map(r => r.from)];
function renderFriends() {
  const fr = friendIds();
  const item = id => { const p = players.get(id) || {}; return `<div class="item"><a class="nm plink" href="${profLink(id)}">${esc(p.name || t('player'))}</a><span class="meta">${esc(p.elo ?? START_RATING)} ELO · solo ${esc(p.solo ?? START_RATING)}</span><button class="go" data-ch="${esc(id)}">${t('fr.challenge')}</button><button class="ghost" data-rm="${esc(id)}" aria-label="${t('fr.remove')}">✕</button></div>`; };
  $('friends').innerHTML = fr.length ? fr.map(item).join('') : `<p class="empty">${t('fr.none')}</p>`;
  $('friendQuick').innerHTML = fr.slice(0, 3).map(id => `<div class="item"><span class="nm">${esc(pname(id))}</span><button class="go" data-ch="${esc(id)}">${t('fr.challenge')}</button></div>`).join('');
  const pend = reqIn.filter(r => r.status === 'pending');
  $('reqs').innerHTML = pend.length ? pend.map(r => `<div class="item"><span class="nm">${esc(pname(r.from))}</span><button class="go" data-acc="${esc(r.from)}">${t('fr.accept')}</button><button class="ghost" data-dec="${esc(r.from)}">${t('fr.decline')}</button></div>`).join('') : `<p class="empty">${t('fr.noReq')}</p>`;
  $('reqBadge').textContent = pend.length ? `(${pend.length})` : '';
  renderSearch(); renderLB(); if (profileId) renderProfile();
}
function renderSearch() {
  const q = $('search').value.trim().toLowerCase();
  const res = [...players.entries()].filter(([id, p]) => id !== myId && (!q || p.nameL?.includes(q))).slice(0, 12);
  $('results').innerHTML = res.length ? res.map(([id, p]) => `<div class="item"><a class="nm plink" href="${profLink(id)}">${esc(p.name)}</a><span class="meta">${esc(p.elo)} ELO</span>${friendBtn(id)}</div>`).join('') : `<p class="empty">${t('fr.noPlayers')}</p>`;
}
$('search').oninput = renderSearch;

let seenInv = null;
function renderMatches() {
  const now = Date.now();
  const inv = matches.filter(m => m.status === 'invite' && m.by !== myId && now - m.createdAt < 600000);
  // geluidje bij een nieuwe uitdaging of rematch (niet bij het eerste laden)
  const fresh = seenInv ? inv.find(m => !seenInv.has(m.id)) : null;
  if (fresh) { play('invite'); if (location.hash && location.hash !== '#spelen') toast(t(fresh.rematchOf ? 'inv.rematchToast' : 'inv.toast', { name: pname(fresh.by) })); }
  if (matchesLoaded) seenInv = new Set(inv.map(m => m.id));
  $('invites').innerHTML = inv.map(m => `<div class="invite"><span style="flex:1">${m.rematchOf ? t(m.mode === 'ranked' ? 'inv.rematchR' : 'inv.rematch', { name: esc(pname(m.by)) }) : t('inv.challenges', { name: esc(pname(m.by)) })}</span><button data-ia="${esc(m.id)}">${t('inv.play')}</button><button class="ghost" data-id="${esc(m.id)}">${t('inv.no')}</button></div>`).join('');
  const out = matches.filter(m => m.status === 'invite' && m.by === myId && now - m.createdAt < 600000);
  $('outgoing').innerHTML = out.map(m => `<div class="item"><span class="nm">${t('inv.waiting', { name: esc(pname(m.players.find(x => x !== myId))) })}</span><button class="ghost" data-ic="${esc(m.id)}">${t('inv.cancel')}</button></div>`).join('');
  const done = matches.filter(m => m.status === 'done' && m.res).slice(0, 10);
  $('history').innerHTML = done.length ? done.map(m => {
    const o = m.players.find(x => x !== myId), a = m.res[myId] ?? 0, b = m.res[o] ?? 0;
    const r = a > b ? t('hist.won') : a < b ? t('hist.lost') : t('hist.draw');
    return `<div class="item"><span class="nm">${t('hist.vs', { r, name: esc(pname(o)) })}</span><span class="meta">${esc(a)} – ${esc(b)} · ${m.mode === 'ranked' ? 'ranked' : t('hist.private')}${m.mode === 'ranked' && m.delta?.[myId] != null ? ` (${m.delta[myId] >= 0 ? '+' : ''}${esc(m.delta[myId])} ELO)` : ''} · ${t('hist.word')} ${esc((m.word || '?').toUpperCase())}</span></div>`;
  }).join('') : `<p class="empty">${t('hist.none')}</p>`;
}

/* ---------- knoppen (event delegation) ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !db || !myId) return;
  const d = b.dataset;
  try {
    if (d.add) { b.disabled = true; await db.collection('requests').add({ from: myId, to: d.add, status: 'pending', at: Date.now() }); }
    else if (d.acc) { const r = reqIn.find(x => x.from === d.acc); b.disabled = true; if (r) await db.doc('requests/' + r.id).update({ status: 'accepted' }); }
    else if (d.dec || d.rm) { const id = d.dec || d.rm; for (const r of [...reqIn.filter(x => x.from === id), ...reqOut.filter(x => x.to === id)]) await db.doc('requests/' + r.id).delete(); }
    else if (d.ch) { b.disabled = true; await db.game('challenge', { to: d.ch }); location.hash = '#spelen'; }
    else if (d.ia) { b.disabled = true; await db.game('respond', { mid: d.ia, answer: 'accept' }); }
    else if (d.id) { await db.game('respond', { mid: d.id, answer: 'decline' }); }
    else if (d.ic) { await db.game('respond', { mid: d.ic, answer: 'cancel' }); }
  } catch (err) { toast(t('err.generic') + errText(err)); }
});
function toast(t) { $('queueInfo').textContent = t; }
/** Pop-up rechtsonder voor een nieuw achievement. */
function achPop(list) {
  list.slice(0, 3).forEach(([id, l], k) => {
    const a = ACH.find(x => x.id === id); if (!a) return;
    const [name, desc] = achText(a, a.lv[l - 1]);
    setTimeout(() => {
      const el = document.createElement('div'); el.className = 'achPop l' + l; el.setAttribute('role', 'status');
      el.innerHTML = `<span class="ach l${l}"><span class="ai">${a.icon}</span><span class="alv">${l}</span></span><div><div class="lbl">${t(l > 1 ? 'ach.up' : 'ach.new')}</div><b>${esc(name)} · ${esc(t('ach.level', { l }))} ${esc(levelName(l))}</b><div class="lbl">${esc(desc)}</div></div>`;
      document.body.appendChild(el); play('invite');
      setTimeout(() => el.classList.add('out'), 4500); setTimeout(() => el.remove(), 5200);
    }, k * 1200);
  });
}
// eigen profiel: achievement aanklikken = uitlichten (max 3)
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pin]'); if (!b || !me || !db) return;
  const id = b.dataset.pin, cur = (me.show || []).filter(x => me.al?.[x]);
  const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
  if (next.length > 3) return toastPin(t('ach.pinFull'));
  b.disabled = true;
  try { await db.game('setShowcase', { ids: next }); } catch (err) { toastPin(t('err.generic') + errText(err)); }
  finally { b.disabled = false; }
});
function toastPin(msg) { const h = document.querySelector('.achhint'); if (h) { h.textContent = msg; h.classList.add('warn'); setTimeout(() => { h.textContent = t('ach.pinHint'); h.classList.remove('warn'); }, 2500); } }
/** Uitgelichte achievements van je tegenstander naast zijn naam. */
function renderOppAch(uid) { const el = $('oppAch'); if (el) el.innerHTML = uid ? showcaseHtml(players.get(uid)) : ''; }

/* ---------- matchmaking (de spelmotor koppelt spelers) ---------- */
const duelWord = () => ANS[Math.floor(Math.random() * Math.floor(ANS.length * 0.6))]; // alleen voor het botduel
async function findMatch() {
  if (!me || searching || game) return;
  $('findBtn').disabled = true; toast(t('q.searching'));
  try {
    const r = await db.game('queue');
    if (r.mid) { toast(t('q.found')); $('findBtn').disabled = false; return; }
    let t0 = Date.now(), beat = Date.now();
    searching = setInterval(() => {
      // Je plek in de wachtrij elke 20 s vernieuwen (vooral tijdens een botduel).
      if (Date.now() - beat > 20000) { beat = Date.now(); db.game('heartbeat').catch(() => {}); }
      if (game?.mode === 'bot') {
        t0 = Date.now();
        queueNote(t('q.inQueue'));
        return;
      }
      const left = 60000 - (Date.now() - t0);
      if (left <= 0) cancelSearch(); else toast(t('q.left', { t: fmt(left) }));
    }, 500);
    $('cancelBtn').hidden = false;
  } catch (err) { toast(t('q.fail')); $('findBtn').disabled = false; }
}
function queueNote(t) { $('gQueue').hidden = !t; $('gQueueTxt').textContent = t || ''; }
async function cancelSearch(silent) {
  clearInterval(searching); searching = null; $('cancelBtn').hidden = true; $('findBtn').disabled = false; queueNote('');
  if (!silent) toast(t('q.nobody'));
  await db.game('unqueue').catch(() => {});
}
$('findBtn').onclick = findMatch;
$('cancelBtn').onclick = () => { cancelSearch(true); toast(''); };
$('gQueueStop').onclick = () => { cancelSearch(true); toast(''); };

/* ---------- duels volgen ---------- */
const pRef = (mid, uid) => db.doc(`matches/${mid}/p/${uid}`);
async function onMatches() {
  renderMatches();
  for (const m of matches) {
    if (game?.mid === m.id) {
      if (m.status === 'done' && !game.settled) showMatchResult(m);
      continue;
    }
    if (m.status !== 'live' || handled.has(m.id)) continue;
    handled.add(m.id);
    const s = await pRef(m.id, myId).get().catch(() => null);
    // Al eerder begonnen (bv. pagina herladen): terug in hetzelfde duel, de klok loopt gewoon door.
    if (s?.exists) {
      if (game?.mode === 'bot') { closeModal(); endGame(); }
      if (!game) resumeDuel(m);
      continue;
    }
    if (game?.mode === 'bot') { closeModal(); endGame(); toast(t('q.botStopped')); }
    if (game) { db.game('quit', { mid: m.id }).catch(() => {}); continue; }
    if (searching) cancelSearch(true);
    startDuel(m);
  }
}
async function showMatchResult(m) {
  const g = game;
  g.settled = true; g.done = true; g.live = false;
  clearInterval(g.timer); $('quitBtn').hidden = true;
  const o = m.players.find(x => x !== myId);
  const [a, b] = await Promise.all([pRef(m.id, myId).get(), pRef(m.id, o).get()]).catch(() => [null, null]);
  if (game !== g) return;
  const delta = m.delta?.[myId] ?? 0;
  showResult({
    word: m.word || '?', oppName: pname(o), A: m.res?.[myId] ?? 0, B: m.res?.[o] ?? 0,
    pa: a?.exists ? a.data() : null, pb: b?.exists ? b.data() : null, rematch: { to: o, mid: m.id },
    note: m.mode === 'ranked' ? deltaNote(delta, 'ELO', m.bonus?.[myId], null, m.elo?.[myId], m.sbonus?.[myId]) : `<div class="lbl">${t('res.noElo')}</div>`,
  });
}
/** ELO-verandering, met reeksbonus en een eventuele nieuwe rang. */
function deltaNote(delta, unit, bonus, streak, before, sbonus) {
  let h = `<div class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta} ${unit}</div>`;
  if (sbonus) h += `<div class="lbl seasonNote">${t('season.bonus', { b: sbonus })}</div>`;
  if (bonus) h += `<div class="lbl streakNote">${streak ? t('rank.bonus', { b: bonus, n: streak }) : t('rank.bonusShort', { b: bonus })}</div>`;
  if (before != null && rankOf(before) !== rankOf(before + delta)) h += `<div class="lbl rankUp">${t('rank.newRank')} ${rankBadge(before + delta)}</div>`;
  return h;
}
function showResult({ word, oppName, A, B, pa, pb, note, rematch }) {
  word = word.toUpperCase();
  const title = A > B ? t('res.won') : A < B ? t('res.lost') : t('res.draw');
  play(A > B ? 'win' : A < B ? 'lose' : 'draw');
  const line = p => p?.solved ? t('res.line', { n: p.n, s: dec1(p.ms / 1000) }) : p?.left ? t('res.quit') : t('res.notSolved');
  modal(`<h2>${title}</h2><div class="lbl">${t('res.word')} <b style="color:var(--ink)">${esc(word)}</b></div>
  <div class="vs"><div><div class="lbl">${t('res.you')}</div><div class="pts">${A}</div><div class="lbl">${line(pa)}</div><div class="lbl calc">${pointsLine(pa)}</div></div><div class="lbl">vs</div><div><div class="lbl">${esc(oppName)}</div><div class="pts">${B}</div><div class="lbl">${line(pb)}</div><div class="lbl calc">${pointsLine(pb)}</div></div></div>
  ${note}
  <div class="resBtns">${rematch ? `<button class="go" id="rematchBtn">↻ ${t('res.rematch')}</button>` : ''}<button class="${rematch ? 'ghost' : 'go'}" id="okBtn">${t('res.next')}</button></div>`);
  $('okBtn').onclick = () => { closeModal(); endGame(); };
  if (rematch) $('rematchBtn').onclick = async () => {
    $('rematchBtn').disabled = true;
    closeModal(); endGame(); location.hash = '#spelen';
    try { const r = await db.game('challenge', { to: rematch.to, rematch: rematch.mid }); if (!r?.live) toast(t('res.rematchSent', { name: pname(rematch.to) })); }
    catch (err) { toast(t('err.generic') + errText(err)); }
  };
}

initShield(() => !!game && game.live && !game.done);
/* hoe lang het venster weg was sinds de vorige gok (voor de anti-cheat) */
const away = { acc: 0, from: null };
const goAway = () => { if (away.from == null) away.from = Date.now(); };
const comeBack = () => { if (away.from != null) { away.acc += Date.now() - away.from; away.from = null; } };
addEventListener('blur', goAway); addEventListener('focus', comeBack);
document.addEventListener('visibilitychange', () => (document.hidden ? goAway() : comeBack()));
function takeAway() { comeBack(); const a = away.acc; away.acc = 0; if (!document.hasFocus()) away.from = Date.now(); return a; }

/* ---------- admin en schorsing ---------- */
let isAdmin = false;
function onHello(r) {
  isAdmin = !!r?.admin;
  $('navAdmin').hidden = !isAdmin;
  if (isAdmin) { $('admBadge').textContent = r.admin.flags ? `(${r.admin.flags})` : ''; initAdmin(db); if (location.hash === '#admin') route(); }
  if (r?.ban) { $('warn').hidden = false; $('warn').textContent = r.ban.until ? t('ban.timeout', { d: new Date(r.ban.until).toLocaleString(lang === 'nl' ? 'nl-BE' : 'en-GB') }) + (r.ban.reason ? ' ' + t('ban.reason', { r: r.ban.reason }) : '') : t('ban.perm') + (r.ban.reason ? ' ' + t('ban.reason', { r: r.ban.reason }) : ''); }
}
$('admReload').onclick = () => loadAdmin();
$('admSeason').onclick = () => previewSeason();

/* ---------- seizoensoverzicht: één keer na een seizoenswissel ---------- */
let recapShown = null;
function showRecap() {
  if (!me?.recap || recapShown === me.recap.s || game || !$('overlay').hidden) return;
  recapShown = me.recap.s;
  modal(recapHtml({ ...me, uid: myId }, SEASON_BOOST, START_RATING));
  $('recapOk').onclick = () => { closeModal(); db.game('seenRecap').catch(() => {}); };
}

/* ---------- het speelbord ---------- */
const KB = ['qwertyuiop', 'asdfghjkl', '>zxcvbnm<'];
function buildBoard() {
  $('board').innerHTML = Array.from({ length: 6 }, () => `<div class="r">${'<div class="t"></div>'.repeat(5)}</div>`).join('');
  $('kb').innerHTML = KB.map(r => `<div>${[...r].map(k => k === '>' ? `<button class="w" data-k="enter">${t('kb.enter')}</button>` : k === '<' ? `<button class="w" data-k="back" aria-label="${t('kb.back')}">⌫</button>` : `<button data-k="${k}">${k}</button>`).join('')}</div>`).join('');
}
function paintRow(i) {
  const row = $('board').children[i]; if (!row) return;
  const g = game.guesses[i], p = game.pats[i], cur = i === game.guesses.length ? game.cur : '';
  [...row.children].forEach((t, j) => {
    const ch = g ? g[j] : cur[j] || '';
    t.textContent = ch;
    t.className = 't' + (p ? ' c' + p[j] : ch ? ' f' : '');
  });
}
function paintKeys() {
  const best = {};
  game.guesses.forEach((g, i) => [...g].forEach((c, j) => { best[c] = Math.max(best[c] ?? -1, +game.pats[i][j]); }));
  $('kb').querySelectorAll('[data-k]').forEach(b => { const v = best[b.dataset.k]; b.className = (b.dataset.k.length > 1 ? 'w' : '') + (v !== undefined ? ' c' + v : ''); });
}
function say(t) { $('msg').textContent = t; }
function newGame(o) {
  game = { guesses: [], pats: [], cur: '', done: false, start: 0, timer: null, ...o };
  away.acc = 0; away.from = document.hasFocus() && !document.hidden ? null : Date.now();
  buildBoard(); show('game'); say('');
  $('gPts').textContent = ''; $('side').hidden = soloLike(game);
  setModeLabel();
  $('quitBtn').hidden = false; $('clock').classList.remove('low'); $('clockLbl').textContent = '';
  syncTyper(); focusTyper();
}
function setModeLabel() {
  if (!game) return;
  $('gMode').textContent = game.mode === 'daily' ? t('g.daily') : game.mode === 'solo' ? t('g.solo', { r: game.rating }) : game.mode === 'ranked' ? t('g.ranked') : game.mode === 'bot' ? t('g.bot', { lvl: t('bot.' + game.level) }) : t('g.private');
}
function setClockLbl() {
  const g = game; if (!g?.clockKind) return;
  $('clockLbl').textContent = g.clockKind === 'time' ? t('g.timeUpLbl')
    : t(g.clockKind === 'solved' ? 'g.youSolved' : g.clockKind === 'quit' ? 'g.youQuit' : 'g.youDone') + fmtTime(Math.min(DUEL_MS, g.ms)) + t('g.stillOn');
}
function startDuel(m) {
  if (game) return;
  const o = m.players.find(x => x !== myId);
  newGame({ mode: m.mode, mid: m.id, m, opp: o });
  play('found');
  $('oppName').textContent = pname(o); renderOppAch(o); $('oppState').textContent = t('game.guessing'); renderMini(null); spectateLabel(false);
  game.unsub = pRef(m.id, o).onSnapshot(s => { if (!game || game.mid !== m.id) return; renderMini(s.exists ? s.data() : null); }, () => {});
  let c = 3; say(t('g.ready')); $('clock').textContent = '3';
  const g = game;
  const cd = setInterval(async () => {
    if (game !== g) return clearInterval(cd);
    c--; if (c > 0) { $('clock').textContent = c; return; }
    clearInterval(cd);
    // Pas nu start jouw klok op de server.
    const r = await db.game('start', { mid: m.id }).catch(err => ({ err }));
    if (game !== g) return;
    if (r.err && isLost(r.err)) return duelLost(r.err);
    if (!r.started) { g.done = true; $('quitBtn').hidden = true; say(t('g.late')); return; }
    say(t('g.go')); begin();
  }, 1000);
}
/** Bord vullen met gokken die al gedaan waren (na herladen). */
function restoreBoard(guesses, rows) {
  game.guesses = guesses.slice(0, rows.length); game.pats = rows.slice(0, game.guesses.length);
  for (let i = 0; i < game.guesses.length; i++) paintRow(i);
  paintKeys();
}
async function resumeDuel(m) {
  const o = m.players.find(x => x !== myId);
  newGame({ mode: m.mode, mid: m.id, m, opp: o });
  $('oppName').textContent = pname(o); renderOppAch(o); $('oppState').textContent = t('game.guessing'); renderMini(null); spectateLabel(false);
  const g = game;
  g.unsub = pRef(m.id, o).onSnapshot(s => { if (!game || game.mid !== m.id) return; renderMini(s.exists ? s.data() : null); }, () => {});
  const r = await db.game('resume', { mid: m.id }).catch(err => ({ err }));
  if (game !== g) return;
  if (r.err) { if (isLost(r.err)) return duelLost(r.err); return say(t('err.generic') + errText(r.err)); }
  restoreBoard(r.guesses || [], r.rows || []);
  if (r.done) {
    // Jij was al klaar: wachtscherm met je eindtijd, de klok van het duel loopt door, en meekijken.
    begin(r.elapsed); g.live = false; g.done = true; g.ms = r.ms ?? r.elapsed; $('quitBtn').hidden = true;
    const mine = { solved: r.solved, n: g.guesses.length, ms: Math.min(DUEL_MS, g.ms), rows: g.pats, ...(r.left ? { left: true } : {}) };
    $('gPts').textContent = t('g.points', { p: points(mine) });
    g.clockKind = r.solved ? 'solved' : r.left ? 'quit' : 'done'; setClockLbl();
    say(r.solved ? t('g.waitSolved') : r.left ? t('g.waitQuit') : t('g.waitDone'));
    startSpectate(); return;
  }
  say(t('g.resumed')); begin(r.elapsed);
}
async function resumeSolo() {
  const r = await db.game('soloResume').catch(() => null);
  if (!r?.id || game) return resumeDaily();
  newGame({ mode: 'solo', sid: r.id, rating: r.rating });
  restoreBoard(r.guesses, r.rows);
  say(t('solo.resumed')); begin(r.elapsed);
}
/* ---------- botduel: werkt als een online duel, maar zonder server en ELO ---------- */
function startBotDuel(level) {
  if (game || !ANS.length) return;
  const word = duelWord();
  newGame({ mode: 'bot', level, word, botMoves: planBotGame(word, ANS, level), botShown: 0 });
  $('oppName').textContent = 'Letterbot'; renderOppAch(null); renderMini(null); spectateLabel(false);
  let c = 3; say(t('g.ready')); $('clock').textContent = '3';
  const g = game;
  const cd = setInterval(() => {
    if (game !== g) return clearInterval(cd);
    c--; if (c > 0) { $('clock').textContent = c; } else { clearInterval(cd); say(t('g.go')); begin(); startBot(); }
  }, 1000);
}
function startBot() {
  const g = game;
  g.botTimer = setInterval(() => {
    if (game !== g) return clearInterval(g.botTimer);
    const el = performance.now() - g.start;
    // Ben jij klaar, dan kijk je mee en speelt de bot zijn resterende zetten versneld af
    // (zo'n 1,6 s per poging, letter per letter); zijn echte tijden tellen voor de punten.
    const now = performance.now(), next = g.botMoves[g.botShown];
    if (g.done && !g.lastFast) g.lastFast = now;
    if (next && (g.done ? now - g.lastFast > 1600 : next.at <= el)) { g.botShown++; g.lastFast = now; }
    const p = botState(g.botMoves, g.botShown, g.done || el >= DUEL_MS);
    const typing = g.botMoves[g.botShown] && !p.done
      ? g.botMoves[g.botShown].guess.slice(0, g.done ? Math.floor((now - g.lastFast) / 250) : Math.max(0, Math.floor((el - g.botMoves[g.botShown].at + 1800) / 300)))
      : '';
    g.oppLive = { guesses: g.botMoves.slice(0, g.botShown).map(m => m.guess), cur: typing.slice(0, 5) };
    if (p.n !== g.botLastN || p.done !== g.botLastDone) { g.botLastN = p.n; g.botLastDone = p.done; renderMini(p); }
    else if (g.spectating) drawOpp();
    if (p.done && g.done && !g.settled) {
      g.settled = true; clearInterval(g.botTimer);
      showResult({ word: g.word, oppName: 'Letterbot', A: points(g.mine), B: points(p), pa: g.mine, pb: p, note: `<div class="lbl">${t('res.bot', { lvl: t('bot.' + g.level).toLowerCase() })}</div>` });
    }
  }, 200);
}
function renderMini(p) {
  if (game) game.oppP = p;
  drawOpp();
  const rows = p?.rows || [];
  $('oppState').textContent = p?.done ? (p.solved ? t('g.solvedIn', { n: p.n, p: points(p) }) : p.left ? t('g.quitShort') : t('g.notSolved')) : rows.length ? t('g.tries', { n: rows.length }) : t('game.guessing');
}
/** Bord van de tegenstander: alleen kleuren, of met letters als je meekijkt. */
function drawOpp() {
  const p = game?.oppP, rows = p?.rows || [];
  const live = game?.spectating ? game.oppLive : null;
  const guesses = live?.guesses || [];
  const cur = live && !p?.done ? (live.cur || '') : '';
  $('oppMini').classList.toggle('spec', !!live);
  $('oppMini').innerHTML = Array.from({ length: 6 }, (_, i) => {
    const g = guesses[i], pat = rows[i] || (g && game.word ? evalGuess(g, game.word) : null);
    const typing = !g && i === guesses.length ? cur : '';
    return `<div>${Array.from({ length: 5 }, (_, j) => {
      const ch = live ? (g ? g[j] : typing[j] || '') : '';
      return `<span class="${pat ? 'c' + pat[j] : ch ? 'f' : ''}">${esc(ch)}</span>`;
    }).join('')}</div>`;
  }).join('');
}
function spectateLabel(on) { if (game) game.specLbl = on; $('oppLbl').textContent = on ? t('game.spectate') : t('game.opp'); }
/** Na je eigen laatste poging: de letters van je tegenstander live volgen. */
function startSpectate() {
  const g = game;
  if (!g || g.spectating) return;
  g.spectating = true; spectateLabel(true); drawOpp();
  if (g.mid) {
    g.unsubLive = db.doc(`matches/${g.mid}/live/${g.opp}`).onSnapshot(s => {
      if (game !== g) return;
      g.oppLive = s.exists ? s.data() : null; drawOpp();
    }, () => {});
  }
}

/* Je eigen letters en wat je typt, voor de meekijkende tegenstander (max. ~4x per seconde). */
let liveQueued = false, liveChain = Promise.resolve();
function pushLive() {
  const g = game;
  if (!g?.mid || liveQueued) return;
  liveQueued = true;
  setTimeout(() => {
    liveQueued = false;
    if (game !== g) return;
    if (g.done) return;
    const cur = g.cur, n = g.guesses.length;
    liveChain = liveChain.then(() => db.game('typing', { mid: g.mid, cur, n })).catch(() => {});
  }, 250);
}

const fmtTime = ms => { const s = ms / 1000; return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
function begin(elapsed = 0) {
  game.start = performance.now() - elapsed; game.live = true;
  focusTyper();
  game.timer = setInterval(() => {
    const el = performance.now() - game.start;
    if (soloLike(game)) { $('clock').textContent = fmt(el); return; }
    // De klok blijft lopen tot het duel om is, ook als jij al klaar bent (dan kijk je mee).
    const left = DUEL_MS - el;
    $('clock').textContent = fmt(left); $('clock').classList.toggle('low', left < 30000);
    // waarschuwing: één keer bij 30 s, daarna een tik per seconde in de laatste 10 s (alleen als je nog raadt)
    if (!game.done && left > 0) {
      const sec = Math.ceil(left / 1000);
      if (sec <= 30 && !game.warned) { game.warned = true; play('warn'); }
      if (sec <= 10 && sec !== game.lastTick) { game.lastTick = sec; play('tick'); }
    }
    if (left <= 0) { if (!game.done) finish(false, false, { timeUp: true }); else clearInterval(game.timer); }
  }, 250);
}
function key(k) {
  if (!game || !game.live || game.done || game.busy) return;
  if (k === 'back') game.cur = game.cur.slice(0, -1);
  else if (k === 'enter') { submit(); return; }
  else if (/^[a-z]$/.test(k) && game.cur.length < 5) {
    // hoe lang je over de 5 letters doet (voor de anti-cheat)
    if (!game.cur) game.t0 = performance.now();
    game.cur += k; play('type');
    if (game.cur.length === 5) game.tt = game.t0 == null ? null : Math.round(performance.now() - game.t0);
    const t = $('board').children[game.guesses.length]?.children[game.cur.length - 1];
    t && (t.classList.remove('pop'), void t.offsetWidth, t.classList.add('pop'));
  }
  paintRow(game.guesses.length);
  syncTyper();
  pushLive();
}
async function submit() {
  const g = game, word = g.cur, row = $('board').children[g.guesses.length];
  const reject = t => { play('bad'); say(t); row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); };
  if (word.length < 5) return reject(t('g.need5'));
  if (!VALID.has(word)) return reject(t('g.invalid'));
  let r;
  if (g.mode === 'bot') {
    const pattern = evalGuess(word, g.word);
    r = { pattern, solved: pattern === '22222', done: pattern === '22222' || g.guesses.length === 5 };
  } else {
    // De server kent het woord en geeft alleen het kleurpatroon terug.
    g.busy = true;
    const aw = takeAway();
    try { r = g.mode === 'daily' ? await db.game('dailyGuess', { word, aw }) : g.mode === 'solo' ? await db.game('soloGuess', { id: g.sid, word, aw }) : await db.game('guess', { mid: g.mid, word, aw, tt: g.tt ?? null }); }
    catch (err) {
      g.busy = false;
      if (err.code === 'invalid_word') return reject(t('g.invalid'));
      if (isLost(err)) return duelLost(err);
      return say(t('err.generic') + errText(err));
    }
    g.busy = false;
    if (game !== g) return;
    if (r.timeUp) return finish(false, false, r);
  }
  g.guesses.push(word); g.pats.push(r.pattern); g.cur = ''; syncTyper();
  paintRow(g.guesses.length - 1); paintKeys(); say('');
  if (r.pattern !== '22222' || !soloLike(g)) playGuess(r.pattern);
  if (r.done) finish(r.solved, false, r);
}
/** De server kent dit duel niet meer (bv. herstart zonder bewaarde data). */
const isLost = err => err && ['not_found', 'permission_denied', 'unauthenticated'].includes(err.code);
function duelLost(err) {
  if (!game || game.lost) return;
  game.lost = true; game.done = true; game.live = false; game.settled = true;
  clearInterval(game.timer);
  modal(`<h2>${t('lost.title')}</h2><p class="sub" style="margin:0">${t('lost.text')}</p><button class="go" id="okBtn">${t('lost.back')}</button>`);
  // Is ook je login weg (server zonder bewaarde data), herlaad dan zodat je opnieuw kan inloggen.
  $('okBtn').onclick = () => { closeModal(); endGame(); if (err?.code === 'unauthenticated') location.reload(); };
}
async function finish(solved, left, r) {
  if (game.done) return;
  const g = game;
  g.done = true; g.live = false; typerOff();
  g.ms = Math.round(performance.now() - g.start); $('quitBtn').hidden = true;
  if (g.mode === 'daily') {
    clearInterval(g.timer);
    if (left) { try { r = await db.game('dailyQuit'); } catch (err) { return say(t('err.generic') + errText(err)); } }
    return dailyResult(r);
  }
  if (g.mode === 'solo') {
    clearInterval(g.timer);
    if (left) { try { r = await db.game('soloQuit', { id: g.sid }); } catch (err) { return say(t('err.generic') + errText(err)); } }
    return soloResult(r);
  }
  const mine = { solved, n: g.guesses.length, ms: Math.min(DUEL_MS, g.ms), rows: g.pats, ...(left ? { left: true } : {}) };
  $('gPts').textContent = t('g.points', { p: points(mine) });
  // Je eigen eindtijd blijft staan; de grote klok toont hoe lang het duel nog loopt.
  g.clockKind = r?.timeUp ? 'time' : solved ? 'solved' : left ? 'quit' : 'done'; setClockLbl();
  say(solved ? t('g.waitSolved') : left ? t('g.waitQuit') : r?.timeUp ? t('g.waitTime') : t('g.waitDone'));
  if (g.mode === 'bot') { g.mine = mine; startSpectate(); return; }
  if (left) await db.game('quit', { mid: g.mid }).catch(() => {});
  // Meekijken mag pas als de server weet dat jij klaar bent (bij tijd op: na de serverklok).
  if (r?.timeUp) setTimeout(() => game === g && startSpectate(), 4000); else startSpectate();
}
function endGame() {
  if (!game) return;
  clearInterval(game.timer); clearInterval(game.botTimer); game.unsub && game.unsub(); game.unsubLive && game.unsubLive();
  game = null; typerOff(); route(); queueNote('');
  if (!searching) { $('findBtn').disabled = false; $('cancelBtn').hidden = true; toast(''); }
}
$('quitBtn').onclick = () => {
  if (!game || game.done) return;
  if (!game.live && !soloLike(game)) return;
  modal(`<h2>${t('quit.title')}</h2><p class="sub" style="margin:0">${game.mode === 'daily' ? t('quit.daily') : game.mode === 'solo' ? t('quit.solo') : t('quit.duel')}</p><div class="row" style="display:flex;gap:10px"><button class="go" id="qy">${t('quit.yes')}</button><button class="ghost" id="qn">${t('quit.no')}</button></div>`);
  $('qy').onclick = () => { closeModal(); if (game && !game.done && !game.busy) finish(false, true); };
  $('qn').onclick = () => { closeModal(); focusTyper(); };
};
$('kb').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { key(b.dataset.k); b.blur(); } });
addEventListener('keydown', e => {
  if (e.target === typer) return; // het gsm-toetsenbord loopt via het verborgen invoerveld hieronder
  if (!$('overlay').hidden || e.ctrlKey || e.metaKey || e.altKey || !game) return;
  if (e.key === 'Enter') { e.preventDefault(); key('enter'); }
  else if (e.key === 'Backspace') key('back');
  else if (/^[a-zA-Z]$/.test(e.key)) key(e.key.toLowerCase());
});

/* ---------- gsm: het gewone toetsenbord van de telefoon ----------
 * Op een aanraakscherm typ je in een onzichtbaar invoerveld, zodat de telefoon zijn eigen
 * toetsenbord toont (met trillen, eigen indeling, swipe enz.). Het letterbord onder het speelveld
 * blijft staan als overzicht van de kleuren en werkt ook nog als je erop tikt. */
const touch = matchMedia('(pointer: coarse)').matches;
document.documentElement.classList.toggle('touch', touch);
const typer = $('typer');
const canType = () => touch && game && !game.done && !game.lost && $('overlay').hidden;
function syncTyper() { const v = game?.cur || ''; if (typer.value !== v) typer.value = v; }
function focusTyper() { if (canType() && document.activeElement !== typer) typer.focus({ preventScroll: true }); updTypeBtn(); }
function typerOff() { if (document.activeElement === typer) typer.blur(); typer.value = ''; updTypeBtn(); }
function updTypeBtn() { $('typeBtn').hidden = !canType() || document.activeElement === typer; }
typer.addEventListener('input', () => {
  if (!game || !game.live || game.done || game.busy) return syncTyper();
  const v = typer.value.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5), before = game.cur;
  if (v !== before) {
    game.cur = v; game.t0 = game.tt = null; // swipen of een woordsuggestie op een gsm mag een heel woord ineens geven
    if (v.length > before.length) {
      play('type');
      const tile = $('board').children[game.guesses.length]?.children[v.length - 1];
      tile && (tile.classList.remove('pop'), void tile.offsetWidth, tile.classList.add('pop'));
    }
    paintRow(game.guesses.length); pushLive();
  }
  syncTyper();
});
typer.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); key('enter'); } });
$('typerForm').onsubmit = e => { e.preventDefault(); key('enter'); };
typer.addEventListener('focus', () => { syncTyper(); updTypeBtn(); });
typer.addEventListener('blur', updTypeBtn);
$('typeBtn').onclick = focusTyper;
$('board').addEventListener('click', focusTyper);
// Tikken op het letterbord mag het toetsenbord van de telefoon niet sluiten.
$('kb').addEventListener('pointerdown', e => { if (touch && document.activeElement === typer) e.preventDefault(); });
// Het speelveld past zich aan de ruimte boven het toetsenbord van de telefoon aan.
const vv = window.visualViewport;
function fitViewport() {
  const st = document.documentElement.style;
  st.setProperty('--vvh', Math.round(vv ? vv.height : innerHeight) + 'px');
  st.setProperty('--vvt', Math.round(vv ? vv.offsetTop : 0) + 'px');
  document.documentElement.classList.toggle('kbopen', !!vv && vv.height < innerHeight - 120);
}
vv?.addEventListener('resize', fitViewport); vv?.addEventListener('scroll', fitViewport); addEventListener('resize', fitViewport); fitViewport();

/* ---------- solo ladder (de spelmotor kiest het woord bij je rating) ---------- */
document.querySelectorAll('[data-bot]').forEach(b => { b.onclick = () => startBotDuel(b.dataset.bot); });
$('soloBtn').onclick = async () => {
  if (game || !me) return;
  $('soloBtn').disabled = true;
  try {
    const r = await db.game('soloStart');
    newGame({ mode: 'solo', sid: r.id, rating: r.rating });
    $('clock').textContent = '0:00'; say(t('solo.hint')); begin();
  } catch (err) { toast(t('solo.fail') + errText(err)); }
  finally { $('soloBtn').disabled = false; }
};
/* ---------- woord van de dag ---------- */
const soloLike = g => g?.mode === 'solo' || g?.mode === 'daily';
let dailyDate = null, dailyDoc = null, dailyUnsub = null;
function dailySub() {
  const d = dayId(Date.now());
  if (d === dailyDate && dailyUnsub) return;
  dailyUnsub?.(); dailyDate = d; dailyDoc = null;
  dailyUnsub = db.doc('daily/' + d).onSnapshot(s => { dailyDoc = s.exists ? s.data() : null; renderDaily(); }, () => {});
  renderDaily();
}
const dailyRows = () => Object.entries(dailyDoc?.results || {}).map(([uid, r]) => ({ uid, ...r })).sort(dailyOrder);
const dailyTxt = r => r.solved ? t('daily.res', { n: r.n, s: r.ms < 60000 ? dec1(r.ms / 1000) + ' s' : fmt(r.ms) }) : t('daily.fail');
function untilMidnight() {
  const now = Date.now(); let m = 0; while (dayId(now + (m + 1) * 60000) === dayId(now) && m < 1500) m += 1;
  return m >= 60 ? Math.floor(m / 60) + (lang === 'nl' ? 'u' : 'h') + String(m % 60).padStart(2, '0') : m + ' min';
}
function renderDaily() {
  if (!$('dailyList')) return;
  const rows = dailyRows(), k = rows.findIndex(r => r.uid === myId), mine = rows[k];
  $('dailyBtn').hidden = !!mine;
  $('dailyInfo').textContent = mine ? t('daily.played', { r: dailyTxt(mine), k: k + 1, n: rows.length, h: untilMidnight() }) : t('daily.text');
  const top = rows.slice(0, 10); if (k >= 10) top.push(mine);
  $('dailyList').innerHTML = rows.length ? top.map(r => `<li class="${r.uid === myId ? 'me' : ''}"><span class="rk">${rows.indexOf(r) + 1}</span><a class="nm" href="${profLink(r.uid)}">${esc(r.name)}</a><span class="grid">${(r.rows || []).map(p => `<i>${[...p].map(c => `<b class="c${c}"></b>`).join('')}</i>`).join('')}</span><span class="v">${esc(dailyTxt(r))}</span></li>`).join('')
    : `<li class="empty">${t('daily.none')}</li>`;
}
setInterval(() => { if (db && myId) { dailySub(); renderDaily(); } }, 60000);
$('dailyBtn').onclick = async () => {
  if (game || !me) return;
  $('dailyBtn').disabled = true;
  try {
    const r = await db.game('dailyStart');
    newGame({ mode: 'daily', date: r.date }); restoreBoard(r.guesses, r.rows);
    say(r.guesses.length ? t('daily.resumed') : t('solo.hint')); begin(r.elapsed);
  } catch (err) { toast(t('err.generic') + errText(err)); }
  finally { $('dailyBtn').disabled = false; }
};
async function resumeDaily() {
  const r = await db.game('dailyState').catch(() => null);
  if (!r?.live || game) return;
  newGame({ mode: 'daily', date: r.date }); restoreBoard(r.live.guesses, r.live.rows);
  say(t('daily.resumed')); begin(r.live.elapsed);
}
function dailyResult(r) {
  play(r?.solved ? 'win' : 'lose');
  const g = game, emoji = { 0: '⬛', 1: '🟨', 2: '🟩' };
  const share = `Letterduel ${r?.date || g.date} ${r?.solved ? r.n : 'X'}/6 ⏱${fmt(r?.ms ?? g.ms)}\n` + g.pats.map(p => [...p].map(c => emoji[c]).join('')).join('\n');
  const rows = dailyRows(), k = rows.findIndex(x => x.uid === myId);
  modal(`<h2>${r?.solved ? t('solo.solvedIn', { n: r.n }) : t('solo.notSolved')}</h2><div class="lbl">${t('daily.title')} · ${t('res.word')} <b style="color:var(--ink)">${esc((r?.word || '?').toUpperCase())}</b> · ${dec1((r?.ms ?? g.ms) / 1000)} s</div>
  ${k >= 0 ? `<div class="delta up">${t('daily.rank', { k: k + 1, n: rows.length })}</div>` : ''}
  <div class="resBtns"><button class="ghost" id="shareBtn">${t('daily.share')}</button><button class="go" id="okBtn">${t('solo.done')}</button></div>`);
  $('okBtn').onclick = () => { closeModal(); endGame(); };
  $('shareBtn').onclick = () => navigator.clipboard?.writeText(share).then(() => { $('shareBtn').textContent = t('daily.copied'); }, () => {});
  // de daglijst komt binnen via de snapshot; rang bijwerken zodra die er is
  setTimeout(() => { const rs = dailyRows(), kk = rs.findIndex(x => x.uid === myId); const el = document.querySelector('#overlay .delta'); if (kk >= 0 && el) el.textContent = t('daily.rank', { k: kk + 1, n: rs.length }); else if (kk >= 0 && !el) document.querySelector('#overlay h2')?.insertAdjacentHTML('afterend', `<div class="delta up">${t('daily.rank', { k: kk + 1, n: rs.length })}</div>`); }, 1200);
}

function soloResult(r) {
  play(r?.solved ? 'win' : 'lose');
  const delta = r?.delta ?? 0;
  modal(`<h2>${r?.solved ? t('solo.solvedIn', { n: r.n }) : t('solo.notSolved')}</h2><div class="lbl">${t('res.word')} <b style="color:var(--ink)">${esc((r?.word || '?').toUpperCase())}</b> · ${t('solo.wordRating')} ${esc(r?.rating ?? game.rating)} · ${dec1((r?.ms ?? game.ms) / 1000)} s</div>
  ${deltaNote(delta, 'solo-ELO', r?.bonus, r?.streak, r?.before, r?.sbonus)}
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="go" id="again">${t('solo.again')}</button><button class="ghost" id="okBtn">${t('solo.done')}</button></div>`);
  $('okBtn').onclick = () => { closeModal(); endGame(); };
  $('again').onclick = () => { closeModal(); endGame(); setTimeout(() => $('soloBtn').click(), 50); };
}

/* ---------- sessie ---------- */
function startSession(user) {
  myId = user.uid; me = null; matchesLoaded = false; seenInv = null; renderMe();
  clearAutofill(); setTimeout(clearAutofill, 800); setTimeout(clearAutofill, 2500);
  setTimeout(() => { profileId = undefined; route(); }, 0);
  // Profiel aanmaken of bijwerken doet de spelmotor.
  dailySub();
  db.game('hello').then(r => { onHello(r); return resumeSolo(); }).catch(err => { $('warn').hidden = false; $('warn').textContent = t('warn.profile') + errText(err); });
  unsubs.push(
    db.doc('players/' + myId).onSnapshot(s => {
      if (s.exists) { const was = me ? (me.al || {}) : null; me = s.data(); if (was) achPop(Object.entries(me.al || {}).filter(([id, l]) => l > (was[id] || 0))); showRecap(); renderMe(); renderLB(); onMatches(); renderProfile(); }
    }, () => {}),
    db.collection('players').orderBy('elo', 'desc').limit(500).onSnapshot(s => { playersLoaded = true; players = new Map(s.docs.map(d => [d.id, d.data()])); renderLB(); renderFriends(); renderMatches(); refreshCompare(); }, () => {}),
    db.collection('requests').where('to', '==', myId).onSnapshot(s => { reqIn = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFriends(); }, () => {}),
    db.collection('requests').where('from', '==', myId).onSnapshot(s => { reqOut = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFriends(); }, () => {}),
    db.collection('matches').where('players', 'array-contains', myId).orderBy('createdAt', 'desc').limit(30).onSnapshot(s => { matches = s.docs.map(d => ({ id: d.id, ...d.data() })); onMatches(); matchesLoaded = true; }, () => {}),
    db.doc('history/' + myId).onSnapshot(s => { hist = s.exists ? s.data() : null; renderProfile(); }, () => {}),
    db.doc('lobby/ranked').onSnapshot(s => {
      lobby = s.exists ? s.data().waiting : null;
      if (!searching && !game) $('queueInfo').textContent = lobby && lobby.uid !== myId && Date.now() - lobby.at < 60000 ? t('q.lobby', { name: pname(lobby.uid) }) : '';
    }, () => {}),
  );
}

/* ---------- taal ---------- */
document.querySelectorAll('[data-setlang]').forEach(b => { b.onclick = () => setLang(b.dataset.setlang); });
const soundBtn = () => { const b = $('soundBtn'); b.textContent = soundOn() ? '🔊' : '🔇'; b.title = t(soundOn() ? 'sound.on' : 'sound.off'); b.setAttribute('aria-label', b.title); };
$('soundBtn').onclick = () => { setSound(!soundOn()); soundBtn(); if (soundOn()) play('invite'); };
soundBtn(); onLangChange(soundBtn);
onLangChange(() => {
  renderMe(); renderLB(); renderFriends(); renderMatches(); renderProfile();
  if (game) {
    setModeLabel(); setClockLbl(); spectateLabel(!!game.specLbl); renderMini(game.oppP ?? null);
    const kb = $('kb').querySelector('[data-k="enter"]'); if (kb) kb.textContent = t('kb.enter');
  }
  if (!$('overlay').hidden && !myId && auth) askLogin();
});
applyStatic();

/* ---------- uitleg punten en ELO ---------- */
document.querySelectorAll('[data-explain]').forEach(a => {
  a.onclick = e => { e.preventDefault(); modal(explainHtml(a.dataset.explain) + `<button class="go" id="okBtn">${t('res.next')}</button>`); $('okBtn').onclick = closeModal; };
});

/** Browsers vullen soms je spelersnaam in een zoekveld in (autofill): leegmaken. */
function clearAutofill() {
  // Net na het inloggen heeft de speler nog niets getypt in deze zoekvelden.
  for (const id of ['lbSearch', 'search']) $(id).value = '';
  renderLB(); renderSearch();
}
function banner(text, reload) {
  $('warn').hidden = !text;
  $('warn').innerHTML = text ? esc(text) + (reload ? ` <button class="ghost" id="reloadBtn">${t('btn.reload')}</button>` : '') : '';
  if (reload) $('reloadBtn').onclick = () => location.reload();
}
// Onverwachte fout: niet stil blijven hangen, maar het zeggen met een herlaadknop.
addEventListener('error', e => { if (e.error) banner(t('warn.crash'), true); });
addEventListener('unhandledrejection', () => banner(t('warn.crash'), true));

async function boot() {
  for (let i = 0; ; i++) {
    try { ({ VALID, ANS } = await loadWords()); break; }
    catch {
      if (location.protocol === 'file:' || i >= 5) { banner(t('warn.words')); return; }
      banner(t('warn.waiting')); await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    }
  }
  ({ db, auth, mode } = await connect({ onWait: () => { $('who').textContent = t('who.connecting'); banner(t('warn.waiting')); } }));
  banner('');
  if (mode === 'local') { $('modeTag').hidden = false; }
  const user = await auth.current();
  if (user) startSession(user); else { renderMe(); askLogin(); }
}

$('lbSearch').oninput = renderLB;
function setMode(m) {
  lbMode = m;
  for (const [id, on] of [['tDuel', m === 'elo'], ['tSolo', m === 'solo'], ['pDuel', m === 'elo'], ['pSolo', m === 'solo']]) $(id).classList.toggle('on', on);
  renderLB(); renderProfile();
}
$('tDuel').onclick = () => setMode('elo'); $('tSolo').onclick = () => setMode('solo');
$('pDuel').onclick = () => setMode('elo'); $('pSolo').onclick = () => setMode('solo');
$('myStats').onclick = () => { if (myId) location.hash = profLink(myId); };
renderLB(); renderFriends(); renderMatches();
setupHistory(profState);
initCompare(() => (myId ? db : null), () => players, () => myId);
route(); renderProfile();
boot();
