/**
 * Anti-screenshot (best effort). Een webpagina kan schermafdrukken van het
 * besturingssysteem niet echt tegenhouden. Wel:
 *  - het bord en toetsenbord worden zwart zodra het venster de focus of
 *    zichtbaarheid verliest (Knipprogramma, Alt-Tab, ander venster, ander tabblad);
 *  - bij PrintScreen of Win/Cmd+Shift+S/3/4/5 worden ze meteen zwart en wordt
 *    het klembord leeggemaakt;
 *  - geen rechtermuisklik, slepen of selecteren op het bord.
 * active() zegt of er een potje loopt (alleen dan beveiligen).
 */
export function initShield(active) {
  const root = document.documentElement;
  let hold = null;
  const on = (ms) => {
    if (!active()) return;
    root.classList.add('shield');
    clearTimeout(hold);
    if (ms) hold = setTimeout(off, ms);
  };
  const off = () => { if (document.hasFocus() && !document.hidden) root.classList.remove('shield'); };

  addEventListener('blur', () => on());
  addEventListener('focus', () => setTimeout(off, 150));
  document.addEventListener('visibilitychange', () => (document.hidden ? on() : setTimeout(off, 150)));

  const snapKey = e => e.key === 'PrintScreen' || e.code === 'PrintScreen'
    || ((e.metaKey || e.ctrlKey) && e.shiftKey && /^(s|3|4|5)$/i.test(e.key));
  const wipe = () => { try { navigator.clipboard?.writeText(''); } catch {} };
  addEventListener('keydown', e => { if (snapKey(e) || e.key === 'Meta' || e.key === 'OS') on(snapKey(e) ? 2500 : 0); if (snapKey(e)) wipe(); }, true);
  addEventListener('keyup', e => { if (snapKey(e)) { wipe(); on(2500); } else if (e.key === 'Meta' || e.key === 'OS') setTimeout(off, 300); }, true);

  for (const ev of ['contextmenu', 'dragstart', 'selectstart', 'copy'])
    document.addEventListener(ev, e => { if (e.target.closest?.('#board, #kb, #oppMini')) e.preventDefault(); });
}
