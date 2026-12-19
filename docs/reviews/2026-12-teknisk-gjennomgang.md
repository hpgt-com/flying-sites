# Teknisk gjennomgang, desember 2026

Dato: 2026-12-19. Gjennomgått: `main` med redigeringsappen fra PR #360 (grenen `claude/redigeringsapp`). Linjetall og
henvisninger gjelder den dagen. Funnene fra sikkerhetsgjennomgangen (OWASP Top 10) er rettet eller beskrevet i PR #359,
#361 og #364, og står ikke her.

Målet til eieren: flere i klubben skal kunne legge til, endre og fjerne starter. Siden kan vokse til alle starter i
Norge og utlandet (beslutning 0008). Alt drives av frivillige, så lite drift, lav kostnad og mest mulig som kode teller.

Priser og grenser for Cloudflare er anslag fra kjente prislister. Sjekk dem før noe bestilles.

---

## 1. Slik er løsningen satt opp i dag

Hvert flysted er en mappe i `src/sites/<id>/` med en Markdown-fil og bilder. Eleventy bygger en statisk side i GitHub
Actions. Siden serveres av Cloudflare (Workeren `flysteder`, bare statiske filer), med GitHub Pages som reserve.
Ferske data (varsel, værstasjoner, høydevind, flyaktivitet, piloter i lufta, «Meld fra») kommer fra Workeren `data`
på data.hpgt.com. Den kjører hvert minutt, lagrer i ett Durable Object med SQLite og arkiverer målinger i R2.
GitHub Actions tar en kopi til Backblaze B2 hver natt, og øver på gjenoppretting hver måned. Luftrom og kraftlinjer
hentes månedlig som PR-er som merges av seg selv. Det er ingen server og ingen database for innholdet.

### Hvor kompleksiteten sitter

| Område | Funn |
|---|---|
| Største filer | `src/assets/css/styles.css` 2 223 linjer, `src/assets/js/home.js` 1 289, `common.js` 1 106, `stations.js` 993, `src/_includes/site.njk` 534, `site.js` 515, `wind.js` 472. |
| Mest koblet | `common.js` er en samlepose: tekster, DOM-bygging, kart, luftrom, kraftlinjer, radar, tema og statistikk (`common.js:9–1061`). Alt ligger på det globale objektet `FS`. `home.js` bruker `FS.` 146 ganger. Skriptene er IIFE-er uten moduler, og rekkefølgen styres av `<script defer>` i `base.njk:80–85`. |
| Delt kode mellom side og Worker | `lib/weather/met.js`, `lib/weather/open-meteo.js` og `lib/windgram.js` brukes både i bygget og i Workeren. Bra, men en endring der publiserer Workeren (`data-worker.yml` `paths`). |
| Datatjenesten | 17 moduler i `workers/data/src`, de fleste under 200 linjer. `store.js` (339) og `sources/flights.js` (327) er størst. Ryddig oppdelt. |
| Arbeidsflyter | 14 arbeidsflyter i `.github/workflows/`. |
| Dokumentasjon | `docs/operations.md` 720 linjer, `docs/architecture.md` 526, 9 beslutningsnotater. |
| Tester | 44 testfiler, 309 tester, alle grønne, 12 s. Linjedekning totalt 85 % (målt med `node --test --experimental-test-coverage`). |
| Byggetid | `npm run build`: 3,1 s for 166 filer (18,7 ms per side), med bildevariantene fra før i `_site/img`. 0008 anslår ca. 5 min ved 13 000 sider. |

Testdekningen er skjev:

- God: Workeren (`sources/*` 99–100 %, `store.js` 90 %, `index.js` 90 %), `wind.js` 95 %, `home-logic.js` 99 %,
  de fleste filene i `lib/`.
- Svak: `windgram.js` 21 %, `activity.js` 25 %, `live.js` 38 %, `forecast-layer.js` 39 %, `flights.js` 42 %,
  `stations.js` 47 %, `lib/images.js` 41 %, `lib/airspace.js` 72 %, `lib/validation.js` 82 % (59 % av greinene).
- Ikke lastet i enhetstestene i det hele tatt: `home.js`, `common.js`, `site.js`, `site-wind.js`. De dekkes bare av
  Playwright-sjekkene (`check:behaviour`, `check:a11y`) på noen sider.

---

## 2. Styrker som bør beholdes

1. **Filer i Git som fasit for klubbstedene.** Historikk, gjennomgang i PR og validering i bygget. Riktig for innhold
   piloter bruker til å avgjøre om de skal fly. 0008 og 0009 holder fast på dette, og det er klokt.
2. **Bygget stopper feil.** Ukjente nøkler og ugyldige verdier stopper bygget (`lib/validation.js`, `lib/site-rules.js`).
   `check:output`, `check:links`, `check:html`, axe og ytelsesbudsjett kjører i PR-sjekken.
3. **Statisk side med reserve.** Siden virker uten datatjenesten, og GitHub Pages står klar. Få bevegelige deler.
4. **Datatjenesten er laget for gratisplanen.** Kildene er spredt på ulike minutter for 10 ms CPU (`schedule.js:10–19`).
   `test/data-quota.test.js` kjører et helt døgn mot kvotene og feiler over 30 %. Indekser er testet. 60 s cache foran
   lageret.
5. **God oppførsel mot kildene.** METs `Expires` og `If-Modified-Since` følges (`lib/weather/met.js:64–81`). Alle kall
   har tidsavbrudd (`AbortSignal.timeout`) og egen `User-Agent`. En kilde som feiler, stopper ikke de andre.
6. **Sikkerhetskopi som faktisk øves.** Kopi til en annen leverandør hver natt, kontroll av kopien, månedlig
   gjenoppretting på runneren, og et tomt lager som leser inn igjen historikken selv.
7. **Smale tokens og miljøer.** Hver jobb har sitt eget miljø og et token som bare kan én ting (0005). GitHub-apper
   i stedet for personlige tokens.
8. **Selvhelbredende varsling.** Feil åpner en sak og lukker den når det virker igjen. UptimeRobot og status.hpgt.com
   overvåker utenfra GitHub.
9. **Personvern og sikkerhet.** CSP med Trusted Types, ingen IP-er i loggene (`invocation_logs = false`), signert
   byggeprovenance og SBOM, Actions låst til SHA.
10. **Dokumentasjon og beslutningsnotater i repoet**, med skills og agenter for kodeagenter.

---

## 3. Forbedringspunkter

Prioritet: **H** = gjør nå, **M** = før neste store steg (0008 trinn 2 eller 0009), **L** = når det passer.
Innsats: **S** = timer til en dag, **M** = noen dager, **L** = en uke eller mer.

### 3.1 Innstillinger utenfor Git — M, S

- **Slik er det.** Klubben har OpenTofu i `infra/` i det private repoet hpgt-com/operations: sonen hpgt.com (DNS, CAA,
  DNSSEC, soneinnstillinger, videresendinger, brannmurregler), med state kryptert i R2, plan i pull request, apply fra
  `main` og en ukentlig avvikssjekk. `github.json` der dekker regelsett, påkrevde sjekker, miljøer og hemmelighetenes
  navn, `expiry.json` utløpsdatoene og `certificates.json` sertifikatene. flying-sites bruker nå dette, som hpgt-web og
  competition (hpgt-com/operations#59, PR #364).
- **Det som gjenstår for hånd** er ressursene som krever rettigheter for hele kontoen: R2-bøttene, D1, Access,
  Turnstile og de egne domenene på Workerne. Operations holder dem bevisst utenfor koden, fordi tokenet ellers ville
  fått tilgang til hele kontoen. I tillegg Backblaze og UptimeRobot.
- **Løsning.**
  - Hold tabellen «Hva ligger i Git, og hva gjør ikke» i `docs/operations.md` oppdatert, og legg hver ny ressurs inn i
    operations (`github.json`, `expiry.json`, `certificates.json`, brannmurregler) i samme runde som den lages.
  - Øv scenario 3 og 4 i katastrofeplanen en gang i året mot en tom testkonto, med operations som fasit. Det viser hva
    som fortsatt bare står i sjekklister.

### 3.2 Store nettleserfiler med globalt navnerom — M, M

- **Problem.** `home.js` (1 289 linjer), `common.js` (1 106) og `stations.js` (993) er IIFE-er som deler `window.FS`.
  `common.js` blander tekster, kart, kartlag, tema og statistikk. Avhengighetene er usynlige og styres av rekkefølgen
  på `<script>`-taggene (`src/_includes/base.njk:80–85`).
- **Hvorfor.** 0008 trinn 2 skriver om kartet på forsiden (fliser, `supercluster`, prikker). Det blir dyrt og risikabelt
  i en fil på 1 300 linjer uten enhetstester. Nye frivillige finner ikke frem.
- **Løsning.**
  - Bytt til native ES-moduler (`<script type="module">`). Ingen bundler trengs, CSP `'self'` og Trusted Types virker
    som før, og modulene er `defer` av seg selv.
  - Del `common.js` i `i18n.js`, `dom.js`, `map.js` og en fil per kartlag (luftrom, kraftlinjer, radar).
  - Fortsett mønsteret fra `home-logic.js`: ren logikk i egne filer med enhetstester, DOM-koden tynn.
  - Gjør det fil for fil, med `check:behaviour` som sikkerhetsnett. Start med `common.js`.
- Gjelder også `styles.css` (2 223 linjer, prioritet L): del i filer per komponent og slå sammen i bygget, eller bruk
  `@layer`. Temaet `?design=hpgt` ligger allerede i én blokk og er lett å skille ut.

### 3.3 Teststrategi — M, S

- **Problem.** Ingen terskel for dekning i PR-sjekken. Brukerflaten er svakt dekket (se del 1). `home.js`, `common.js`,
  `site.js` og `site-wind.js` har ingen enhetstester.
- **Hvorfor.** Feil i vindvurderingen og kartet er det pilotene ser. Dekningen kan synke stille.
- **Løsning.**
  - Kjør dekning i `pr-check.yml` med terskler (`node --test --experimental-test-coverage --test-coverage-lines=85`).
    Start på dagens nivå, så den bare kan gå opp.
  - Flytt logikk ut av `stations.js`, `windgram.js` og `forecast-layer.js` og test den (som 3.2).
  - Legg til en kontrakttest for stedsformatet: alle nøkler i `ALLOWED_KEYS` (`lib/site-rules.js:9`) må finnes i
    `docs/site-files.md` og i skjemaet til redigeringsappen. 0009 ber om dette.

### 3.4 Datamodellen: filer, skjema og redigeringsappen — H, M

- **Problem.** Reglene for stedsfilene er kode (`lib/site-rules.js`, 149 linjer, under arbeid på denne grenen). Det er
  riktig retning: reglene skilles fra filsystemet, så appen kan bruke dem. Men det finnes ikke et maskinlesbart skjema
  som både bygget, appen, dokumentasjonen og andre verktøy kan lese.
- **Hvorfor.** Redigeringsappen (0009) er det viktigste for eierens mål. Formatet blir et grensesnitt mellom to
  programmer. Uten ett skjema må endringer gjøres to steder.
- **Løsning.**
  - Behold filene som fasit for klubbstedene. En database for dem er ikke verdt å miste historikk og gjennomgang.
  - Lag et JSON Schema fra `site-rules.js` (eller omvendt), og bruk det til skjemaet i appen og til tabellen i
    `docs/site-files.md`. Sammenhenger på tvers av felt kan bli i `site-rules.js`.
  - Registeret fra Flightlog (0008 trinn 2) holdes som data (fliser i bygget, eventuelt D1 i trinn 3), aldri som
    stedsfiler.
- **Merk.** Redigeringsappen er den største nye driftsbyrden: Worker, D1, Access, en GitHub-app med nøkkel. Lag alt
  i operations fra dag én (3.1), og la godkjennerne få færre, bedre PR-er (en PR per sted, ferdig validert i appen).

### 3.5 Overvåking og varsling av Workeren — M, S–M

- **Problem.** Helsesjekken ser bare på alder og feil per kilde (`workers/data/src/health.js:10`) og kjøres av GitHub
  hver time, ofte sent (`docs/operations.md:146`). Den ser ikke når Cloudflare stopper en kjøring for CPU-grensen, eller
  når andelen 5xx-svar øker. Det ligger i Workers Observability, men ingen får beskjed.
- **Hvorfor.** CPU-grensen er den grensen som kommer først når antall steder vokser (0008:82). Den bør oppdages før
  brukerne merker det.
- **Løsning.**
  - La `health.yml` også lese Cloudflares GraphQL Analytics API én gang i døgnet med et lesetoken (bare Analytics):
    antall kjøringer med `exceededCpu`, feil og 5xx. Åpne en sak over en terskel.
  - Slå på Cloudflares e-postvarsler for kvotene, og skriv dem inn i `docs/operations.md` (eller i OpenTofu).
  - Eget telletall i `/v1/status.json` for hvor nær kvoten døgnet er, beregnet fra `data-quota`-modellen.

### 3.6 Grensene på gratisplanen — M, S

- **Problem.** 100 000 forespørsler i døgnet deles av `data`, `flysteder`, konkurranse.hpgt.com og den nye appen
  (0009:62–64). Cron hvert minutt (`workers/data/wrangler.toml:40`) og ett Durable Object (`index.js:53`, `idFromName("main")`)
  for alt. 10 ms CPU er grunnen til at varselet hentes seks steder om gangen.
- **Hvorfor.** Det holder i dag. Det holder ikke for 0008 trinn 3, og en stille dag med mye trafikk (en fin flydag
  delt i sosiale medier) kan ta forespørselskvoten for alle HPGT-tjenestene samtidig.
- **Løsning.**
  - Bestem en utløser på forhånd: Workers Paid (5 USD i måneden, ca. 60 USD i året) når Cloudflare varsler 90 %, eller
    når 0008 trinn 3 starter. Skriv det i 0008.
  - Hold `data-quota.test.js` og indekstestene. De er gode.
  - Del lageret per rute (`idFromName("tile:69_15")`) først i trinn 3, ikke før.

### 3.7 Avhengighet av eksterne API-er — M, S–M

- **Problem.** Mange kilder: MET (Locationforecast, Frost), Holfuy, Open-Meteo, OGN, openAIP, NVE, Overpass, og i
  nettleseren Kartverket, OpenTopoMap, EOX, kk7, Rain Viewer, Yr og GoatCounter. Vilkår og grenser står spredt i
  `README.md`, `docs/operations.md` og kommentarer. Flightlog/flights.hofstad.net (0008) er en privat drevet tjeneste
  uten avtale om bruk.
- **Hvorfor.** En kilde som endrer format eller vilkår, oppdages først når data mangler. Open-Meteo og openAIP er
  ikke-kommersielle tilganger. Registeret i 0008 står og faller på en avtale med Flightlog.
- **Løsning.**
  - Én fil `docs/sources.md` (eller `sources.json` som testes): kilde, vilkår, grenser, nøkkel og hvor den ligger,
    kontakt, hva som skjer når den er nede.
  - En ukentlig kontrakttest i Actions som henter ett svar fra hver kilde og sjekker formen. Åpner en sak ved avvik.
  - Ikke bygg trinn 2 i 0008 før avtalen med Flightlog er skriftlig. Bygg det slik at registeret kan slås av med én
    innstilling.

### 3.8 Sikkerhetskopi og gjenoppretting — M, S–M

- **Problem.**
  - B2-nøkkelen kan lese og skrive og utløper aldri (`docs/operations.md:539`). Bøtta beholder gamle versjoner i 90
    dager, men har ikke Object Lock.
  - R2-lesenøkkelen er også langlivet (R2 har ikke OIDC).
  - Øvelsen dekker scenario 1 og 2. Scenario 3 (ny Cloudflare-konto) og 4 (nytt repo) er aldri øvd.
  - Ingen kopi av repoet hos en annen Git-tjeneste (`docs/operations.md:698`).
- **Hvorfor.** En lekket skrivenøkkel kan i verste fall ødelegge kopien. Uøvde scenarioer tar lengre tid enn planlagt,
  særlig for et nytt styre.
- **Løsning.**
  - En kopi med uforanderlighet: Object Lock i en ny B2-bøtte, med en nøkkel som utløper og ligger i `expiry.json`.
  - Én gang i året: øv scenario 3 og 4 mot en tom testkonto og et testrepo, med operations som fasit (3.1).
  - Bundlen i B2 holder for scenario 4. En speiling til en annen Git-tjeneste er valgfri.

### 3.9 Dokumentasjon som ikke stemmer — L, S

Funn:

- `docs/decisions/0009-site-editor.md:61` viste til `docs/security.md`. Filen heter `SECURITY.md` og ligger i roten.
  Rettet i PR #360.
- `docs/operations.md` nevnte grensene for varsel, stasjoner, høydevind og verifisering, men ikke for prognosenettene
  (`grid` 400 min, `grid-wide` 760 min i `workers/data/src/health.js`). Rettet i PR #363, og `test/docs-numbers.test.js`
  sjekker nå at tallene er de samme som i koden.
- `README.md` sa `npm ci`. `AGENTS.md` og `CONTRIBUTING.md` sier `npm ci --ignore-scripts`. Rettet i PR #363.

Generelt: dokumentasjonen er grundig, men lang (operations 720 linjer). Tall som finnes i koden (intervaller, grenser,
miljøer), drifter lett. Løsning: la en test sjekke at tallene i dokumentasjonen er de samme som i koden (`INTERVALS`,
`MAX_AGE`), slik `test/agent-skills.test.js` gjør for skillene. Når OpenTofu styrer innstillingene, kan tabellene i
operations.md og sjekklisten i SECURITY.md krympe til en henvisning til `infra/`.

### 3.10 Bygg og datastrøm — L, S

- Bygget er raskt (3,1 s) og ikke et problem før 0008 trinn 2. Planen der (fliser, ingen side per registersted) er
  riktig.
- Et nytt sted publiserer både siden (`deploy.yml`) og Workeren (`data-worker.yml`, fordi `sites.json` lages fra
  stedsfilene). De to kan være ute av takt i noen minutter. Det er greit, men bør stå i architecture.md.
- Planlagte arbeidsflyter slås av etter 60 dager uten commit. De månedlige luftroms-PR-ene holder repoet aktivt i
  praksis, men det er tilfeldig. En liten `keepalive`-jobb, eller en sjekk i `health.yml` av når hver arbeidsflyt sist
  kjørte, fjerner risikoen.

---

## 4. Veikart: de neste tre stegene

1. **Redigeringsappen i drift (M).** PR #360: D1, Access, GitHub-appen og domenet som beskrevet i `docs/operations.md`,
   med `github.json`, `expiry.json` og `certificates.json` i operations. Lag deretter et JSON Schema fra
   `lib/site-rules.js`, med en test mot `docs/site-files.md`.
2. **Bedre varsling (S–M).** Utvid `health.yml` med CPU-grensen og 5xx fra Cloudflares Analytics API (3.5), og bestem
   når Workers Paid tas i bruk (3.6).
3. **Nettleserkoden (M).** ES-moduler og oppdeling av `common.js` (3.2), med dekningsterskel i PR-sjekken (3.3), før
   0008 trinn 2.

---

## Sammendrag (8 linjer)

1. Løsningen er sunn: statisk Eleventy-side og en Worker med Durable Object på Cloudflares gratisplan, filer i Git som fasit.
2. Styrker: validering i bygget, kvotetester, øvde gjenopprettinger, smale tokens og selvlukkende varslingssaker.
3. Innstillingene i Cloudflare og GitHub ligger som kode i hpgt-com/operations, som for de andre repoene. Det som gjenstår for hånd, er ressursene som krever rettigheter for hele kontoen.
4. Nettleserkoden er tung og global (`home.js` 1 289, `common.js` 1 106 linjer) og har svake enhetstester. Del opp i ES-moduler før 0008 trinn 2.
5. Dekning: 85 % totalt, men 21–47 % på flere UI-filer. Fire hovedskript testes bare i Playwright.
6. Redigeringsappen (0009) er det viktigste for målet. Bygg den på et felles skjema fra `site-rules.js`.
7. Gratisplanen holder i dag. Bestem på forhånd når Workers Paid (60 USD i året) tas i bruk, f.eks. ved 0008 trinn 3.
8. Neste steg: (1) redigeringsappen i drift, (2) bedre varsling av Workeren, (3) nettleserkoden.
