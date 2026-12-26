/**
 * Anti-cheat: statistische detectie, in de geest van schaak-anti-cheat.
 *
 * Per gok (behalve de eerste: openingswoorden leer je vanbuiten) kijken we hoe
 * goed die gok was: hoeveel mogelijke oplossingen hij gemiddeld overlaat,
 * vergeleken met de beste gok uit een grote steekproef van alle toegelaten woorden.
 *   eff = (N − E[gok]) ÷ (N − E[beste])   1 = zo goed als een solver, 0 = niets geleerd
 * Eén sterke gok zegt niets. Wie bijna altijd een van de top-gokken kiest (ook als
 * het niet de allerbeste is), scoort over veel gokken heen verdacht hoog. Daarbij
 * komen denktijd, focusverlies vlak voor sterke gokken, supersnel "typen" en ELO-sprongen.
 * De zekerheid groeit met het aantal gokken. Er wordt nooit automatisch gebant.
 */
const SAMPLE = 1500, MAX_CAND = 400;
const code = w => [0, 1, 2, 3, 4].map(i => w.charCodeAt(i) - 97);
const left = new Int8Array(26);
/** Kleurpatroon als getal 0..242 (letter i telt 3^i), zelfde regels als evalGuess. */
function pat(g, a) {
  const st = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i++) { if (g[i] === a[i]) st[i] = 2; else left[a[i]]++; }
  for (let i = 0; i < 5; i++) if (st[i] !== 2 && left[g[i]] > 0) { st[i] = 1; left[g[i]]--; }
  let r = 0, m = 1;
  for (let i = 0; i < 5; i++) { r += st[i] * m; m *= 3; left[a[i]] = 0; left[g[i]] = 0; }
  return r;
}
const patNum = s => [...s].reduceRight((r, c) => r * 3 + +c, 0);
const buckets = new Int32Array(243);
/** Verwachte grootte van de overblijvende kandidatenlijst na gok g. */
function expected(g, cands) {
  buckets.fill(0);
  for (const a of cands) buckets[pat(g, a)]++;
  let s = 0;
  for (let i = 0; i < 243; i++) s += buckets[i] * buckets[i];
  return s / cands.length;
}

export function createAnalyzer({ VALID, ANS }) {
  const ansC = ANS.map(code);
  const all = [...VALID], step = Math.max(1, Math.floor(all.length / SAMPLE));
  const sample = [];
  for (let i = 0; i < all.length && sample.length < SAMPLE; i += step) sample.push(code(all[i]));

  /** Analyse van één bord: { g: woorden, p: patronen, ts: tijden (ms), aw: weg-tijden (ms) }. */
  function analyze(b) {
    const g = b.g || [], p = b.p || [], out = [];
    if (g.length < 2 || g.length !== p.length) return out;
    let cands = ansC;
    for (let i = 0; i < g.length; i++) {
      const gc = code(g[i]);
      // elke gok na de opening; posities met minder dan 3 opties tellen niet mee voor de anti-cheat
      // (zie playerReport), maar worden wel getoond in de geschiedenis
      if (i > 0 && cands.length >= 1) {
        const N = cands.length;
        // te veel kandidaten: vaste steekproef (de verhoudingen blijven gelijk)
        const cs = N > MAX_CAND ? cands.filter((_, k) => k % Math.ceil(N / MAX_CAND) === 0) : cands, n = cs.length;
        const e = expected(gc, cs);
        let best = Infinity, worse = 0, same = 0;
        for (const s of sample) { const x = expected(s, cs); if (x < best) best = x; if (x > e + 1e-9) worse++; else if (Math.abs(x - e) <= 1e-9) same++; }
        for (const c of cs.length <= 60 ? cs : []) { const x = expected(c, cs); if (x < best) best = x; }
        best = Math.min(best, e);
        // bij 1 of 2 opties: wie een mogelijk antwoord gokt, speelt perfect; een ander woord is (bijna) verspild
        const isCand = N <= 2 && cands.some(a => a.every((x, k) => x === gc[k]));
        const eff = N <= 2 ? (isCand ? 1 : N === 2 && e < 2 - 1e-9 ? 0.5 : 0) : n - best > 1e-9 ? Math.max(0, (n - e) / (n - best)) : 1;
        out.push({ i, N, eff: Math.round(eff * 1000) / 1000, ...(N <= 6 ? { c: cands.map(a => String.fromCharCode(...a.map(x => x + 97))) } : {}), pct: Math.round(1000 * (worse + same / 2) / sample.length) / 1000,
          dt: b.ts?.[i] != null && b.ts?.[i - 1] != null ? b.ts[i] - b.ts[i - 1] : null, aw: b.aw?.[i] ?? null });
      }
      const pn = patNum(p[i]);
      cands = cands.filter(a => pat(gc, a) === pn);
    }
    return out;
  }
  return { analyze };
}

/* ---------- rapport per speler ---------- */
const HUMAN_CEIL = 0.9; // gemiddelde efficiëntie van een heel sterke menselijke speler
const PRIOR = { mu: 0.8, sd: 0.2, w: 150 }; // verwachting voor mensen, tot er genoeg eigen data is

/** Gemiddelde en spreiding van alle geanalyseerde gokken (alle spelers), met prior. */
export function population(lists) {
  let n = 0, s = 0, s2 = 0;
  for (const l of lists) for (const x of l) { n++; s += x.eff; s2 += x.eff * x.eff; }
  const N = n + PRIOR.w;
  const mu = (s + PRIOR.mu * PRIOR.w) / N;
  const v = (s2 + (PRIOR.sd ** 2 + PRIOR.mu ** 2) * PRIOR.w) / N - mu * mu;
  return { mu, sd: Math.max(0.08, Math.sqrt(Math.max(0, v))), n };
}

/**
 * games: [{ t, k, id, w, n, solved, a: [analyse per gok], f: snelle invoer, d: ELO-verschil zonder bonussen }], nieuwste eerst.
 * Geeft { conf (0-100), score, n, reasons: [{ id, ...waarden }], games: [verdachtste potjes] }.
 */
/** Vaste openingen: dezelfde reeks eerste gokken (bv. abeng → scout) in ROUTINE_MIN potjes of meer, en
 *  dat ondanks verschillende kleuren op de gokken ervoor. Zo'n gok komt uit het hoofd, niet uit een solver
 *  (een solver kiest bij andere kleuren een ander woord), dus telt niet mee.
 *  boards: [{ g: woorden, p: patronen }]. Geeft een Set van 'woord1,woord2,…'. */
export const ROUTINE_MIN = 3;
export function routines(boards) {
  const n = new Map();
  for (const b of boards) {
    const g = b?.g || [], p = b?.p || [];
    for (let i = 1; i < Math.min(3, g.length); i++) {
      const k = g.slice(0, i + 1).join(','), e = n.get(k) || { c: 0, pats: new Set() };
      e.c++; e.pats.add(p.slice(0, i).join(',')); n.set(k, e);
    }
  }
  return new Set([...n].filter(([, e]) => e.c >= ROUTINE_MIN && e.pats.size >= 2).map(([k]) => k));
}
export const isRoutine = (set, guesses, i) => set.has(guesses.slice(0, i + 1).join(','));

export function playerReport(games00, pop) {
  const games0 = games00.map(g => g.a?.some(x => x.N < 3) ? { ...g, a: g.a.filter(x => x.N >= 3) } : g);
  // vaste openingscombinaties eruit halen (ze blijven zichtbaar op het bord, gemarkeerd als r)
  const R = routines(games0.map(g => g.b || {}));
  const games = games0.map(g => g.a?.length && R.size ? { ...g, a: g.a.filter(x => !isRoutine(R, g.b?.g || [], x.i)), ra: g.a.filter(x => isRoutine(R, g.b?.g || [], x.i)).map(x => ({ ...x, r: 1 })) } : g);
  const G = games.flatMap(g => (g.a || []).map(x => ({ ...x, g })));
  const n = G.length, reasons = [];
  // stat: statistische signalen (tellen pas volledig mee bij genoeg gokken)
  // flag: rode vlaggen die op zich al veel zeggen (tellen meteen volledig)
  let stat = 0, flag = 0;
  const add = (id, w, vals, red = false) => { if (w > 0) { red ? (flag += w) : (stat += w); reasons.push({ id, w: Math.round(w * 100) / 100, ...vals }); } };

  // 1. kwaliteit van de gokken t.o.v. de rest (z-score)
  const mean = n ? G.reduce((s, x) => s + x.eff, 0) / n : 0;
  // vergelijken met een sterke menselijke speler, niet met het gemiddelde: zo valt
  // iemand die gewoon beter is dan de rest niet op, een solver wel
  const ref = Math.max(HUMAN_CEIL, pop.mu + 0.06);
  const z = n ? (mean - ref) / (pop.sd / Math.sqrt(n)) : 0;
  const top = n ? G.filter(x => x.eff >= 0.97).length / n : 0;
  if (n >= 8) add('quality', Math.max(0, (z - 1) / 1.5) + (top >= 0.6 ? (top - 0.5) * 2 : 0), { eff: Math.round(mean * 100), top: Math.round(top * 100), z: Math.round(z * 10) / 10, ref: Math.round(ref * 100), n });

  // 2. sterke gokken bij veel kandidaten, heel snel
  const hard = G.filter(x => x.N >= 20 && x.dt != null);
  const fast = hard.filter(x => x.eff >= 0.97 && x.dt < 6000);
  if (fast.length >= 3 && fast.length / hard.length >= 0.5) add('fastStrong', 0.5 + fast.length / hard.length, { k: fast.length, of: hard.length });

  // 3. denktijden verdacht gelijk (een script wacht vaak even lang)
  const dts = G.map(x => x.dt).filter(x => x != null && x > 0);
  if (dts.length >= 12) {
    const m = dts.reduce((s, x) => s + x, 0) / dts.length, cv = Math.sqrt(dts.reduce((s, x) => s + (x - m) ** 2, 0) / dts.length) / m;
    if (cv < 0.3) add('steady', (0.3 - cv) * 5, { cv: Math.round(cv * 100) / 100, sec: Math.round(m / 100) / 10 });
  }

  // 4. venster verlaten en dan met een (bijna) perfecte gok terugkomen: de typische
  //    "even opzoeken als ik vastzit". Vergeleken met hoe goed dezelfde speler gokt
  //    als hij het venster niet verlaat (eigen basislijn).
  const withAw = G.filter(x => x.aw != null), away = withAw.filter(x => x.aw >= 1500), here = withAw.filter(x => x.aw < 1500);
  const avg = l => l.reduce((s, x) => s + x.eff, 0) / l.length;
  if (away.length >= 3) {
    const share = away.length / withAw.length, effA = avg(away), effH = here.length >= 5 ? avg(here) : null;
    const w = share * 0.8 + Math.max(0, effA - 0.85) * 10 + (effH != null ? Math.max(0, effA - effH - 0.05) * 5 : 0);
    if (effA >= 0.88 && w >= 0.5) add('away', w, { k: away.length, of: withAw.length, effA: Math.round(effA * 100), effH: effH == null ? '–' : Math.round(effH * 100) }, true);
  }
  // 4b. moeilijke posities (30+ mogelijke woorden) bijna altijd perfect opgelost
  //     (sterke spelers halen hier ook veel, dus pas vanaf 90% topgokken)
  const hardP = G.filter(x => x.N >= 30), hardS = hardP.filter(x => x.eff >= 0.97);
  if (hardP.length >= 8 && hardS.length / hardP.length >= 0.9) add('clutch', (hardS.length / hardP.length - 0.8) * 8, { k: hardS.length, of: hardP.length });

  // 5. woorden die in één keer verschijnen (sneller dan typen)
  const j = games.reduce((s, g) => s + (g.f || 0), 0), dg = games.filter(g => g.k !== 's').reduce((s, g) => s + (g.n || 0), 0);
  if (j >= 3 && j / Math.max(1, dg) >= 0.3) add('paste', 0.5 + j / Math.max(1, dg), { k: j, of: dg });

  // 6. uitslagen: heel weinig pogingen, ELO-sprong
  const solved = games.filter(g => g.solved);
  const avgN = solved.length ? solved.reduce((s, g) => s + g.n, 0) / solved.length : 0;
  if (solved.length >= 15 && avgN <= 3.3) add('guesses', (3.5 - avgN) * 1.5, { avg: Math.round(avgN * 10) / 10, k: solved.length });
  const jump = games.filter(g => g.k === 'r' && g.d != null).slice(0, 10).reduce((s, g) => s + g.d, 0);
  if (jump >= 150) add('jump', (jump - 100) / 150, { d: jump });

  const sampleF = Math.min(1, n / 25), score = stat * sampleF + flag;
  const conf = Math.round(100 * (1 - Math.exp(-score)));

  // verdachtste potjes: hoogste gemiddelde eff, snelle sterke gokken, focusverlies
  const gs = games.filter(g => g.a?.length).map(g => {
    const e = g.a.reduce((s, x) => s + x.eff, 0) / g.a.length;
    const s = e + 0.15 * g.a.filter(x => x.eff >= 0.97 && x.dt != null && x.dt < 6000).length + 0.1 * g.a.filter(x => x.aw >= 1500).length + 0.1 * (g.f || 0);
    return { ...g, eff: Math.round(e * 100), s };
  }).sort((a, b) => b.s - a.s).slice(0, 6).map(({ ra, ...g }) => ({ ...g, a: [...g.a, ...(ra || [])].sort((x, y) => x.i - y.i) }));
  return { conf, score: Math.round(score * 100) / 100, n, eff: Math.round(mean * 100), away: away.length, reasons, games: gs };
}

export const SUS_CONF = 35; // vanaf deze zekerheid in de admin-inbox
