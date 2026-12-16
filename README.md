# Letterduel

Een ranked woordduel in de browser: twee spelers raden hetzelfde Engelse woord van vijf letters, wie het snelst en met de minste pogingen raadt wint en pakt de ELO. Daarnaast een solo ladder (moeilijkere woorden naarmate je rating stijgt), vrienden, privé duels en een ranglijst.

Gewone HTML, CSS en JavaScript (ES-modules), zonder build-stap. De server is een klein Node.js-script zonder dependencies.

## Mappenstructuur

```
wordle_game_ranked/
├─ index.html            ← doorverwijzing naar public/ (voor Live Server)
├─ public/                 ← alles wat de browser krijgt (dit is de "website")
│  ├─ index.html
│  ├─ css/style.css
│  ├─ assets/favicon.svg
│  ├─ data/words.json      ← woordenlijsten (geldige woorden + oplossingen)
│  └─ js/
│     ├─ app.js            ← UI, matchmaking, spelverloop
│     ├─ i18n.js           ← vertalingen NL/EN (taal van de browser, of de NL/EN-knop)
│     ├─ history.js        ← spelersprofiel naast de ranglijst (#speler/{uid}): ELO-grafiek met piek, laatste 50 potjes, bord afspelen
│     ├─ explain.js        ← uitleg punten en ELO (formules + voorbeelden)
│     ├─ config.js         ← kies backend (auto / local / server) en API-adres
│     ├─ game/logic.js     ← spelregels: kleuren, punten, ELO
│     ├─ game/words.js     ← laadt words.json
│     ├─ game/engine.js    ← spelmotor/scheidsrechter: woord, gokken, tijd, punten, ELO
│     ├─ game/bot.js       ← Letterbot: tegenstander voor het oefenduel
│     ├─ ui/dom.js         ← kleine DOM-hulpjes
│     └─ api/              ← de data-laag
│        ├─ index.js       ← kiest automatisch lokaal of server
│        ├─ db.js          ← database-API die de game gebruikt
│        ├─ local.js       ← lokale mock (localStorage) voor Live Server
│        ├─ remote.js      ← praat met de Node-server
│        ├─ query.js       ← query-logica (gedeeld met de server)
│        └─ rules.js       ← wie mag wat lezen/schrijven (gedeeld met de server)
├─ server/
│  ├─ server.js            ← webserver + API + live updates
│  ├─ store.js             ← opslag: JSON-bestand of Supabase
│  ├─ supabase.sql         ← tabel voor Supabase (één keer uitvoeren)
│  └─ data/                ← hier komt db.json (staat in .gitignore)
├─ tests/                  ← npm test
├─ tools/build_words.py    ← woordenlijst opnieuw genereren
├─ deploy/                 ← voorbeeldconfig voor nginx en systemd
├─ Dockerfile
└─ package.json
```

## Spelmodi

- **Ranked duel:** zoek een tegenstander, zelfde woord, 3 minuten, punten en ELO.
- **Solo ladder:** alleen, woorden passend bij je solo-rating.
- **Oefenen tegen de bot:** een duel tegen Letterbot (makkelijk, normaal, moeilijk), precies zoals een online duel maar zonder ELO en zonder server. Handig om dingen te testen. Je kan dit ook spelen terwijl je in de ranked-wachtrij staat: vindt het spel een tegenstander, dan stopt het botduel en begint het ranked duel.
- **Privé duel:** daag een vriend uit, zonder ELO.
- **Meekijken:** ben je klaar met raden in een duel (online of tegen de bot), dan zie je live de letters van je tegenstander en wat die aan het typen is. De server geeft die letters pas vrij als jij zelf klaar bent, zodat je niet kan spieken.

## Preview met VS Code Live Server

1. Open de map `wordle_game_ranked` in VS Code en installeer de extensie **Live Server** (Ritwick Dey).
2. Klik rechtsonder op **Go Live**. Je browser opent de projectmap, en `index.html` in de hoofdmap stuurt je meteen door naar `public/`, dus het spel staat op `http://127.0.0.1:5500/public/`.
   Of: rechtsklik op `public/index.html` → **Open with Live Server**.

Wil je dat Live Server meteen `public/` als hoofdmap gebruikt (adres `http://127.0.0.1:5500/`), maak dan `.vscode/settings.json` aan met:

```json
{
  "liveServer.settings.root": "/public",
  "liveServer.settings.ignoreFiles": ["server/**", "tests/**", "tools/**"]
}
```

Live Server heeft geen backend, dus het spel draait dan in **lokale testmodus** (blauwe balk bovenaan): spelers, ELO, vrienden en duels staan in de `localStorage` van je browser.

- **Duel testen:** open een tweede tabblad op hetzelfde adres en log in met een andere naam. Klik in beide tabbladen op *Zoek tegenstander*.
- **Alles wissen:** typ `letterduelReset()` in de browserconsole.
- In de console zie je één keer een 404 op `/api/health`. Dat is normaal: zo merkt het spel dat er geen server draait.

Open `index.html` niet door erop te dubbelklikken (`file://`): browsers laden dan geen JS-modules of `words.json`.

## De echte server draaien

Je hebt [Node.js](https://nodejs.org) 18 of nieuwer nodig. Er valt niets te installeren.

```bash
npm start          # http://localhost:3000
npm run dev        # zelfde, herstart automatisch bij wijzigingen
npm test           # tests voor spelregels, schrijfregels en queries
```

De server serveert de map `public/` en de API onder `/api/`. Het spel merkt dat er een server is en schakelt vanzelf over op echte accounts (naam + wachtwoord), een gedeelde ranglijst en live duels tussen verschillende computers. Data komt in `server/data/db.json`.

Instellingen via omgevingsvariabelen:

| Variabele     | Standaard               | Betekenis                                  |
|---------------|-------------------------|--------------------------------------------|
| `PORT`        | `3000`                  | poort                                       |
| `HOST`        | `0.0.0.0`               | netwerkinterface                            |
| `DATA_FILE`   | `server/data/db.json`   | waar de data bewaard wordt                  |
| `CORS_ORIGIN` | `*`                     | toegestane origin als de front-end elders draait |
| `SUPABASE_URL` | (leeg)                 | zet je dit en `SUPABASE_KEY`, dan komt de data in Supabase i.p.v. `DATA_FILE` |
| `SUPABASE_KEY` | (leeg)                 | de **secret** key (of oude `service_role` key) van je Supabase-project. Geheim houden! |
| `GOOGLE_CLIENT_ID` | (leeg)               | client-ID voor "Inloggen met Google"; leeg = knop verborgen |
| `SUPABASE_TABLE` | `letterduel_kv`      | tabelnaam in Supabase                       |

## Online zetten

**Gratis: Render + Supabase.** Zo draait de officiële versie.

1. Zet de code in een GitHub-repo. Maak op [render.com](https://render.com) een *Web Service* van die repo: runtime Node, build `npm install`, start `npm start`, plan Free. Elke push naar `main` zet automatisch een nieuwe versie online.
2. Het gratis plan van Render heeft geen blijvende schijf: een `db.json` is na elke herstart of nieuwe versie weg. Daarom bewaart de server de data in [Supabase](https://supabase.com) (gratis Postgres):
   - Maak een project aan, open de *SQL Editor* en voer `server/supabase.sql` uit.
   - Kopieer onder *Project Settings → API* de Project URL en de secret key.
   - Zet ze in Render onder *Environment* als `SUPABASE_URL` en `SUPABASE_KEY`. Render start dan opnieuw op en leest alles uit Supabase.
3. Om te weten: een gratis Render-service slaapt na ~15 minuten zonder bezoek (eerste bezoek duurt dan ~1 minuut), en een gratis Supabase-project wordt gepauzeerd na een week zonder activiteit (weer aanzetten in het Supabase-dashboard; de data blijft).

De server houdt alles in het geheugen en schrijft wijzigingen binnen ongeveer een seconde naar Supabase. Draai daarom maar **één** exemplaar van de server tegelijk.

**Optie A: één Node-server (aanbevolen).** Zet de map op een VPS of een host met Node (bv. Render, Railway, Fly.io), start met `npm start` en zet er een reverse proxy met HTTPS voor. Een voorbeeld staat in `deploy/nginx.conf.example`, en `deploy/letterduel.service.example` houdt de server draaiende met systemd. Belangrijk bij een proxy: zet buffering uit voor `/api/events` (live updates).

**Optie B: Docker.**

```bash
docker build -t letterduel .
docker run -p 3000:3000 -v letterduel-data:/app/server/data letterduel
```

**Optie C: front-end en API apart.** Host `public/` op een statische host (Netlify, GitHub Pages, gewone webhosting) en de server ergens anders. Zet dan in `public/js/config.js` `API_BASE` op het adres van de server en `BACKEND` op `'server'`, en zet `CORS_ORIGIN` op de server op het domein van je site.

Alleen `public/` uploaden naar gewone webhosting zonder Node werkt ook, maar dan blijft het spel in lokale testmodus (iedere bezoeker speelt alleen in zijn eigen browser).

## Inloggen met Google

Naast naam + wachtwoord kan je inloggen met een Google-account. De browser toont de knop van Google Identity Services; de server controleert het ID-token van Google (handtekening, client-ID, vervaldatum) en koppelt je Google-account aan een spelersnaam die je de eerste keer kiest. Je e-mailadres wordt niet bewaard of getoond.

Aanzetten:

1. Ga naar [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials) en maak (als dat nog niet bestaat) een project.
2. Stel het *OAuth consent screen* in: type **External**, appnaam Letterduel, je eigen e-mail als contact. Je hoeft niets te laten verifiëren: de app vraagt alleen naam en e-mail.
3. *Create credentials → OAuth client ID*, type **Web application**. Bij *Authorized JavaScript origins* zet je het adres van je site (bv. `https://letterduel-1.onrender.com`) en voor lokaal testen `http://localhost:3000` en `http://localhost`. Redirect-URI's zijn niet nodig.
4. Kopieer de **Client ID** (eindigt op `.apps.googleusercontent.com`; dat is geen geheim) en zet die als `GOOGLE_CLIENT_ID` in Render (of `GOOGLE_CLIENT_ID=... npm start` lokaal).

## Hoe de data-laag werkt

De game praat alleen met `db` (`js/api/db.js`): documenten zoals `players/{uid}`, `matches/{id}`, `matches/{id}/p/{uid}`, `requests/{id}` en `lobby/ranked`, met `get`, `set`, `update`, `delete`, queries en live `onSnapshot`. Daaronder zit een driver:

- `local.js` bewaart alles in `localStorage` en hoort wijzigingen van andere tabbladen via het `storage`-event.
- `remote.js` stuurt alles naar de server (REST) en krijgt live updates via Server-Sent Events.

**Vals spelen kan niet.** Alles wat telt beslist de spelmotor (`js/game/engine.js`), via één API-call `db.game(actie, …)` → `POST /api/game` op de server:

- De motor kiest het woord en bewaart het in `secrets/…`, dat geen speler kan lezen. Het woord komt pas in het duel te staan als het duel voorbij is.
- Een gok gaat naar de server, die controleert het woord en geeft alleen het kleurpatroon terug.
- De server meet de tijd (vanaf het einde van het aftellen), sluit duels af als de tijd om is, en berekent punten, ELO, solo-rating en gemiddelden.
- Matchmaking, uitdagingen en het solo-woord (passend bij je rating) regelt ook de motor.

De regels in `rules.js` zorgen dat spelers die data niet rechtstreeks kunnen schrijven (alleen vriendschapsverzoeken), en dat de letters van je tegenstander pas leesbaar zijn als jij klaar bent. In de lokale testmodus draait dezelfde motor in de browser: daar is niets geheim, maar het spel werkt precies hetzelfde. Het botduel draait altijd in de browser (oefenen, geen ELO).

Een andere database gebruiken (SQLite, Postgres, Firebase…)? Vervang `server/store.js`, of schrijf een nieuwe driver naast `local.js`/`remote.js` met dezelfde functies.

## Goed om te weten voor productie

- Tijdens een deploy draaien kort twee serverinstanties; een duel dat precies dan loopt kan wegvallen (je krijgt dan de melding "Duel weggevallen").
- De opslag (JSON-bestand of Supabase) houdt alles in het geheugen: prima voor een paar honderd tot een paar duizend spelers.
- Er is nog geen rate limiting op inloggen; zet dat in je reverse proxy of voeg het toe in `server.js`.

## Woordenlijsten en licentie

Er zijn twee pools in `public/data/words.json`:

- **`answers`** (2.107 woorden): de oplossingen, gangbare woorden die het te raden woord kunnen zijn. Gekozen uit ENABLE en gesorteerd van makkelijk naar moeilijk op basis van [FrequencyWords](https://github.com/hermitdave/FrequencyWords) van Hermit Dave (CC BY-SA 4.0). Die volgorde bepaalt de woordrating (600–2000) in de solo ladder.
- **`guesses`** (23.590 woorden): alle bestaande Engelse woorden van 5 letters die je mag gokken, ook zeldzame zoals "abeng". Dit is ENABLE (publiek domein) plus alle Engelse woorden en vormen uit [Wiktionary](https://en.wiktionary.org/), via [kaikki.org](https://kaikki.org/) (CC BY-SA 4.0).

Opnieuw genereren: `tools/extract_wiktionary.py` haalt de Wiktionary-woorden op, `tools/build_words.py` maakt er `words.json` van.

Letterduel is een eigen spel en niet verbonden met andere woordspellen.
