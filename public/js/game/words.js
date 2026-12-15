/**
 * Woordenlijsten laden uit /data/words.json. Er zijn twee pools:
 *   answers : de oplossingen: gangbare woorden die het te raden woord kunnen zijn,
 *             gesorteerd van makkelijk naar moeilijk. De volgorde bepaalt de
 *             woordrating (600-2000) in de solo ladder, dus niet zomaar herschikken.
 *   guesses : alle bestaande Engelse woorden van 5 letters die je mag gokken
 *             (ENABLE + Wiktionary), bv. ook "abeng". Bevat ook alle answers.
 * Opnieuw maken: tools/build_words.py
 */
export async function loadWords(url = new URL('../../data/words.json', import.meta.url)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Woordenlijst niet gevonden');
  return parseWords(await res.json());
}

/** Zet de inhoud van words.json om naar bruikbare lijsten (ook gebruikt door de server). */
export function parseWords(wd) {
  const VALID = new Set(), ANS = [];
  for (let i = 0; i < wd.guesses.length; i += 5) VALID.add(wd.guesses.slice(i, i + 5));
  for (let i = 0; i < wd.answers.length; i += 5) { const w = wd.answers.slice(i, i + 5); ANS.push(w); VALID.add(w); }
  const wordRating = i => Math.round(600 + 1400 * i / (ANS.length - 1));
  return { VALID, ANS, wordRating };
}
