/**
 * Rangen in beeld: badge naast namen en de kleuren van de ELO-grafiek.
 * De rangen zelf (grenzen, namen, kleuren) staan in game/logic.js.
 */
import { RANKS, rankOf, seasonId } from './game/logic.js';
import { lang, t } from './i18n.js';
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

const loc = () => (lang === 'nl' ? 'nl-BE' : 'en-GB');
/** 'december 2026' voor seizoen-id '2026-12'. */
export const seasonName = id => new Date(Date.UTC(+id.slice(0, 4), +id.slice(5) - 1, 15)).toLocaleDateString(loc(), { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Tekst boven de ranglijst: huidig seizoen en hoeveel dagen nog. */
export function seasonLine(now = Date.now()) {
  const id = seasonId(now);
  let d = 0; while (seasonId(now + (d + 1) * 86400000) === id) d++;
  const left = d + 1; // vandaag telt mee
  return t('season.now', { m: seasonName(id), d: left, dd: t(left === 1 ? 'season.day' : 'season.days') });
}

const MEDAL = ['🥇', '🥈', '🥉'];
/** Seizoensbadges (top 3) van een speler; mode 'elo' of 'solo', of alle als mode leeg is. */
export function seasonBadges(p, mode, short = false) {
  const b = (p?.badges || []).filter(x => !mode || x.m === mode).slice().reverse();
  if (!b.length) return '';
  if (short) return `<span class="sb" title="${esc(b.map(x => t('season.badge', { p: x.p, m: x.m === 'elo' ? 'Duel' : 'Solo', s: seasonName(x.s) })).join(' · '))}">${MEDAL[b[0].p - 1]}</span>`;
  return b.map(x => `<span class="sbadge p${x.p}">${MEDAL[x.p - 1]} ${esc(t('season.badge', { p: x.p, m: x.m === 'elo' ? 'Duel' : 'Solo', s: seasonName(x.s) }))}</span>`).join('');
}
