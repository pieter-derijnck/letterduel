/**
 * Rangen in beeld: badge naast namen en de kleuren van de ELO-grafiek.
 * De rangen zelf (grenzen, namen, kleuren) staan in game/logic.js.
 */
import { RANKS, rankOf } from './game/logic.js';
import { lang } from './i18n.js';
import { esc } from './ui/dom.js';

export const rankName = r => r[lang] || r.nl;

/** Rang-badge voor een rating; cls 'sm' voor de ranglijst, 'lg' voor de profielkop. */
export function rankBadge(rating, cls = '') {
  if (rating == null) return '';
  const r = rankOf(rating);
  return `<span class="rb ${cls}" style="--rc:${r.color}" title="${esc(rankName(r))}">${esc(rankName(r))}</span>`;
}

/** Rang-grenzen tussen lo en hi, van hoog naar laag: [{ r, top, bottom }]. */
export function tiersIn(lo, hi) {
  const out = [];
  for (let i = RANKS.length - 1; i >= 0; i--) {
    const r = RANKS[i], next = RANKS[i + 1];
    const top = Math.min(hi, next ? next.min : Infinity), bottom = Math.max(lo, r.min);
    if (top > bottom) out.push({ r, top, bottom });
  }
  return out;
}
