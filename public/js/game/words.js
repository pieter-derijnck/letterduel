/**
 * Woordenlijsten laden uit /data/words.json.
 *   valid : alle toegestane gokwoorden (ENABLE, publiek domein)
 *   ans   : mogelijke oplossingen, gesorteerd van makkelijk naar moeilijk.
 *           De volgorde bepaalt de woordrating (600-2000) in de solo ladder,
 *           dus niet zomaar herschikken. Opnieuw maken: tools/build_words.py
 */
export async function loadWords(url = new URL('../../data/words.json', import.meta.url)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Woordenlijst niet gevonden');
  const wd = await res.json();
  const VALID = new Set(), ANS = [];
  for (let i = 0; i < wd.valid.length; i += 5) VALID.add(wd.valid.slice(i, i + 5));
  for (let i = 0; i < wd.ans.length; i += 5) ANS.push(wd.ans.slice(i, i + 5));
  const wordRating = i => Math.round(600 + 1400 * i / (ANS.length - 1));
  return { VALID, ANS, wordRating };
}
