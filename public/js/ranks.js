/**
 * Rangen in beeld: badge naast namen en de kleuren van de ELO-grafiek.
 * De rangen zelf (grenzen, namen, kleuren) staan in game/logic.js.
 */
import { RANKS, rankOf, seasonId, ACH, ACH_LEVELS, achLevel, showcase } from './game/logic.js';
import { lang, t } from './i18n.js';
import { esc } from './ui/dom.js';

export const rankName = r => r[lang] || r.nl;

/** Rang-badge voor een rating; cls 'sm' voor de ranglijst, 'lg' voor de profielkop. */
export function rankBadge(rating, cls = '') {
  if (rating == null) return '';
  const r = rankOf(rating);
  return `<span class="rb ${cls}" style="--rc:${r.color}" title="${esc(rankName(r))}">${esc(rankName(r))}</span>`;
}

/** Badge voor permanent gebande spelers (rood, vervangt de rang). */
export function cheaterBadge(cls = '') {
  return `<span class="rb cheater ${cls}" title="${esc(t('rank.cheaterTip'))}">${esc(t('rank.cheater'))}</span>`;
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

/* ---------- achievements ---------- */
const LV = ['', 'Brons', 'Zilver', 'Goud', 'Platina', 'Smaragd', 'Saffier', 'Amethist', 'Legende'];
const LV_EN = ['', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Sapphire', 'Amethyst', 'Legend'];
export const levelName = l => (lang === 'nl' ? LV : LV_EN)[l] || '';
export const achText = (a, n) => [a[lang][0], a[lang][1].replace('{n}', n)];

/** Uitleg bij een achievement voor speler p: level, wat je haalde en wat het volgende level vraagt. */
export function achTip(a, p) {
  const l = achLevel(a, p), v = a.v(p), next = a.lv[l];
  const [name] = achText(a, 0);
  const lvl = l ? `${t('ach.level', { l })} (${levelName(l)})` : t('ach.locked');
  const now = l ? achText(a, a.lv[l - 1])[1] : '';
  const nxt = next != null ? t('ach.next', { d: achText(a, next)[1], v, n: next }) : t('ach.max');
  return [name, lvl, now, nxt].filter(Boolean).join(' · ');
}

/** Eén achievement-tegel; level bepaalt het kader. opts: { pin: true (aanklikbaar), pinned, sm } */
export function achTile(a, p, opts = {}) {
  const l = achLevel(a, p), tip = achTip(a, p);
  const cls = `ach l${l}${opts.pinned ? ' pinned' : ''}${opts.sm ? ' sm' : ''}`;
  const inner = `<span class="ai">${a.icon}</span>${l ? `<span class="alv">${l}</span>` : ''}`;
  return opts.pin
    ? `<button type="button" class="${cls}" data-pin="${a.id}" title="${esc(tip)}" aria-label="${esc(tip)}">${inner}</button>`
    : `<span class="${cls}" title="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}">${inner}</span>`;
}

/** De 3 uitgelichte achievements van een speler (klein, voor naast een naam). */
export function showcaseHtml(p) {
  const ids = showcase(p);
  return ids.map(id => achTile(ACH.find(a => a.id === id), p, { sm: true })).join('');
}
export { ACH_LEVELS };
