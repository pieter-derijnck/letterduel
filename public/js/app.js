/**
 * Letterduel — hoofdbestand van de front-end.
 * UI, routing, matchmaking en het spel zelf. Alle data gaat via `db`
 * (zie js/api), zodat dit bestand niet weet of het lokaal of op een server draait.
 */
import { connect } from './api/index.js';
import { loadWords } from './game/words.js';
import { DUEL_MS, START_RATING, evalGuess, points, eloDelta, soloDelta, enc, dec } from './game/logic.js';
import { $, esc, fmt, sleep, modal, closeModal } from './ui/dom.js';
import { BOT_LEVELS, planBotGame, botState } from './game/bot.js';

let VALID = new Set(), ANS = [], wordRating = () => START_RATING;
let db = null, auth = null, mode = null, myId = null, me = null;
let players = new Map(), matches = [], reqIn = [], reqOut = [], lobby = null;
let searching = null, game = null, lbMode = 'elo';
let unsubs = [];
const handled = new Set(), settling = new Set();

/* ---------- routing ---------- */
function show(v) {
  if (game && v !== 'game') return;
  for (const s of ['spelen', 'ranglijst', 'vrienden', 'game']) $('v-' + s).hidden = s !== v;
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
}
function route() { const h = location.hash.slice(1); show(['ranglijst', 'vrienden'].includes(h) ? h : 'spelen'); }
addEventListener('hashchange', route);
route();

/* ---------- inloggen ---------- */
function askLogin(err = '') {
  const pw = auth.needsPassword;
  modal(`<h2>${pw ? 'Inloggen' : 'Kies je spelersnaam'}</h2>
  <p class="sub" style="margin:0">${pw
    ? 'Log in of maak een account. Je naam zien anderen op de ranglijst.'
    : 'Lokale testmodus: je data blijft in deze browser. Open een tweede tabblad met een andere naam om tegen jezelf te duelleren.'}</p>
  <form id="lf">
    <input id="lName" maxlength="16" placeholder="Spelersnaam" autocomplete="username">
    ${pw ? '<input id="lPw" type="password" placeholder="Wachtwoord (min. 6 tekens)" autocomplete="current-password" style="margin-top:8px">' : ''}
    <div id="lErr" class="lbl" style="color:var(--acc);margin:6px 0">${esc(err)}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="go" style="flex:1" data-act="login">${pw ? 'Inloggen' : 'Spelen'}</button>
      ${pw ? '<button class="ghost" style="flex:1" data-act="register">Account maken</button>' : ''}
    </div>
  </form>
  <div id="gWrap" hidden><div class="lbl" style="text-align:center;margin:12px 0 8px">of</div><div id="gBtn" style="display:flex;justify-content:center"></div></div>`);
  if (auth.googleClientId) showGoogleButton();
  let act = 'login';
  $('lf').querySelectorAll('[data-act]').forEach(b => b.onclick = () => { act = b.dataset.act; });
  $('lf').onsubmit = async e => {
    e.preventDefault();
    const name = $('lName').value.trim(), password = pw ? $('lPw').value : '';
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { $('lErr').textContent = 'Gebruik 3 tot 16 letters, cijfers of _.'; return; }
    if (pw && password.length < 6) { $('lErr').textContent = 'Wachtwoord moet minstens 6 tekens zijn.'; return; }
    try {
      const user = await (act === 'register' ? auth.register({ name, password }) : auth.login({ name, password }));
      closeModal();
      startSession(user);
    } catch (err) {
      $('lErr').textContent = err.code === 'name_taken' ? 'Die naam is al bezet.'
        : err.code === 'bad_login' ? 'Naam of wachtwoord klopt niet.'
        : 'Dat lukte niet: ' + (err.message || 'fout');
    }
  };
}
/* ---------- inloggen met Google ---------- */
let gisReady = null;
function loadGis() {
  return gisReady ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = ok; s.onerror = () => { gisReady = null; fail(new Error('Google niet bereikbaar')); };
    document.head.appendChild(s);
  });
}
async function showGoogleButton() {
  const cid = await auth.googleClientId();
  if (!cid || !$('gBtn')) return;
  try { await loadGis(); } catch { return; }
  if (!$('gBtn')) return;
  google.accounts.id.initialize({ client_id: cid, callback: onGoogle, ux_mode: 'popup' });
  google.accounts.id.renderButton($('gBtn'), { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill' });
  $('gWrap').hidden = false;
}
async function onGoogle({ credential }) {
  try {
    const r = await auth.loginGoogle({ credential });
    if (r.needName) return askGoogleName(credential, r.suggestion);
    closeModal(); startSession(r);
  } catch (err) { if ($('lErr')) $('lErr').textContent = 'Inloggen met Google lukte niet: ' + (err.message || 'fout'); }
}
function askGoogleName(credential, suggestion, err = '') {
  modal(`<h2>Kies je spelersnaam</h2>
  <p class="sub" style="margin:0">Je bent ingelogd met Google. Deze naam zien anderen op de ranglijst; je e-mailadres niet.</p>
  <form id="gf">
    <input id="gName" maxlength="16" placeholder="Spelersnaam" value="${esc(suggestion || '')}">
    <div id="gErr" class="lbl" style="color:var(--acc);margin:6px 0">${esc(err)}</div>
    <button class="go" style="width:100%">Spelen</button>
  </form>`);
  $('gf').onsubmit = async e => {
    e.preventDefault();
    const name = $('gName').value.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { $('gErr').textContent = 'Gebruik 3 tot 16 letters, cijfers of _.'; return; }
    try {
      const user = await auth.loginGoogle({ credential, name });
      closeModal(); startSession(user);
    } catch (err) {
      if (err.code === 'bad_google') return askLogin('Google-login verlopen, probeer opnieuw.');
      $('gErr').textContent = err.code === 'name_taken' ? 'Die naam is al bezet.' : 'Dat lukte niet: ' + (err.message || 'fout');
    }
  };
}
async function logout() {
  if (game) return;
  globalThis.google?.accounts?.id?.disableAutoSelect();
  unsubs.forEach(u => u()); unsubs = [];
  await auth.logout();
  myId = me = null; players = new Map(); matches = []; reqIn = []; reqOut = [];
  renderMe(); renderLB(); renderFriends(); renderMatches();
  askLogin();
}

/* ---------- rendering ---------- */
const pname = id => players.get(id)?.name || 'Speler';
function renderMe() {
  if (!me) { $('who').textContent = myId ? 'Laden…' : 'Niet ingelogd'; return; }
  $('who').innerHTML = `<b>${esc(me.name)}</b>${mode === 'local' ? ' <span class="lbl">(lokaal)</span>' : ''} · <a href="#" id="logout" style="color:var(--mute)">uitloggen</a>`;
  $('logout').onclick = e => { e.preventDefault(); logout(); };
  $('myElo').textContent = me.elo; $('mySolo').textContent = me.solo;
  $('duelStats').textContent = me.games ? `${me.games} duels · ${me.w} gewonnen, ${me.l} verloren, ${me.d} gelijk` : 'Nog geen duels gespeeld.';
  $('soloStats').textContent = me.soloGames ? `${me.soloGames} solo-potjes · ${me.soloWins} geraden · hoogste ${me.soloBest}` : 'Speel tegen jezelf. Hoe hoger je rating, hoe moeilijker de woorden.';
}
function renderLB() {
  const key = lbMode;
  const list = [...players.entries()].filter(([, p]) => key === 'elo' ? p.games > 0 : p.soloGames > 0).sort((a, b) => b[1][key] - a[1][key]);
  $('thR').textContent = key === 'elo' ? 'ELO' : 'Solo'; $('thG').textContent = key === 'elo' ? 'W-V-G' : 'Gespeeld';
  $('lb').innerHTML = list.length
    ? list.map(([id, p], i) => `<tr class="${id === myId ? 'me' : ''}"><td class="n">${i + 1}</td><td>${esc(p.name)}</td><td class="n">${esc(p[key])}</td><td class="n">${key === 'elo' ? `${esc(p.w)}-${esc(p.l)}-${esc(p.d)}` : esc(p.soloGames)}</td><td>${friendBtn(id)}</td></tr>`).join('')
    : `<tr><td colspan="5" class="empty">Nog niemand op deze ranglijst. Speel een potje en sta bovenaan.</td></tr>`;
}
function relation(id) {
  for (const r of reqOut) if (r.to === id) return r.status === 'accepted' ? 'friend' : 'sent';
  for (const r of reqIn) if (r.from === id) return r.status === 'accepted' ? 'friend' : 'pending';
  return null;
}
function friendBtn(id) {
  if (!me || id === myId) return '';
  const rel = relation(id);
  if (rel === 'friend') return `<button class="ghost" data-ch="${esc(id)}">Daag uit</button>`;
  if (rel === 'sent') return '<span class="lbl">Verzoek verstuurd</span>';
  if (rel === 'pending') return `<button class="go" data-acc="${esc(id)}">Accepteer</button>`;
  return `<button class="ghost" data-add="${esc(id)}">+ Vriend</button>`;
}
const friendIds = () => [...reqOut.filter(r => r.status === 'accepted').map(r => r.to), ...reqIn.filter(r => r.status === 'accepted').map(r => r.from)];
function renderFriends() {
  const fr = friendIds();
  const item = id => { const p = players.get(id) || {}; return `<div class="item"><span class="nm">${esc(p.name || 'Speler')}</span><span class="meta">${esc(p.elo ?? START_RATING)} ELO · solo ${esc(p.solo ?? START_RATING)}</span><button class="go" data-ch="${esc(id)}">Daag uit</button><button class="ghost" data-rm="${esc(id)}" aria-label="Verwijder vriend">✕</button></div>`; };
  $('friends').innerHTML = fr.length ? fr.map(item).join('') : '<p class="empty">Nog geen vrienden. Zoek een speler en stuur een verzoek.</p>';
  $('friendQuick').innerHTML = fr.slice(0, 3).map(id => `<div class="item"><span class="nm">${esc(pname(id))}</span><button class="go" data-ch="${esc(id)}">Daag uit</button></div>`).join('');
  const pend = reqIn.filter(r => r.status === 'pending');
  $('reqs').innerHTML = pend.length ? pend.map(r => `<div class="item"><span class="nm">${esc(pname(r.from))}</span><button class="go" data-acc="${esc(r.from)}">Accepteer</button><button class="ghost" data-dec="${esc(r.from)}">Weiger</button></div>`).join('') : '<p class="empty">Geen openstaande verzoeken.</p>';
  $('reqBadge').textContent = pend.length ? `(${pend.length})` : '';
  renderSearch(); renderLB();
}
function renderSearch() {
  const q = $('search').value.trim().toLowerCase();
  const res = [...players.entries()].filter(([id, p]) => id !== myId && (!q || p.nameL?.includes(q))).slice(0, 12);
  $('results').innerHTML = res.length ? res.map(([id, p]) => `<div class="item"><span class="nm">${esc(p.name)}</span><span class="meta">${esc(p.elo)} ELO</span>${friendBtn(id)}</div>`).join('') : '<p class="empty">Geen spelers gevonden.</p>';
}
$('search').oninput = renderSearch;

function renderMatches() {
  const now = Date.now();
  const inv = matches.filter(m => m.status === 'invite' && m.by !== myId && now - m.createdAt < 600000);
  $('invites').innerHTML = inv.map(m => `<div class="invite"><span style="flex:1">${esc(pname(m.by))} daagt je uit voor een privé duel.</span><button data-ia="${esc(m.id)}">Spelen</button><button class="ghost" data-id="${esc(m.id)}">Nee</button></div>`).join('');
  const out = matches.filter(m => m.status === 'invite' && m.by === myId && now - m.createdAt < 600000);
  $('outgoing').innerHTML = out.map(m => `<div class="item"><span class="nm">Wachten tot ${esc(pname(m.players.find(x => x !== myId)))} je uitdaging aanneemt…</span><button class="ghost" data-ic="${esc(m.id)}">Annuleer</button></div>`).join('');
  const done = matches.filter(m => m.status === 'done' && m.res).slice(0, 10);
  $('history').innerHTML = done.length ? done.map(m => {
    const o = m.players.find(x => x !== myId), a = m.res[myId] ?? 0, b = m.res[o] ?? 0;
    const r = a > b ? 'Gewonnen' : a < b ? 'Verloren' : 'Gelijk';
    return `<div class="item"><span class="nm">${r} tegen ${esc(pname(o))}</span><span class="meta">${esc(a)} – ${esc(b)} · ${m.mode === 'ranked' ? 'ranked' : 'privé'} · woord ${esc(dec(m.wd).toUpperCase())}</span></div>`;
  }).join('') : '<p class="empty">Nog geen duels. Zoek een tegenstander of daag een vriend uit.</p>';
}

/* ---------- knoppen (event delegation) ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !db || !myId) return;
  const d = b.dataset;
  try {
    if (d.add) { b.disabled = true; await db.collection('requests').add({ from: myId, to: d.add, status: 'pending', at: Date.now() }); }
    else if (d.acc) { const r = reqIn.find(x => x.from === d.acc); b.disabled = true; if (r) await db.doc('requests/' + r.id).update({ status: 'accepted' }); }
    else if (d.dec || d.rm) { const id = d.dec || d.rm; for (const r of [...reqIn.filter(x => x.from === id), ...reqOut.filter(x => x.to === id)]) await db.doc('requests/' + r.id).delete(); }
    else if (d.ch) { b.disabled = true; await challenge(d.ch); location.hash = '#spelen'; }
    else if (d.ia) { b.disabled = true; await db.doc('matches/' + d.ia).update({ status: 'live', liveAt: Date.now() }); }
    else if (d.id) { await db.doc('matches/' + d.id).update({ status: 'declined' }); }
    else if (d.ic) { await db.doc('matches/' + d.ic).update({ status: 'cancelled' }); }
  } catch (err) { toast('Dat lukte niet: ' + (err?.message || 'fout')); }
});
function toast(t) { $('queueInfo').textContent = t; }

/* ---------- matchmaking ---------- */
const duelWord = () => ANS[Math.floor(Math.random() * Math.floor(ANS.length * 0.6))];
async function lockLobby() {
  const ref = db.doc('lobby/ranked');
  for (let i = 0; i < 8; i++) {
    const r = await ref.acquire({ ttlMs: 5000 });
    if (r.acquired) return ref;
    await sleep(300 + Math.random() * 400);
  }
  throw new Error('lobby bezet');
}
async function findMatch() {
  if (!me || searching || game) return;
  $('findBtn').disabled = true; toast('Zoeken…');
  let ref;
  try {
    ref = await lockLobby();
    const s = await ref.get(), w = s.exists ? s.data().waiting : null;
    if (w && w.uid !== myId && Date.now() - w.at < 60000) {
      const m = db.collection('matches').doc();
      await m.set({ players: [w.uid, myId], mode: 'ranked', status: 'live', by: myId, createdAt: Date.now(), liveAt: Date.now(), wd: enc(duelWord()), elo: { [w.uid]: w.elo, [myId]: me.elo } });
      await ref.set({ waiting: null });
      toast('Tegenstander gevonden!');
      $('findBtn').disabled = false; // anders blijft de knop na het duel uitgeschakeld
    } else {
      await ref.set({ waiting: { uid: myId, elo: me.elo, at: Date.now() } });
      let t0 = Date.now(), beat = Date.now();
      searching = setInterval(() => {
        // Tijdens een botduel blijf je in de wachtrij; we vernieuwen je plek elke 20 s.
        if (game?.mode === 'bot') {
          t0 = Date.now();
          if (Date.now() - beat > 20000) { beat = Date.now(); refreshQueue(); }
          queueNote('Je staat in de wachtrij voor ranked. Vindt het spel iemand, dan stopt dit botduel.');
          return;
        }
        const left = 60000 - (Date.now() - t0);
        if (left <= 0) cancelSearch(); else toast('Zoeken naar een tegenstander… nog ' + fmt(left));
      }, 500);
      $('cancelBtn').hidden = false;
    }
  } catch (err) { toast('Zoeken lukte niet, probeer opnieuw.'); $('findBtn').disabled = false; }
  finally { ref?.release().catch(() => {}); }
}
function queueNote(t) { $('gQueue').hidden = !t; $('gQueueTxt').textContent = t || ''; }
async function refreshQueue() {
  let ref;
  try { ref = await lockLobby(); const s = await ref.get(); if (searching && s.exists && s.data().waiting?.uid === myId) await ref.set({ waiting: { uid: myId, elo: me.elo, at: Date.now() } }); }
  catch { /* volgende keer opnieuw */ }
  finally { ref?.release().catch(() => {}); }
}
async function cancelSearch(silent) {
  clearInterval(searching); searching = null; $('cancelBtn').hidden = true; $('findBtn').disabled = false; queueNote('');
  if (!silent) toast('Niemand gevonden. Probeer het zo nog eens, of daag een vriend uit.');
  let ref;
  try { ref = await lockLobby(); const s = await ref.get(); if (s.exists && s.data().waiting?.uid === myId) await ref.set({ waiting: null }); }
  catch { /* negeren */ }
  finally { ref?.release().catch(() => {}); }
}
$('findBtn').onclick = findMatch;
$('cancelBtn').onclick = () => { cancelSearch(true); toast(''); };
$('gQueueStop').onclick = () => { cancelSearch(true); toast(''); };
async function challenge(fid) {
  await db.collection('matches').add({ players: [myId, fid], mode: 'private', status: 'invite', by: myId, createdAt: Date.now(), wd: enc(duelWord()), elo: { [myId]: me.elo, [fid]: players.get(fid)?.elo ?? START_RATING } });
}

/* ---------- duels afhandelen ---------- */
const pRef = (mid, uid) => db.doc(`matches/${mid}/p/${uid}`);
async function onMatches() {
  renderMatches();
  for (const m of matches) {
    if (m.status === 'live' && !handled.has(m.id) && !(game && game.mid === m.id)) {
      handled.add(m.id);
      if (game?.mode === 'bot') { closeModal(); endGame(); toast('Tegenstander gevonden! Het botduel is gestopt.'); }
      if (searching) cancelSearch(true);
      const s = await pRef(m.id, myId).get();
      if (s.exists && s.data().done) { /* al klaar */ }
      else if (s.exists || Date.now() - (m.liveAt || m.createdAt) > 45000 || game) {
        await pRef(m.id, myId).set({ rows: s.exists ? s.data().rows || [] : [], n: 6, done: true, solved: false, ms: DUEL_MS, left: true });
      } else { startDuel(m); continue; }
    }
    if (m.mode === 'ranked' && !(me?.rated || []).includes(m.id) && (m.status === 'live' || m.status === 'done') && !(game && game.mid === m.id)) settle(m, false);
  }
}
async function settle(m, showIt) {
  if (settling.has(m.id)) return null;
  settling.add(m.id);
  try {
    const o = m.players.find(x => x !== myId);
    const [a, b] = await Promise.all([pRef(m.id, myId).get(), pRef(m.id, o).get()]);
    const pa = a.exists ? a.data() : null, pb = b.exists ? b.data() : null;
    const over = (pa?.done && pb?.done) || Date.now() > (m.liveAt || m.createdAt) + DUEL_MS + 60000;
    if (!over) return null;
    const A = points(pa), B = points(pb);
    if (m.status !== 'done') await db.doc('matches/' + m.id).update({ status: 'done', res: { [myId]: A, [o]: B } });
    let delta = null;
    if (m.mode === 'ranked' && me && !(me.rated || []).includes(m.id)) {
      const S = A > B ? 1 : A < B ? 0 : 0.5;
      delta = eloDelta(m.elo?.[myId] ?? me.elo, m.elo?.[o] ?? START_RATING, S);
      await db.doc('players/' + myId).update({ elo: me.elo + delta, games: me.games + 1, w: me.w + (S === 1), l: me.l + (S === 0), d: me.d + (S === 0.5), rated: [...(me.rated || []).slice(-39), m.id] });
    }
    if (showIt) showDuelResult(m, A, B, pa, pb, delta);
    return true;
  } catch (err) {
    if (showIt && isLost(err)) duelLost(err);
    return null;
  }
  finally { settling.delete(m.id); }
}
function showDuelResult(m, A, B, pa, pb, delta) {
  const o = m.players.find(x => x !== myId);
  showResult({ word: dec(m.wd), oppName: pname(o), A, B, pa, pb, note: delta !== null ? `<div class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta} ELO</div>` : '<div class="lbl">Privé duel, geen ELO.</div>' });
}
function showResult({ word, oppName, A, B, pa, pb, note }) {
  word = word.toUpperCase();
  const t = A > B ? 'Gewonnen!' : A < B ? 'Verloren' : 'Gelijkspel';
  const line = p => p?.solved ? `${p.n} pogingen · ${(p.ms / 1000).toFixed(1)} s` : p?.left ? 'opgegeven' : 'niet geraden';
  modal(`<h2>${t}</h2><div class="lbl">Het woord was <b style="color:var(--ink)">${esc(word)}</b></div>
  <div class="vs"><div><div class="lbl">Jij</div><div class="pts">${A}</div><div class="lbl">${line(pa)}</div></div><div class="lbl">vs</div><div><div class="lbl">${esc(oppName)}</div><div class="pts">${B}</div><div class="lbl">${line(pb)}</div></div></div>
  ${note}
  <button class="go" id="okBtn">Verder</button>`);
  $('okBtn').onclick = () => { closeModal(); endGame(); };
}

/* ---------- het speelbord ---------- */
const KB = ['qwertyuiop', 'asdfghjkl', '>zxcvbnm<'];
function buildBoard() {
  $('board').innerHTML = Array.from({ length: 6 }, () => `<div class="r">${'<div class="t"></div>'.repeat(5)}</div>`).join('');
  $('kb').innerHTML = KB.map(r => `<div>${[...r].map(k => k === '>' ? '<button class="w" data-k="enter">Enter</button>' : k === '<' ? '<button class="w" data-k="back" aria-label="Wissen">⌫</button>' : `<button data-k="${k}">${k}</button>`).join('')}</div>`).join('');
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
  buildBoard(); show('game'); say('');
  $('gPts').textContent = ''; $('side').hidden = game.mode === 'solo';
  $('gMode').textContent = game.mode === 'solo' ? `Solo · woordrating ${game.rating}` : game.mode === 'ranked' ? 'Ranked duel' : game.mode === 'bot' ? `Botduel · ${BOT_LEVELS[game.level].label}` : 'Privé duel';
  $('quitBtn').hidden = false; $('clock').classList.remove('low');
}
function startDuel(m) {
  if (game) return;
  const o = m.players.find(x => x !== myId);
  newGame({ mode: m.mode, mid: m.id, m, word: dec(m.wd), opp: o });
  $('oppName').textContent = pname(o); $('oppState').textContent = 'Aan het raden'; renderMini(null); spectateLabel(false);
  game.unsub = pRef(m.id, o).onSnapshot(s => { if (!game || game.mid !== m.id) return; const p = s.exists ? s.data() : null; renderMini(p); if (game.done) trySettle(); }, () => {});
  let c = 3; say('Klaar…'); $('clock').textContent = '3';
  const cd = setInterval(() => { c--; if (c > 0) { $('clock').textContent = c; } else { clearInterval(cd); say('Gaan!'); begin(); } }, 1000);
}
/* ---------- botduel: werkt als een online duel, maar zonder server en ELO ---------- */
function startBotDuel(level) {
  if (game || !ANS.length) return;
  const word = duelWord();
  newGame({ mode: 'bot', level, word, botMoves: planBotGame(word, ANS, level), botShown: 0 });
  $('oppName').textContent = 'Letterbot'; renderMini(null); spectateLabel(false);
  let c = 3; say('Klaar…'); $('clock').textContent = '3';
  const g = game;
  const cd = setInterval(() => {
    if (game !== g) return clearInterval(cd);
    c--; if (c > 0) { $('clock').textContent = c; } else { clearInterval(cd); say('Gaan!'); begin(); startBot(); }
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
      showResult({ word: g.word, oppName: 'Letterbot', A: points(g.mine), B: points(p), pa: g.mine, pb: p, note: `<div class="lbl">Botduel (${BOT_LEVELS[g.level].label.toLowerCase()}), geen ELO.</div>` });
    }
  }, 200);
}
function renderMini(p) {
  if (game) game.oppP = p;
  drawOpp();
  const rows = p?.rows || [];
  $('oppState').textContent = p?.done ? (p.solved ? `Geraden in ${p.n} · ${points(p)} pnt` : p.left ? 'Opgegeven' : 'Niet geraden') : rows.length ? `${rows.length} pogingen` : 'Aan het raden';
}
/** Bord van de tegenstander: alleen kleuren, of met letters als je meekijkt. */
function drawOpp() {
  const p = game?.oppP, rows = p?.rows || [];
  const live = game?.spectating ? game.oppLive : null;
  const guesses = live?.guesses || [];
  const cur = live && !p?.done ? (live.cur || '') : '';
  $('oppMini').classList.toggle('spec', !!live);
  $('oppMini').innerHTML = Array.from({ length: 6 }, (_, i) => {
    const g = guesses[i], pat = rows[i] || (g ? evalGuess(g, game.word) : null);
    const typing = !g && i === guesses.length ? cur : '';
    return `<div>${Array.from({ length: 5 }, (_, j) => {
      const ch = live ? (g ? g[j] : typing[j] || '') : '';
      return `<span class="${pat ? 'c' + pat[j] : ch ? 'f' : ''}">${esc(ch)}</span>`;
    }).join('')}</div>`;
  }).join('');
}
function spectateLabel(on) { $('oppLbl').textContent = on ? 'Live meekijken' : 'Tegenstander'; }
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
    const body = { guesses: [...g.guesses], cur: g.done ? '' : g.cur };
    liveChain = liveChain.then(() => db.doc(`matches/${g.mid}/live/${myId}`).set(body)).catch(() => {});
  }, 250);
}

function begin() {
  game.start = performance.now(); game.live = true;
  game.timer = setInterval(() => {
    const el = performance.now() - game.start;
    if (game.mode === 'solo') { $('clock').textContent = fmt(el); return; }
    const left = DUEL_MS - el;
    $('clock').textContent = fmt(left); $('clock').classList.toggle('low', left < 30000);
    if (left <= 0) finish(false);
  }, 250);
}
function key(k) {
  if (!game || !game.live || game.done) return;
  if (k === 'back') game.cur = game.cur.slice(0, -1);
  else if (k === 'enter') { submit(); return; }
  else if (/^[a-z]$/.test(k) && game.cur.length < 5) {
    game.cur += k;
    const t = $('board').children[game.guesses.length]?.children[game.cur.length - 1];
    t && (t.classList.remove('pop'), void t.offsetWidth, t.classList.add('pop'));
  }
  paintRow(game.guesses.length);
  pushLive();
}
function submit() {
  const g = game.cur, row = $('board').children[game.guesses.length];
  if (g.length < 5 || !VALID.has(g)) {
    say(g.length < 5 ? 'Vijf letters nodig' : 'Geen geldig woord');
    row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
    return;
  }
  const p = evalGuess(g, game.word);
  game.guesses.push(g); game.pats.push(p); game.cur = '';
  paintRow(game.guesses.length - 1); paintKeys(); say(''); pushLive();
  const solved = p === '22222';
  if (solved || game.guesses.length === 6) finish(solved);
  else if (game.mid) pushProgress(false, false);
}
let pushing = Promise.resolve();
function pushProgress(done, solved, left) {
  const g = game, ms = Math.min(DUEL_MS, Math.round(performance.now() - g.start));
  const body = { rows: g.pats, n: g.guesses.length, done, solved, ms, ...(left ? { left: true } : {}) };
  if (done) body.words = g.guesses;
  pushing = pushing.then(() => pRef(g.mid, myId).set(body)).catch(err => { if (isLost(err) && game === g) duelLost(err); });
  return pushing;
}
/** De server kent dit duel niet meer (bv. herstart zonder bewaarde data). */
const isLost = err => err && ['not_found', 'permission_denied', 'unauthenticated'].includes(err.code);
function duelLost(err) {
  if (!game || game.lost) return;
  game.lost = true; game.done = true; game.live = false; game.settled = true;
  clearInterval(game.timer); clearInterval(game.poll);
  modal(`<h2>Duel weggevallen</h2><p class="sub" style="margin:0">De server is herstart en kent dit duel niet meer, dus je tegenstander ziet je zetten niet. Dit duel telt niet mee voor je ELO.</p><button class="go" id="okBtn">Terug</button>`);
  // Is ook je login weg (server zonder bewaarde data), herlaad dan zodat je opnieuw kan inloggen.
  $('okBtn').onclick = () => { closeModal(); endGame(); if (err?.code === 'unauthenticated') location.reload(); };
}
async function finish(solved, left) {
  if (game.done) return;
  game.done = true; game.live = false; clearInterval(game.timer);
  game.ms = Math.round(performance.now() - game.start); $('quitBtn').hidden = true;
  if (game.mode === 'solo') return soloResult(solved);
  const mine = { solved, n: game.guesses.length, ms: Math.min(DUEL_MS, game.ms), rows: game.pats };
  $('gPts').textContent = points(mine) + ' punten';
  say(solved ? 'Geraden! Wachten op je tegenstander…' : `Het woord was ${game.word.toUpperCase()}. Wachten op je tegenstander…`);
  if (game.mode === 'bot') { game.mine = { ...mine, ...(left ? { left: true } : {}) }; startSpectate(); return; }
  pushLive();
  const g = game;
  await pushProgress(true, solved, left);
  if (game === g) startSpectate(); // pas nu weet de server dat jij klaar bent
  trySettle(); game.poll = setInterval(trySettle, 3000);
}
async function trySettle() {
  if (!game || !game.done || game.settled || !game.mid) return;
  const r = await settle({ ...game.m, status: 'live' }, true);
  if (r) { game.settled = true; clearInterval(game.poll); }
}
function endGame() {
  if (!game) return;
  clearInterval(game.timer); clearInterval(game.poll); clearInterval(game.botTimer); game.unsub && game.unsub(); game.unsubLive && game.unsubLive();
  game = null; route(); queueNote('');
  if (!searching) { $('findBtn').disabled = false; $('cancelBtn').hidden = true; toast(''); }
}
$('quitBtn').onclick = () => {
  if (!game || game.done) return;
  if (!game.live && game.mode !== 'solo') return;
  modal(`<h2>Opgeven?</h2><p class="sub" style="margin:0">${game.mode === 'solo' ? 'Dit telt als niet geraden.' : 'Je tegenstander speelt verder; jij krijgt punten voor je beste rij.'}</p><div class="row" style="display:flex;gap:10px"><button class="go" id="qy">Opgeven</button><button class="ghost" id="qn">Verder spelen</button></div>`);
  $('qy').onclick = () => { closeModal(); finish(false, true); };
  $('qn').onclick = closeModal;
};
$('kb').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { key(b.dataset.k); b.blur(); } });
addEventListener('keydown', e => {
  if (!$('overlay').hidden || e.ctrlKey || e.metaKey || e.altKey || !game) return;
  if (e.key === 'Enter') { e.preventDefault(); key('enter'); }
  else if (e.key === 'Backspace') key('back');
  else if (/^[a-zA-Z]$/.test(e.key)) key(e.key.toLowerCase());
});

/* ---------- solo ladder ---------- */
function soloPick() {
  const R = me?.solo ?? START_RATING;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem('ld-seen') || '[]'); } catch { /* leeg */ }
  let lo = R - 60, hi = R + 60, cand = [];
  while (cand.length < 5 && hi - lo < 3000) {
    cand = ANS.map((w, i) => i).filter(i => { const r = wordRating(i); return r >= lo && r <= hi && !seen.includes(ANS[i]); });
    lo -= 40; hi += 40;
  }
  if (!cand.length) cand = ANS.map((w, i) => i);
  const i = cand[Math.floor(Math.random() * cand.length)];
  try { localStorage.setItem('ld-seen', JSON.stringify([...seen.slice(-300), ANS[i]])); } catch { /* vol */ }
  return i;
}
document.querySelectorAll('[data-bot]').forEach(b => { b.onclick = () => startBotDuel(b.dataset.bot); });
$('soloBtn').onclick = () => {
  if (game || !ANS.length) return;
  const i = soloPick();
  newGame({ mode: 'solo', word: ANS[i], rating: wordRating(i) });
  $('clock').textContent = '0:00'; say('Raad het woord. Je tijd telt een beetje mee.'); begin();
};
async function soloResult(solved) {
  const R = me?.solo ?? START_RATING, W = game.rating;
  const delta = soloDelta({ rating: R, wordRating: W, solved, guesses: game.guesses.length, ms: game.ms });
  let saved = false;
  if (db && me) {
    try {
      const ns = Math.max(100, R + delta);
      await db.doc('players/' + myId).update({ solo: ns, soloGames: me.soloGames + 1, soloWins: me.soloWins + (solved ? 1 : 0), soloBest: Math.max(me.soloBest || START_RATING, ns) });
      saved = true;
    } catch { /* niet opgeslagen */ }
  }
  modal(`<h2>${solved ? `Geraden in ${game.guesses.length}` : 'Niet geraden'}</h2><div class="lbl">Het woord was <b style="color:var(--ink)">${esc(game.word.toUpperCase())}</b> · woordrating ${W} · ${(game.ms / 1000).toFixed(1)} s</div>
  <div class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta} solo-ELO</div>${saved ? '' : '<div class="lbl">Niet opgeslagen: je bent niet ingelogd.</div>'}
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="go" id="again">Nog een</button><button class="ghost" id="okBtn">Klaar</button></div>`);
  $('okBtn').onclick = () => { closeModal(); endGame(); };
  $('again').onclick = () => { closeModal(); endGame(); setTimeout(() => $('soloBtn').click(), 50); };
}

/* ---------- sessie ---------- */
function newPlayer(name) {
  const now = Date.now();
  return { name, nameL: name.toLowerCase(), elo: START_RATING, games: 0, w: 0, l: 0, d: 0, solo: START_RATING, soloGames: 0, soloWins: 0, soloBest: START_RATING, rated: [], seen: now, created: now };
}
function startSession(user) {
  myId = user.uid; me = null; renderMe();
  let first = true;
  unsubs.push(
    db.doc('players/' + myId).onSnapshot(s => {
      if (s.exists) {
        me = s.data(); renderMe(); renderLB();
        if (first) { first = false; db.doc('players/' + myId).update({ seen: Date.now() }).catch(() => {}); }
        onMatches();
      } else if (first) {
        first = false;
        db.doc('players/' + myId).set(newPlayer(user.name)).catch(err => { $('warn').hidden = false; $('warn').textContent = 'Profiel aanmaken lukte niet: ' + err.message; });
      }
    }, () => {}),
    db.collection('players').orderBy('elo', 'desc').limit(500).onSnapshot(s => { players = new Map(s.docs.map(d => [d.id, d.data()])); renderLB(); renderFriends(); renderMatches(); }, () => {}),
    db.collection('requests').where('to', '==', myId).onSnapshot(s => { reqIn = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFriends(); }, () => {}),
    db.collection('requests').where('from', '==', myId).onSnapshot(s => { reqOut = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFriends(); }, () => {}),
    db.collection('matches').where('players', 'array-contains', myId).orderBy('createdAt', 'desc').limit(30).onSnapshot(s => { matches = s.docs.map(d => ({ id: d.id, ...d.data() })); onMatches(); }, () => {}),
    db.doc('lobby/ranked').onSnapshot(s => {
      lobby = s.exists ? s.data().waiting : null;
      if (!searching && !game) $('queueInfo').textContent = lobby && lobby.uid !== myId && Date.now() - lobby.at < 60000 ? `${pname(lobby.uid)} zoekt nu een tegenstander!` : '';
    }, () => {}),
  );
}

async function boot() {
  try {
    ({ VALID, ANS, wordRating } = await loadWords());
  } catch {
    $('warn').hidden = false;
    $('warn').textContent = 'De woordenlijst kon niet geladen worden. Open het spel via een webserver (Live Server of npm start), niet als los bestand.';
    return;
  }
  ({ db, auth, mode } = await connect());
  if (mode === 'local') { $('modeTag').hidden = false; }
  const user = await auth.current();
  if (user) startSession(user); else { renderMe(); askLogin(); }
}

$('tDuel').onclick = () => { lbMode = 'elo'; $('tDuel').classList.add('on'); $('tSolo').classList.remove('on'); renderLB(); };
$('tSolo').onclick = () => { lbMode = 'solo'; $('tSolo').classList.add('on'); $('tDuel').classList.remove('on'); renderLB(); };
renderLB(); renderFriends(); renderMatches();
boot();
