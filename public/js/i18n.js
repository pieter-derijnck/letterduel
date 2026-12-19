/**
 * Vertalingen (Nederlands / Engels).
 * Standaard volgt de taal je browser/computer (nl… → Nederlands, anders Engels);
 * kies je zelf een taal, dan onthoudt de browser die keuze.
 * In de HTML: data-i18n="sleutel" (tekst), data-i18n-html (met opmaak), data-i18n-ph (placeholder).
 */
const KEY = 'letterduel.lang';
export const LANGS = ['nl', 'en'];

const STR = {
  nl: {
    'nav.play': 'Spelen', 'nav.leaderboard': 'Ranglijst', 'nav.friends': 'Vrienden',
    'who.connecting': 'Verbinden…', 'who.loading': 'Laden…', 'who.out': 'Niet ingelogd', 'who.local': '(lokaal)', 'who.logout': 'uitloggen',
    'mode.local': 'Lokale testmodus: geen server gevonden, dus alle data staat in deze browser. Open een tweede tabblad met een andere spelersnaam om een duel te testen. Start <code>npm start</code> voor de echte server.',
    'hero.title': 'Raad het woord sneller dan je tegenstander.',
    'hero.sub': 'Vijf letters, zes pogingen, drie minuten. Hetzelfde Engelse woord voor jullie allebei: wie het snelst en met de minste pogingen raadt, scoort de meeste punten en pakt de ELO.',
    'ban.timeout': 'Je hebt een time-out tot {d}: je kan tot dan geen nieuwe potjes starten.', 'ban.perm': 'Je account is geschorst: je kan geen nieuwe potjes starten.', 'ban.reason': 'Reden: {r}',
    'adm.intro': 'Elke gok (behalve de eerste) krijgt een efficiëntie: hoeveel mogelijke oplossingen hij gemiddeld wegstreept, vergeleken met de beste gok uit 1500 woorden (100% = zo goed als een solver). Mensen halen gemiddeld {mu}% (spreiding {sd}%, {n} gokken geanalyseerd). Wie heel vaak een van de topgokken kiest, valt over veel gokken heen op, ook als het niet telkens de allerbeste is. Daarbij tellen denktijd, het venster verlaten vlak voor een sterke gok, supersnel invoeren en ELO-sprongen. De zekerheid groeit met het aantal gokken. Het blijft een aanwijzing, geen bewijs: kijk zelf naar de potjes voor je bant. Nog te analyseren: {p} potjes.',
    'adm.open': 'Klik om het bord te zien', 'adm.noBoard': 'Geen bord bewaard.', 'adm.opener': 'opening (telt niet mee)', 'adm.left': '{N} mogelijke woorden', 'adm.few': '≤2 mogelijk, telt niet mee', 'adm.away': 'weg',
    'adm.sus': 'Verdacht', 'adm.all': 'Alle spelers', 'adm.none': 'Niemand verdacht op dit moment.', 'adm.conf': 'zekerheid', 'adm.sample': '{n} gokken geanalyseerd · gemiddelde efficiëntie {e}%',
    'adm.games': 'Verdachtste potjes', 'adm.when': 'Wanneer', 'adm.mode': 'Soort', 'adm.perGuess': 'Per gok: efficiëntie · denktijd · 👁 = venster verlaten', 'adm.guessTip': 'Gok {i}: {N} mogelijke woorden, efficiëntie {e}%, beter dan {p}% van alle woorden',
    'adm.noReasons': 'Geen verdachte patronen.', 'adm.reasonPh': 'Reden (optioneel, de speler ziet die)', 'adm.to24': 'Time-out 24 u', 'adm.to7': 'Time-out 7 d', 'adm.ban': 'Ban', 'adm.unban': 'Opheffen', 'adm.dismiss': 'Bekeken, niets aan de hand', 'adm.sure': 'Zeker? Klik nog eens',
    'adm.banned': 'geband', 'adm.timeoutUntil': 'time-out tot {d}', 'adm.seenAt': 'bekeken bij {c}%',
    'adm.r.quality': 'Gokken zijn uitzonderlijk sterk: gemiddeld {eff}% efficiënt, {top}% bij de topgokken ({z} standaardafwijkingen boven een sterke speler met {ref}%, {n} gokken)', 'adm.r.fastStrong': '{k} van de {of} moeilijke gokken waren topgokken binnen 6 seconden', 'adm.r.steady': 'Denktijden verdacht gelijk (gemiddeld {sec} s, variatie {cv})', 'adm.r.away': '{k} van de {of} gokken kwamen na het venster te verlaten, en die waren gemiddeld {effA}% efficiënt (zonder weggaan: {effH}%)', 'adm.r.clutch': '{k} van de {of} moeilijke posities (30+ mogelijke woorden) bijna perfect opgelost', 'adm.r.paste': '{k} van de {of} woorden verschenen in één keer (sneller dan typen)', 'adm.r.guesses': 'Gemiddeld maar {avg} pogingen over {k} geraden woorden', 'adm.r.jump': 'ELO-sprong van +{d} over de laatste 10 ranked duels',
    'g.shield': 'Bord verborgen: klik in het venster om verder te spelen.',
    'g.tapType': '⌨ Tik om te typen',
    'ach.new': 'Achievement behaald!', 'ach.up': 'Level omhoog!', 'ach.title': 'Achievements', 'ach.total': '{l}/{m} levels', 'ach.level': 'Level {l}', 'ach.locked': 'nog niet behaald', 'ach.next': 'volgende: {d} ({v}/{n})', 'ach.max': 'maximaal level!', 'ach.more': 'Toon meer achievements ({n})', 'ach.pinHint': 'Klik op een behaald achievement om het uit te lichten (max 3). Je tegenstander ziet ze tijdens een duel.', 'ach.pinFull': 'Je kan maximaal 3 achievements uitlichten. Klik eerst een uitgelichte aan om hem weg te halen.',
    'card.daily': 'Woord van de dag', 'daily.text': 'Iedereen krijgt hetzelfde woord. Eén poging per dag, om middernacht komt er een nieuw.', 'btn.daily': 'Speel het woord van vandaag', 'daily.played': 'Jij: {r} · #{k} van {n}. Nieuw woord over {h}.', 'daily.res': '{n}/6 in {s}', 'daily.fail': 'niet geraden', 'daily.none': 'Nog niemand speelde vandaag. Wees de eerste!', 'daily.count': '{n} spelers vandaag', 'g.daily': 'Woord van de dag', 'daily.title': 'Woord van de dag', 'daily.rank': 'Je staat #{k} van {n} vandaag', 'daily.share': 'Kopieer resultaat', 'daily.copied': 'Gekopieerd!', 'daily.resumed': 'Je woord van de dag liep nog: speel verder, de klok liep door.', 'quit.daily': 'Opgeven telt als niet geraden, en je kan het woord van vandaag niet opnieuw spelen.',
    'card.ranked': 'Ranked duel', 'card.solo': 'Solo ladder', 'card.bot': 'Oefenen tegen de bot', 'card.private': 'Privé duel',
    'card.botText': 'Een duel zoals online, tegen Letterbot. Telt niet mee voor je ELO. Je kan dit ook spelen terwijl je in de wachtrij voor ranked staat.',
    'card.privateText': 'Daag een vriend uit voor een potje zonder ELO. Voeg eerst vrienden toe via de ranglijst of zoekfunctie.',
    'btn.find': 'Zoek tegenstander', 'btn.stopFind': 'Stop zoeken', 'btn.solo': 'Start solo', 'btn.toFriends': 'Naar vrienden',
    'bot.easy': 'Makkelijk', 'bot.normal': 'Normaal', 'bot.hard': 'Moeilijk',
    'recent': 'Recente duels',
    'lb.title': 'Ranglijst', 'lb.player': 'Speler', 'lb.wld': 'W-V-G', 'lb.played': 'Gespeeld', 'lb.avgPts': 'Gem. punten', 'lb.avgGuesses': 'Gem. pogingen',
    'lb.empty': 'Nog niemand op deze ranglijst. Speel een potje en sta bovenaan.',
    'fr.title': 'Vrienden', 'fr.search': 'Spelers zoeken', 'fr.searchPh': 'Zoek op spelersnaam', 'fr.requests': 'Verzoeken', 'fr.mine': 'Je vrienden',
    'fr.none': 'Nog geen vrienden. Zoek een speler en stuur een verzoek.', 'fr.noReq': 'Geen openstaande verzoeken.', 'fr.noPlayers': 'Geen spelers gevonden.',
    'fr.challenge': 'Daag uit', 'fr.sent': 'Verzoek verstuurd', 'fr.accept': 'Accepteer', 'fr.add': '+ Vriend', 'fr.decline': 'Weiger', 'fr.remove': 'Verwijder vriend',
    'player': 'Speler',
    'game.quit': 'Opgeven', 'game.opp': 'Tegenstander', 'game.spectate': 'Live meekijken', 'game.guessing': 'Aan het raden',
    'login.title': 'Inloggen', 'login.pick': 'Kies je spelersnaam',
    'login.text': 'Log in of maak een account. Je naam zien anderen op de ranglijst.',
    'login.localText': 'Lokale testmodus: je data blijft in deze browser. Open een tweede tabblad met een andere naam om tegen jezelf te duelleren.',
    'login.name': 'Spelersnaam', 'login.pw': 'Wachtwoord (min. 6 tekens)', 'login.go': 'Inloggen', 'login.play': 'Spelen', 'login.register': 'Account maken', 'login.or': 'of',
    'login.badName': 'Gebruik 3 tot 16 letters, cijfers of _.', 'login.shortPw': 'Wachtwoord moet minstens 6 tekens zijn.',
    'login.taken': 'Die naam is al bezet.', 'login.bad': 'Naam of wachtwoord klopt niet.',
    'login.googleFail': 'Inloggen met Google lukte niet: ', 'login.googleText': 'Je bent ingelogd met Google. Deze naam zien anderen op de ranglijst; je e-mailadres niet.',
    'login.googleExpired': 'Google-login verlopen, probeer opnieuw.', 'login.googleDown': 'Google niet bereikbaar',
    'err.generic': 'Dat lukte niet: ', 'err.unknown': 'fout',
    'stats.duels': '{n} duels · {w} gewonnen, {l} verloren, {d} gelijk', 'stats.avg': ' · gem. {p} punten', 'stats.avgG': ', {g} pogingen',
    'stats.noDuels': 'Nog geen duels gespeeld.',
    'stats.solo': '{n} solo-potjes · {w} geraden · hoogste {b}', 'stats.noSolo': 'Speel tegen jezelf. Hoe hoger je rating, hoe moeilijker de woorden.',
    'inv.challenges': '{name} daagt je uit voor een privé duel.', 'inv.play': 'Spelen', 'inv.no': 'Nee',
    'inv.waiting': 'Wachten tot {name} je uitdaging aanneemt…', 'inv.cancel': 'Annuleer',
    'hist.won': 'Gewonnen', 'hist.lost': 'Verloren', 'hist.draw': 'Gelijk', 'hist.vs': '{r} tegen {name}', 'hist.private': 'privé', 'hist.word': 'woord',
    'hist.none': 'Nog geen duels. Zoek een tegenstander of daag een vriend uit.',
    'q.searching': 'Zoeken…', 'q.found': 'Tegenstander gevonden!', 'q.inQueue': 'Je staat in de wachtrij voor ranked. Vindt het spel iemand, dan stopt dit botduel.',
    'q.left': 'Zoeken naar een tegenstander… nog {t}', 'q.fail': 'Zoeken lukte niet, probeer opnieuw.',
    'q.nobody': 'Niemand gevonden. Probeer het zo nog eens, of daag een vriend uit.', 'q.botStopped': 'Tegenstander gevonden! Het botduel is gestopt.',
    'q.lobby': '{name} zoekt nu een tegenstander!',
    'res.rematch': 'Rematch', 'res.rematchSent': 'Rematch gevraagd aan {name}', 'inv.rematch': '{name} wil een rematch', 'inv.rematchR': '{name} wil een ranked rematch', 'inv.toast': '{name} daagt je uit (zie Spelen)', 'inv.rematchToast': '{name} wil een rematch (zie Spelen)', 'sound.on': 'Geluid aan', 'sound.off': 'Geluid uit',
    'season.now': 'Seizoen {m} · nog {d} {dd}', 'season.day': 'dag', 'season.days': 'dagen', 'season.bonus': 'incl. +{b} seizoensbonus', 'season.prev': 'vorig seizoen {r}', 'season.boost': 'inhaalbonus ×{x}', 'season.badge': '#{p} {m} {s}',
    'rank.streak': '🔥 {n} op rij', 'rank.bestStreak': 'beste reeks {n}', 'rank.bonus': 'incl. +{b} reeksbonus (🔥 {n} op rij)', 'rank.bonusShort': '+{b} reeksbonus', 'rank.newRank': 'Nieuwe rang:', 'rank.cheater': 'Cheater', 'rank.cheaterTip': 'Geband voor valsspelen: telt niet mee in de ranking',
    'res.noElo': 'Privé duel, geen ELO.', 'res.won': 'Gewonnen!', 'res.lost': 'Verloren', 'res.draw': 'Gelijkspel',
    'res.line': '{n} pogingen · {s} s', 'res.quit': 'opgegeven', 'res.notSolved': 'niet geraden',
    'res.word': 'Het woord was', 'res.you': 'Jij', 'res.next': 'Verder', 'res.bot': 'Botduel ({lvl}), geen ELO.',
    'kb.enter': 'Enter', 'kb.back': 'Wissen',
    'g.solo': 'Solo · woordrating {r}', 'g.ranked': 'Ranked duel', 'g.bot': 'Botduel · {lvl}', 'g.private': 'Privé duel',
    'g.ready': 'Klaar…', 'g.go': 'Gaan!', 'g.late': 'Te laat begonnen: dit duel telt als opgegeven. Wachten op de uitslag…',
    'g.solvedIn': 'Geraden in {n} · {p} pnt', 'g.quitShort': 'Opgegeven', 'g.notSolved': 'Niet geraden', 'g.tries': '{n} pogingen',
    'g.need5': 'Vijf letters nodig', 'g.invalid': 'Geen geldig woord',
    'g.points': '{p} punten', 'g.timeUpLbl': 'Tijd is op', 'g.youSolved': 'Jij: geraden in ', 'g.youQuit': 'Jij: opgegeven na ', 'g.youDone': 'Jij: klaar na ', 'g.stillOn': ' · duel loopt nog',
    'g.waitSolved': 'Geraden! Wachten op je tegenstander…', 'g.waitQuit': 'Opgegeven. Wachten op je tegenstander…', 'g.waitTime': 'De tijd is op. Wachten op de uitslag…', 'g.waitDone': 'Klaar. Wachten op je tegenstander…',
    'lost.title': 'Duel weggevallen', 'lost.text': 'De server is herstart en kent dit duel niet meer, dus je tegenstander ziet je zetten niet. Dit duel telt niet mee voor je ELO.', 'lost.back': 'Terug',
    'quit.title': 'Opgeven?', 'quit.solo': 'Dit telt als niet geraden.', 'quit.duel': 'Je tegenstander speelt verder; jij krijgt punten voor je beste rij.', 'quit.yes': 'Opgeven', 'quit.no': 'Verder spelen',
    'solo.hint': 'Raad het woord. Je tijd telt een beetje mee.', 'solo.fail': 'Solo starten lukte niet: ',
    'solo.solvedIn': 'Geraden in {n}', 'solo.notSolved': 'Niet geraden', 'solo.wordRating': 'woordrating', 'solo.again': 'Nog een', 'solo.done': 'Klaar',
    'warn.profile': 'Profiel laden lukte niet: ', 'warn.words': 'De woordenlijst kon niet geladen worden. Open het spel via een webserver (Live Server of npm start), niet als los bestand.',
    'footer': 'Woordenlijsten: ENABLE (publiek domein) en <a href="https://en.wiktionary.org/">Wiktionary</a> via <a href="https://kaikki.org/">kaikki.org</a> (CC BY-SA 4.0); moeilijkheid op basis van <a href="https://github.com/hermitdave/FrequencyWords">FrequencyWords</a> van Hermit Dave (CC BY-SA 4.0). Letterduel is een eigen spel; de woorden zijn Engels.',
    'adm.routine': 'vaste opening', 'adm.routineTip': 'Deze speler opent vaak met precies deze woorden (3+ keer): uit het hoofd, dus telt niet mee.',
    'h.acc': 'nauwkeurigheid', 'h.accWait': 'nauwkeurigheid wordt berekend…', 'h.opener': 'opening', 'h.accHit': 'Geraden! Het percentage zegt hoe slim de gok was, niet of hij juist was.', 'h.opts': '{n} opties', 'h.opt1': '1 optie', 'h.optsTip': 'Opties = woorden die nog het antwoord kunnen zijn. Antwoorden komen altijd uit de lijst met gewone woorden: zeldzame woorden (zoals felly) mag je gokken, maar ze zijn nooit het antwoord.', 'h.accTip': 'Er waren nog {N} mogelijke woorden. Deze gok streepte er {e}% zo veel weg als de best mogelijke gok.',
    'asp.btn': 'Seizoenseinde testen', 'asp.title': 'Proefrun: einde seizoen {s}', 'asp.intro': 'Zo zou de seizoenswissel nu uitpakken voor {n} spelers ({w} documenten). Er is niets opgeslagen: de echte stand blijft zoals hij is.',
    'asp.player': 'Speler', 'asp.popup': 'Popup', 'asp.banned': '(geband, telt niet mee)', 'asp.none': 'Niemand', 'asp.nobody': 'Niemand speelde dit seizoen.', 'asp.only': 'Voorbeeld: dit verandert niets.',
    'recap.title': 'Seizoen {s} is voorbij!', 'recap.intro': 'Iedereen begint opnieuw op {r}. Zo eindigde jouw seizoen:', 'recap.place': 'plaats {p} van {of} · {n} potjes',
    'recap.bonus': 'Inhaalbonus: je winst telt ×{x} en zakt naarmate je terug naar {r} klimt (stopt na 5 verliezen).', 'recap.noBonus': 'Geen inhaalbonus (je eindigde niet boven de startrating).',
    'recap.badges': 'Verdiende badges', 'recap.top': 'Top 5 {m}', 'recap.ok': 'Op naar het nieuwe seizoen!',
    'cmp.sec.duel': 'Duels', 'cmp.solvedPct': 'Geraden %', 'cmp.fastest': 'Snelste', 'cmp.winsTip': 'Aantal stats waarin {n} beter is', 'cmp.sec.solo': 'Solo', 'cmp.sec.daily': 'Woord van de dag', 'cmp.sec.all': 'Algemeen', 'cmp.solved': 'Geraden', 'cmp.avgMs': 'Gem. tijd (geraden)', 'cmp.avgWord': 'Gem. woordrating', 'cmp.hardest': 'Moeilijkste geraden woord', 'cmp.dailyN': 'Gespeeld', 'cmp.dailyTop': 'In ≤3 geraden', 'cmp.accAll': 'Nauwkeurigheid (alles)',
    'cmp.title': 'Spelers vergelijken', 'cmp.btn': '⚖ Vergelijk', 'cmp.pick': 'Kies een speler…', 'cmp.swap': 'Wissel om', 'cmp.choose': 'Kies twee spelers om te vergelijken.',
    'cmp.h2h': '{n} onderlinge duels · {d} gelijk', 'cmp.noH2h': 'Nog geen onderlinge duels', 'cmp.h2hElo': 'ELO onderling voor {name}: {d}', 'cmp.recent': 'Onderlinge duels',
    'cmp.elo': 'ELO', 'cmp.peak': 'Piek-ELO', 'cmp.duels': 'Duels', 'cmp.wld': 'W / V / G', 'cmp.winPct': 'Winst', 'cmp.acc': 'Nauwkeurigheid', 'cmp.avgPts': 'Gem. punten',
    'cmp.solvePct': 'Geraden (duel)', 'cmp.avgGuesses': 'Gem. gokken', 'cmp.bestMs': 'Snelste duel', 'cmp.bestStreak': 'Beste winstreeks', 'cmp.solo': 'Solo-ELO', 'cmp.soloPeak': 'Piek solo-ELO',
    'cmp.soloGames': "Solo's", 'cmp.soloPct': 'Geraden (solo)', 'cmp.soloBestMs': 'Snelste solo', 'cmp.ach': 'Achievement-levels',
    'cmp.accTip': 'Gemiddeld hoeveel mogelijke woorden een gok wegstreept, vergeleken met de best mogelijke gok (100% = perfect). De eerste gok telt niet mee. Pas zichtbaar na 10 gokken.',
    'nav.history': 'Profiel', 'h.you': 'jij', 'h.back': '← Ranglijst', 'h.line': '{e} ELO · solo {s} · {g} duels ({w}W {l}V {d}G)', 'h.noPlayer': 'Deze speler bestaat niet (meer).', 'h.keepOther': 'De laatste 50 duels en 50 solo\'s van deze speler. Klik op een potje om het bord te zien en af te spelen.', 'h.title': 'Geschiedenis', 'h.recent': 'Laatste potjes',
    'h.keep': 'De laatste 50 duels en 50 solo\'s worden bewaard. Klik op een potje om het bord te zien en af te spelen.',
    'h.current': 'Huidig', 'h.peak': 'Hoogste', 'h.low': 'Laagste', 'h.winrate': 'Winst (ranked)', 'h.solvedPct': 'Geraden',
    'h.noDuels': 'Nog geen duels in je geschiedenis. Speel een ranked of privé duel.', 'h.noSolo': 'Nog geen solo-potjes in je geschiedenis.',
    'h.noGraph': 'Speel een potje om je ELO-grafiek te zien.', 'h.chartAria': 'ELO-verloop', 'h.start': 'start', 'h.games': '{n} potjes', 'h.games1': '1 potje', 'h.gameN': 'potje {n}',
    'h.res.w': 'W', 'h.res.l': 'V', 'h.res.d': 'G', 'h.res.ws': '✓', 'h.res.ls': '✗',
    'h.solo': 'Solo', 'h.vs': 'tegen', 'h.inN': 'in {n} · {s}', 'h.replay': 'Afspelen',
    'lb.search': 'Zoek spelers', 'h.min': ' min', 'h.hr': 'u', 'h.day': 'd', 'h.peakElo': 'piek-ELO', 'h.soloGames': 'solo-potjes', 'h.solvedW': 'geraden', 'h.bestTime': 'snelste', 'h.winW': 'winst',
    'h.avgPts': 'gem. punten', 'h.avgGuesses': 'gem. pogingen', 'h.count': 'laatste {n}', 'h.pick': 'Klik op een potje om de details te zien.',
    'h.R.w': 'WINST', 'h.R.l': 'VERLIES', 'h.R.d': 'GELIJK', 'h.R.ws': 'GERADEN', 'h.R.ls': 'MIS', 'h.forfeit': 'OPGEGEVEN', 'h.agoN': '{n} potjes geleden', 'h.last': 'laatste potje',
    'btn.reload': 'Herladen', 'warn.crash': 'Er ging iets mis op deze pagina.', 'warn.waiting': 'De server start op of wordt bijgewerkt. Even geduld, we proberen het automatisch opnieuw…', 'lb.loading': 'Laden…', 'g.resumed': 'Je duel liep nog: speel verder, de klok liep door.', 'solo.resumed': 'Je solo-potje liep nog: speel verder, de klok liep door.', 'lb.myStats': 'Mijn statistieken',
    'lang.label': 'Taal', 'explain.ranked': 'Hoe werken punten en ELO?', 'explain.solo': 'Hoe werkt de solo-ELO?',
  },
  en: {
    'nav.play': 'Play', 'nav.leaderboard': 'Leaderboard', 'nav.friends': 'Friends',
    'who.connecting': 'Connecting…', 'who.loading': 'Loading…', 'who.out': 'Not logged in', 'who.local': '(local)', 'who.logout': 'log out',
    'mode.local': 'Local test mode: no server found, so all data lives in this browser. Open a second tab with another player name to test a duel. Run <code>npm start</code> for the real server.',
    'hero.title': 'Guess the word faster than your opponent.',
    'hero.sub': 'Five letters, six guesses, three minutes. The same English word for both of you: whoever solves it fastest and in the fewest guesses scores the most points and takes the ELO.',
    'ban.timeout': 'You have a time-out until {d}: you cannot start new games until then.', 'ban.perm': 'Your account is suspended: you cannot start new games.', 'ban.reason': 'Reason: {r}',
    'adm.intro': 'Every guess (except the first) gets an efficiency: how many possible answers it eliminates on average, compared with the best guess out of 1500 words (100% = as good as a solver). Humans average {mu}% (spread {sd}%, {n} guesses analysed). Someone who very often picks one of the top guesses stands out over many guesses, even if it is not always the very best. Think time, leaving the window right before a strong guess, super-fast input and ELO jumps count too. Confidence grows with the number of guesses. It is a hint, not proof: look at the games yourself before banning. Still to analyse: {p} games.',
    'adm.open': 'Click to see the board', 'adm.noBoard': 'No board stored.', 'adm.opener': 'opener (not counted)', 'adm.left': '{N} possible words', 'adm.few': '≤2 possible, not counted', 'adm.away': 'away',
    'adm.sus': 'Suspicious', 'adm.all': 'All players', 'adm.none': 'Nobody suspicious right now.', 'adm.conf': 'confidence', 'adm.sample': '{n} guesses analysed · average efficiency {e}%',
    'adm.games': 'Most suspicious games', 'adm.when': 'When', 'adm.mode': 'Type', 'adm.perGuess': 'Per guess: efficiency · think time · 👁 = left the window', 'adm.guessTip': 'Guess {i}: {N} possible words, efficiency {e}%, better than {p}% of all words',
    'adm.noReasons': 'No suspicious patterns.', 'adm.reasonPh': 'Reason (optional, the player sees it)', 'adm.to24': 'Time-out 24 h', 'adm.to7': 'Time-out 7 d', 'adm.ban': 'Ban', 'adm.unban': 'Lift', 'adm.dismiss': 'Reviewed, all good', 'adm.sure': 'Sure? Click again',
    'adm.banned': 'banned', 'adm.timeoutUntil': 'time-out until {d}', 'adm.seenAt': 'reviewed at {c}%',
    'adm.r.quality': 'Guesses are exceptionally strong: {eff}% efficient on average, {top}% top guesses ({z} standard deviations above a strong player at {ref}%, {n} guesses)', 'adm.r.fastStrong': '{k} of {of} hard guesses were top guesses within 6 seconds', 'adm.r.steady': 'Think times suspiciously even (avg {sec} s, variation {cv})', 'adm.r.away': '{k} of {of} guesses came after leaving the window, and they were {effA}% efficient on average (without leaving: {effH}%)', 'adm.r.clutch': '{k} of {of} hard positions (30+ possible words) solved almost perfectly', 'adm.r.paste': '{k} of {of} words appeared at once (faster than typing)', 'adm.r.guesses': 'Only {avg} guesses on average over {k} solved words', 'adm.r.jump': 'ELO jump of +{d} over the last 10 ranked duels',
    'g.shield': 'Board hidden: click in the window to keep playing.',
    'g.tapType': '⌨ Tap to type',
    'ach.new': 'Achievement unlocked!', 'ach.up': 'Level up!', 'ach.title': 'Achievements', 'ach.total': '{l}/{m} levels', 'ach.level': 'Level {l}', 'ach.locked': 'not unlocked yet', 'ach.next': 'next: {d} ({v}/{n})', 'ach.max': 'max level!', 'ach.more': 'Show more achievements ({n})', 'ach.pinHint': 'Click an unlocked achievement to feature it (max 3). Your opponent sees them during a duel.', 'ach.pinFull': 'You can feature at most 3 achievements. Click a featured one first to remove it.',
    'card.daily': 'Word of the day', 'daily.text': 'Everyone gets the same word. One try per day, a new word at midnight.', 'btn.daily': "Play today's word", 'daily.played': 'You: {r} · #{k} of {n}. New word in {h}.', 'daily.res': '{n}/6 in {s}', 'daily.fail': 'not solved', 'daily.none': 'Nobody played today yet. Be the first!', 'daily.count': '{n} players today', 'g.daily': 'Word of the day', 'daily.title': 'Word of the day', 'daily.rank': 'You are #{k} of {n} today', 'daily.share': 'Copy result', 'daily.copied': 'Copied!', 'daily.resumed': 'Your word of the day was still running: carry on, the clock kept going.', 'quit.daily': "Giving up counts as not solved, and you can't replay today's word.",
    'card.ranked': 'Ranked duel', 'card.solo': 'Solo ladder', 'card.bot': 'Practice against the bot', 'card.private': 'Private duel',
    'card.botText': 'A duel just like online, against Letterbot. Does not count for your ELO. You can also play this while you wait in the ranked queue.',
    'card.privateText': 'Challenge a friend to a game without ELO. Add friends first via the leaderboard or search.',
    'btn.find': 'Find opponent', 'btn.stopFind': 'Stop searching', 'btn.solo': 'Start solo', 'btn.toFriends': 'Go to friends',
    'bot.easy': 'Easy', 'bot.normal': 'Normal', 'bot.hard': 'Hard',
    'recent': 'Recent duels',
    'lb.title': 'Leaderboard', 'lb.player': 'Player', 'lb.wld': 'W-L-D', 'lb.played': 'Played', 'lb.avgPts': 'Avg. points', 'lb.avgGuesses': 'Avg. guesses',
    'lb.empty': 'Nobody on this leaderboard yet. Play a game and take the top spot.',
    'fr.title': 'Friends', 'fr.search': 'Find players', 'fr.searchPh': 'Search by player name', 'fr.requests': 'Requests', 'fr.mine': 'Your friends',
    'fr.none': 'No friends yet. Find a player and send a request.', 'fr.noReq': 'No open requests.', 'fr.noPlayers': 'No players found.',
    'fr.challenge': 'Challenge', 'fr.sent': 'Request sent', 'fr.accept': 'Accept', 'fr.add': '+ Friend', 'fr.decline': 'Decline', 'fr.remove': 'Remove friend',
    'player': 'Player',
    'game.quit': 'Give up', 'game.opp': 'Opponent', 'game.spectate': 'Watching live', 'game.guessing': 'Guessing',
    'login.title': 'Log in', 'login.pick': 'Choose your player name',
    'login.text': 'Log in or create an account. Other players see your name on the leaderboard.',
    'login.localText': 'Local test mode: your data stays in this browser. Open a second tab with another name to duel yourself.',
    'login.name': 'Player name', 'login.pw': 'Password (min. 6 characters)', 'login.go': 'Log in', 'login.play': 'Play', 'login.register': 'Create account', 'login.or': 'or',
    'login.badName': 'Use 3 to 16 letters, digits or _.', 'login.shortPw': 'Password must be at least 6 characters.',
    'login.taken': 'That name is already taken.', 'login.bad': 'Wrong name or password.',
    'login.googleFail': 'Google sign-in failed: ', 'login.googleText': 'You are signed in with Google. Other players see this name on the leaderboard, not your email address.',
    'login.googleExpired': 'Google sign-in expired, please try again.', 'login.googleDown': 'Google unreachable',
    'err.generic': 'That did not work: ', 'err.unknown': 'error',
    'stats.duels': '{n} duels · {w} won, {l} lost, {d} drawn', 'stats.avg': ' · avg. {p} points', 'stats.avgG': ', {g} guesses',
    'stats.noDuels': 'No duels played yet.',
    'stats.solo': '{n} solo games · {w} solved · best {b}', 'stats.noSolo': 'Play on your own. The higher your rating, the harder the words.',
    'inv.challenges': '{name} challenges you to a private duel.', 'inv.play': 'Play', 'inv.no': 'No',
    'inv.waiting': 'Waiting for {name} to accept your challenge…', 'inv.cancel': 'Cancel',
    'hist.won': 'Won', 'hist.lost': 'Lost', 'hist.draw': 'Draw', 'hist.vs': '{r} vs {name}', 'hist.private': 'private', 'hist.word': 'word',
    'hist.none': 'No duels yet. Find an opponent or challenge a friend.',
    'q.searching': 'Searching…', 'q.found': 'Opponent found!', 'q.inQueue': 'You are in the ranked queue. If a match is found, this bot duel stops.',
    'q.left': 'Looking for an opponent… {t} left', 'q.fail': 'Searching failed, please try again.',
    'q.nobody': 'Nobody found. Try again in a bit, or challenge a friend.', 'q.botStopped': 'Opponent found! The bot duel has stopped.',
    'q.lobby': '{name} is looking for an opponent right now!',
    'res.rematch': 'Rematch', 'res.rematchSent': 'Rematch requested from {name}', 'inv.rematch': '{name} wants a rematch', 'inv.rematchR': '{name} wants a ranked rematch', 'inv.toast': '{name} challenges you (see Play)', 'inv.rematchToast': '{name} wants a rematch (see Play)', 'sound.on': 'Sound on', 'sound.off': 'Sound off',
    'season.now': 'Season {m} · {d} {dd} left', 'season.day': 'day', 'season.days': 'days', 'season.bonus': 'incl. +{b} season bonus', 'season.prev': 'last season {r}', 'season.boost': 'catch-up bonus ×{x}', 'season.badge': '#{p} {m} {s}',
    'rank.streak': '🔥 {n} in a row', 'rank.bestStreak': 'best streak {n}', 'rank.bonus': 'incl. +{b} streak bonus (🔥 {n} in a row)', 'rank.bonusShort': '+{b} streak bonus', 'rank.newRank': 'New rank:', 'rank.cheater': 'Cheater', 'rank.cheaterTip': 'Banned for cheating: does not count in the ranking',
    'res.noElo': 'Private duel, no ELO.', 'res.won': 'You won!', 'res.lost': 'You lost', 'res.draw': 'Draw',
    'res.line': '{n} guesses · {s} s', 'res.quit': 'gave up', 'res.notSolved': 'not solved',
    'res.word': 'The word was', 'res.you': 'You', 'res.next': 'Continue', 'res.bot': 'Bot duel ({lvl}), no ELO.',
    'kb.enter': 'Enter', 'kb.back': 'Delete',
    'g.solo': 'Solo · word rating {r}', 'g.ranked': 'Ranked duel', 'g.bot': 'Bot duel · {lvl}', 'g.private': 'Private duel',
    'g.ready': 'Ready…', 'g.go': 'Go!', 'g.late': 'Started too late: this duel counts as given up. Waiting for the result…',
    'g.solvedIn': 'Solved in {n} · {p} pts', 'g.quitShort': 'Gave up', 'g.notSolved': 'Not solved', 'g.tries': '{n} guesses',
    'g.need5': 'Five letters needed', 'g.invalid': 'Not a valid word',
    'g.points': '{p} points', 'g.timeUpLbl': 'Time is up', 'g.youSolved': 'You: solved in ', 'g.youQuit': 'You: gave up after ', 'g.youDone': 'You: done after ', 'g.stillOn': ' · duel still running',
    'g.waitSolved': 'Solved! Waiting for your opponent…', 'g.waitQuit': 'Gave up. Waiting for your opponent…', 'g.waitTime': 'Time is up. Waiting for the result…', 'g.waitDone': 'Done. Waiting for your opponent…',
    'lost.title': 'Duel lost', 'lost.text': 'The server restarted and no longer knows this duel, so your opponent cannot see your moves. This duel does not count for your ELO.', 'lost.back': 'Back',
    'quit.title': 'Give up?', 'quit.solo': 'This counts as not solved.', 'quit.duel': 'Your opponent keeps playing; you get points for your best row.', 'quit.yes': 'Give up', 'quit.no': 'Keep playing',
    'solo.hint': 'Guess the word. Your time counts a little.', 'solo.fail': 'Could not start solo: ',
    'solo.solvedIn': 'Solved in {n}', 'solo.notSolved': 'Not solved', 'solo.wordRating': 'word rating', 'solo.again': 'Another one', 'solo.done': 'Done',
    'warn.profile': 'Could not load your profile: ', 'warn.words': 'The word list could not be loaded. Open the game through a web server (Live Server or npm start), not as a loose file.',
    'footer': 'Word lists: ENABLE (public domain) and <a href="https://en.wiktionary.org/">Wiktionary</a> via <a href="https://kaikki.org/">kaikki.org</a> (CC BY-SA 4.0); difficulty based on <a href="https://github.com/hermitdave/FrequencyWords">FrequencyWords</a> by Hermit Dave (CC BY-SA 4.0). Letterduel is an independent game; the words are English.',
    'adm.routine': 'fixed opening', 'adm.routineTip': 'This player often opens with exactly these words (3+ times): memorised, so it does not count.',
    'h.acc': 'accuracy', 'h.accWait': 'accuracy is being calculated…', 'h.opener': 'opener', 'h.accHit': 'Solved! The percentage says how smart the guess was, not whether it was right.', 'h.opts': '{n} options', 'h.opt1': '1 option', 'h.optsTip': 'Options = words that can still be the answer. Answers always come from the list of common words: rare words (like felly) are allowed as guesses but are never the answer.', 'h.accTip': 'There were {N} possible words left. This guess eliminated {e}% as many as the best possible guess.',
    'asp.btn': 'Test season end', 'asp.title': 'Dry run: end of season {s}', 'asp.intro': 'This is how the season rollover would turn out now for {n} players ({w} documents). Nothing was saved: the real standings stay as they are.',
    'asp.player': 'Player', 'asp.popup': 'Popup', 'asp.banned': '(banned, does not count)', 'asp.none': 'Nobody', 'asp.nobody': 'Nobody played this season.', 'asp.only': 'Preview: this changes nothing.',
    'recap.title': 'Season {s} is over!', 'recap.intro': 'Everyone starts again at {r}. This is how your season ended:', 'recap.place': 'place {p} of {of} · {n} games',
    'recap.bonus': 'Catch-up bonus: your gains count ×{x} and shrink as you climb back to {r} (stops after 5 losses).', 'recap.noBonus': 'No catch-up bonus (you did not finish above the starting rating).',
    'recap.badges': 'Badges earned', 'recap.top': 'Top 5 {m}', 'recap.ok': 'On to the new season!',
    'cmp.sec.duel': 'Duels', 'cmp.solvedPct': 'Solved %', 'cmp.fastest': 'Fastest', 'cmp.winsTip': 'Number of stats where {n} is better', 'cmp.sec.solo': 'Solo', 'cmp.sec.daily': 'Word of the day', 'cmp.sec.all': 'Overall', 'cmp.solved': 'Solved', 'cmp.avgMs': 'Avg. time (solved)', 'cmp.avgWord': 'Avg. word rating', 'cmp.hardest': 'Hardest word solved', 'cmp.dailyN': 'Played', 'cmp.dailyTop': 'Solved in ≤3', 'cmp.accAll': 'Accuracy (all)',
    'cmp.title': 'Compare players', 'cmp.btn': '⚖ Compare', 'cmp.pick': 'Pick a player…', 'cmp.swap': 'Swap', 'cmp.choose': 'Pick two players to compare.',
    'cmp.h2h': '{n} head-to-head duels · {d} drawn', 'cmp.noH2h': 'No head-to-head duels yet', 'cmp.h2hElo': 'Head-to-head ELO for {name}: {d}', 'cmp.recent': 'Head-to-head duels',
    'cmp.elo': 'ELO', 'cmp.peak': 'Peak ELO', 'cmp.duels': 'Duels', 'cmp.wld': 'W / L / D', 'cmp.winPct': 'Win rate', 'cmp.acc': 'Accuracy', 'cmp.avgPts': 'Avg. points',
    'cmp.solvePct': 'Solved (duel)', 'cmp.avgGuesses': 'Avg. guesses', 'cmp.bestMs': 'Fastest duel', 'cmp.bestStreak': 'Best win streak', 'cmp.solo': 'Solo ELO', 'cmp.soloPeak': 'Peak solo ELO',
    'cmp.soloGames': 'Solo games', 'cmp.soloPct': 'Solved (solo)', 'cmp.soloBestMs': 'Fastest solo', 'cmp.ach': 'Achievement levels',
    'cmp.accTip': 'On average how many possible words a guess eliminates, compared with the best possible guess (100% = perfect). The first guess does not count. Shown after 10 guesses.',
    'nav.history': 'Profile', 'h.you': 'you', 'h.back': '← Leaderboard', 'h.line': '{e} ELO · solo {s} · {g} duels ({w}W {l}L {d}D)', 'h.noPlayer': 'This player does not exist (anymore).', 'h.keepOther': "This player's last 50 duels and 50 solo games. Click a game to see the board and replay it.", 'h.title': 'History', 'h.recent': 'Recent games',
    'h.keep': 'Your last 50 duels and 50 solo games are kept. Click a game to see the board and replay it.',
    'h.current': 'Current', 'h.peak': 'Peak', 'h.low': 'Lowest', 'h.winrate': 'Win rate (ranked)', 'h.solvedPct': 'Solved',
    'h.noDuels': 'No duels in your history yet. Play a ranked or private duel.', 'h.noSolo': 'No solo games in your history yet.',
    'h.noGraph': 'Play a game to see your ELO graph.', 'h.chartAria': 'ELO over time', 'h.start': 'start', 'h.games': '{n} games', 'h.games1': '1 game', 'h.gameN': 'game {n}',
    'h.res.w': 'W', 'h.res.l': 'L', 'h.res.d': 'D', 'h.res.ws': '✓', 'h.res.ls': '✗',
    'h.solo': 'Solo', 'h.vs': 'vs', 'h.inN': 'in {n} · {s}', 'h.replay': 'Replay',
    'lb.search': 'Search players', 'h.min': 'm', 'h.hr': 'h', 'h.day': 'd', 'h.peakElo': 'peak ELO', 'h.soloGames': 'solo games', 'h.solvedW': 'solved', 'h.bestTime': 'fastest', 'h.winW': 'win rate',
    'h.avgPts': 'avg. points', 'h.avgGuesses': 'avg. guesses', 'h.count': 'last {n}', 'h.pick': 'Click a game to see its details.',
    'h.R.w': 'WON', 'h.R.l': 'LOST', 'h.R.d': 'DRAW', 'h.R.ws': 'SOLVED', 'h.R.ls': 'MISSED', 'h.forfeit': 'FORFEIT', 'h.agoN': '{n} games ago', 'h.last': 'last game',
    'btn.reload': 'Reload', 'warn.crash': 'Something went wrong on this page.', 'warn.waiting': 'The server is starting or being updated. Hang on, retrying automatically…', 'lb.loading': 'Loading…', 'g.resumed': 'Your duel was still running: carry on, the clock kept going.', 'solo.resumed': 'Your solo game was still running: carry on, the clock kept going.', 'lb.myStats': 'My stats',
    'lang.label': 'Language', 'explain.ranked': 'How do points and ELO work?', 'explain.solo': 'How does solo ELO work?',
  },
};

function detect() {
  try { const s = localStorage.getItem(KEY); if (LANGS.includes(s)) return s; } catch {}
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || ''];
  return prefs.some(l => /^nl\b/i.test(l)) ? 'nl' : 'en';
}

export let lang = detect();

/** Vertaal een sleutel; {naam} wordt vervangen door vars.naam. */
export function t(key, vars) {
  let s = STR[lang][key] ?? STR.nl[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  return s;
}

/** Foutmelding van de server/spelmotor in de gekozen taal (op foutcode). */
const ERR = {
  nl: { not_found: 'duel niet gevonden', not_live: 'dit duel loopt niet', not_invite: 'deze uitdaging is niet meer open', done: 'je bent al klaar', not_started: 'eerst starten', unauthenticated: 'niet ingelogd', no_player: 'speler bestaat niet', banned: 'je bent geschorst', forbidden: 'geen toegang' },
  en: { not_found: 'duel not found', not_live: 'this duel is not running', not_invite: 'this challenge is no longer open', done: 'you are already done', not_started: 'start first', unauthenticated: 'not logged in', no_player: 'player does not exist', banned: 'you are suspended', forbidden: 'no access' },
};
export const errText = err => ERR[lang][err?.code] || err?.message || t('err.unknown');

/** Getal met komma (NL) of punt (EN). */
export const dec1 = x => lang === 'nl' ? x.toFixed(1).replace('.', ',') : x.toFixed(1);

/** Vaste teksten in de HTML vertalen. */
export function applyStatic(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  // Uitlegblok onderaan: alleen de gekozen taal tonen.
  root.querySelectorAll('.about [data-lang]').forEach(el => { el.hidden = el.dataset.lang !== lang; });
  root.querySelectorAll('[data-setlang]').forEach(b => b.classList.toggle('on', b.dataset.setlang === lang));
}

const listeners = new Set();
export const onLangChange = fn => listeners.add(fn);
export function setLang(l) {
  if (!LANGS.includes(l) || l === lang) return;
  lang = l;
  try { localStorage.setItem(KEY, l); } catch {}
  applyStatic();
  listeners.forEach(fn => fn(l));
}
