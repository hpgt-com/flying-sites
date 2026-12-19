# Teknisk gjennomgang, desember 2026

Dato: 2026-12-19. Gjennomgått: `main` med redigeringsappen fra PR #360 (grenen `claude/redigeringsapp`). Linjetall og
henvisninger gjelder den dagen. Beslutningene som følger av gjennomgangen, står i
[0010](../decisions/0010-azure-immutable-backup.md). Funnene fra sikkerhetsgjennomgangen (OWASP Top 10) er rettet eller beskrevet i
PR #359 og #361, og står ikke her.

Målet til eieren: flere i klubben skal kunne legge til, endre og fjerne starter. Siden kan vokse til alle starter i
Norge og utlandet (beslutning 0008). Alt drives av frivillige, så lite drift, lav kostnad og mest mulig som kode teller.

Priser og grenser for Azure og Cloudflare er anslag fra kjente prislister. Sjekk dem i Azure-kalkulatoren før noe
bestilles.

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

### 3.1 Innstillinger utenfor Git (IaC-hull) — H, M–L

> **Oppdatert samme dag:** klubben har allerede OpenTofu i `infra/` i hpgt-com/operations (sonen hpgt.com, med state
> kryptert i R2), og `github.json`, `expiry.json` og `certificates.json` der dekker regelsett, miljøer og utløp.
> flying-sites bruker nå det oppsettet (hpgt-com/operations#59, PR #364). Forslaget under om en egen `infra/` i dette
> repoet og state i Azure gjelder derfor ikke. Det som gjenstår, er ressursene som krever rettigheter for hele kontoen
> (R2-bøttene, D1, Access, Turnstile), som operations bevisst holder utenfor koden.

- **Problem.** Mye er satt opp for hånd. `docs/operations.md:632` sier det rett ut: rulesets, miljøer, Pages,
  Turnstile, GitHub-appene og DNS gjenopprettes «for hånd fra sjekklisten». Eksempler:
  - Cloudflare: egne domener på `flysteder` og `data` (`workers/data/wrangler.toml:7–10`,
    `workers/site/wrangler.toml:3`), R2-bøtta `hpgt-data-archive`, Turnstile-widgeten, tokenene.
  - GitHub: rulesettet, fem miljøer med hemmeligheter, Pages, Actions-rettigheter (`SECURITY.md:166–200`).
  - Backblaze: bøtte, livssyklus og nøkler (`docs/operations.md:539`). UptimeRobot (`docs/operations.md:542`).
  - Planlagt, men ikke gjort: rulesettet som fil i repoet (`docs/architecture.md:525`).
  - 0009 legger til en D1-database, en Access-applikasjon, et domene og en GitHub-app til.
- **Hvorfor.** Scenario 3 og 4 i katastrofeplanen («en halv dag, mest innstillinger») avhenger av at en sjekkliste er
  riktig. En innstilling som endres i et dashbord, kan glemmes i dokumentasjonen. Eieren krever at nye ting lages som
  kode.
- **Løsning.** En mappe `infra/` med **OpenTofu**. Ett verktøy for alle leverandørene: `cloudflare`, `integrations/github`,
  `Backblaze/b2`, `azurerm` (og eventuelt UptimeRobot). Tilstanden i Azure Blob med OIDC (se del 4).
  - Rekkefølge: (1) GitHub: rulesett, miljøer, Pages, Actions-innstillinger. Lite risiko, og det er allerede planlagt.
    (2) Cloudflare: importer domenene, R2-bøtta, Turnstile, og lag alt nytt for redigeringsappen (D1, Access, domene)
    som kode fra første dag. (3) Backblaze og Azure.
  - Bruk `import`-blokker, så eksisterende ressurser tas over uten å lages på nytt.
  - `tofu plan` i PR-en (lesetoken), `tofu apply` bare fra `main` i et miljø `infra` med påkrevd godkjenner.
  - En ukentlig `tofu plan -detailed-exitcode` som åpner en sak ved avvik (samme mønster som `health.yml`).
  - Workerkoden publiseres fortsatt med Wrangler. Verdiene til hemmelighetene settes fortsatt for hånd, men en sjekk
    etter publisering (`wrangler secret list`) kan bekrefte at navnene finnes.
- **Avveiing.** Cloudflare har ikke OIDC. Tokenet til OpenTofu trenger flere rettigheter enn dagens smale tokens.
  Hold det i miljøet `infra` med godkjenner, gi det bare de ressurstypene som styres, og la det utløpe.
  Skriv et beslutningsnotat (0010) om dette.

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
  som kode fra dag én (3.1), og la godkjennerne få færre, bedre PR-er (en PR per sted, ferdig validert i appen).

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
  - NB: Azure-kreditten kan ikke betale Cloudflare.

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
  - En kopi med uforanderlighet (WORM) og uten langlivet nøkkel: Azure Blob med OIDC (del 4), eller Object Lock i B2.
  - Én gang i året: øv scenario 3 og 4 mot en tom testkonto og et testrepo, med OpenTofu (3.1). Det viser også at IaC
    dekker innstillingene.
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

## 4. Vurdering av Azure

Klubben har 2 000 USD i Azure-kreditt per år gjennom Microsofts program for ideelle organisasjoner. Kreditten må
fornyes hvert år, ubrukt kreditt overføres ikke, og når den går ut, stopper abonnementet eller går over til vanlig
betaling. **Derfor er det kostnaden etter kreditten som teller**, ikke om noe får plass innenfor 2 000 USD.

Krav fra eieren: alt i Azure lages som kode (Bicep eller OpenTofu) og publiseres fra GitHub Actions med OIDC, uten
langlivede hemmeligheter.

### Kort svar

Det meste klubben trenger, gjør Cloudflare gratis og godt. Å flytte siden eller datatjenesten til Azure gir mer drift,
flere kontoer og ingen bedre kvalitet. Azure passer der Cloudflare og Backblaze er svakest: **innlogging uten nøkler
(OIDC)** og **lagring som ikke kan slettes (WORM)**. Anbefalingen er derfor liten: én lagringskonto for en uforanderlig
sikkerhetskopi og for tilstanden til OpenTofu, pluss en budsjettvarsling. Anslått under 1–2 USD i måneden, også etter
at kreditten er brukt opp.

### Tjeneste for tjeneste

| Tjeneste | Kostnad per måned (anslag) | Gevinst | Risiko | Det Cloudflare (eller andre) allerede gjør gratis | Anbefaling |
|---|---|---|---|---|---|
| **Storage (Blob), uforanderlig sikkerhetskopi** | Under 0,50 USD for noen GB (Hot eller Cool, LRS, EU). Uforanderlighet koster ikke ekstra. | Kopien kan ikke slettes eller overskrives i oppbevaringstiden, selv med en lekket nøkkel. GitHub Actions logger inn med OIDC, så B2-nøkkelen som aldri utløper, kan fjernes. | En leverandør til. Abonnementet kan bli stoppet når kreditten går ut, men da feiler `backup.yml` og åpner en sak. | B2 gir 10 GB gratis og virker i dag, men med langlivet nøkkel og uten Object Lock. | **Ja.** Kjør parallelt med B2 i 3 måneder, deretter velg én. |
| **Storage for OpenTofu-tilstand** | Noen øre (samme lagringskonto, egen container). | Tilstanden for all IaC (Cloudflare, GitHub, B2, Azure) på et sted uten nøkkel, med låsing og versjoner. Ligger utenfor Cloudflare, som den beskriver. | Liten. Tilstanden kan inneholde sensitive verdier: privat container, bare OIDC-identiteten har tilgang. | R2 kan også holde tilstanden, men krever en langlivet S3-nøkkel og ligger i kontoen den skal gjenopprette. | **Ja.** |
| **Cost Management-budsjett** | Gratis. | E-post ved f.eks. 5 og 20 USD, så en feil ikke spiser kreditten. | Ingen. | – | **Ja**, som kode sammen med resten. |
| **Entra ID som innloggingskilde i Cloudflare Access** | Gratis (Entra ID Free). | Hvis klubben har en Microsoft 365-tenant fra samme program: styret og godkjennerne logger inn med klubbkontoen, og tilgang fjernes ett sted. | Vanlige medlemmer har ikke klubbkonto. Access teller fortsatt plasser (50 gratis) uansett innloggingskilde. | Access med engangskode på e-post, som 0009 foreslår. | **Valgfritt**, bare for styret og godkjennerne. |
| **Entra External ID (kundetenant) i stedet for Access** | Gratis til 50 000 månedlige brukere. | Kommer rundt grensen på 50 plasser i Access. | Innlogging må bygges i Workeren (OIDC, økter, CSRF). Mer sikkerhetsansvar og kode. En tenant til å drifte. | Access gjør dette ferdig og gratis til 50 brukere. | **Nei nå.** Vurder hvis redaktører og andre HPGT-tjenester til sammen nærmer seg 50. |
| **Static Web Apps** | Free: 0 USD. Standard: ca. 9 USD per app. | Ingen. | Mister `_headers`-oppsettet, Workers-integrasjonen og ett sted for DNS. | Workers static assets serverer siden gratis med egne headere og CDN. | **Nei.** |
| **Functions (Flex Consumption)** | Trolig 0 USD innenfor gratiskvoten, pluss en lagringskonto. | Mer CPU per kall enn 10 ms. Kunne tatt tunge jobber i 0008 trinn 3. | Datatjenesten deles på to skyer, med to logger og to publiseringer. Ingen Durable Objects. Kaldstart. | Workers Paid gir 30 s CPU for 5 USD i måneden, på samme plattform. | **Nei.** Velg Workers Paid når grensen nås. |
| **Container Apps-jobber** | 0 USD innenfor gratiskvoten. | Kunne kjørt luftrom- og hinderjobbene. | Mer oppsett enn GitHub Actions. | GitHub Actions er gratis for offentlige repoer og kjører dem i dag. | **Nei.** |
| **Azure Maps** | Gratis kvote, så per tusen fliser. | Ingen for Norge. | Kostnad som vokser med trafikken. | Kartverket er bedre i Norge og gratis. OpenTopoMap utenfor. | **Nei.** |
| **Application Insights / Log Analytics** | 5 GB inntak gratis per måned. Varslingsregler ca. 0,5–1,5 USD hver. Tilgjengelighetstester ca. 3–10 USD i måneden. | Lengre lagring av logger og spørringer på tvers. | Logger kan få med personopplysninger, mot prinsipp 4. Enda et sted å se. Testene koster etter kreditten. | Workers Observability (3 dager), `/v1/status.json`, `health.yml`, UptimeRobot og status.hpgt.com. | **Nei nå.** 3.5 gir mer for mindre. |
| **Key Vault** | Øre. | Ingen: OIDC fjerner behovet for nøklene den skulle holdt. | – | Hemmelighetene i Cloudflare og GitHub-miljøene. | **Nei.** |

Sum anbefalt: under 1–2 USD i måneden (ca. 10–25 USD i året). Det meste av kreditten blir ubrukt, og det er riktig.
Kreditt er ingen grunn til å flytte noe som virker gratis.

### Slik settes det opp (alt som kode)

- **Verktøy.** OpenTofu med `azurerm`, i samme `infra/` som Cloudflare og GitHub (3.1). Ett språk for alle
  leverandørene. Bicep er et godt valg bare hvis Azure skal være alene.
- **Oppstart én gang.** En eier kjører en liten oppstartsmodul lokalt med `az login`: ressursgruppe, lagringskonto,
  app-registrering (eller brukertildelt administrert identitet) med føderert legitimasjon for GitHub. Deretter flyttes
  tilstanden inn i Azure, og alt videre går fra Actions. Oppstarten beskrives i `docs/operations.md`.
- **OIDC.** Føderert legitimasjon per miljø, f.eks. `repo:hpgt-com/flying-sites:environment:backup` og
  `…:environment:infra`. `azure/login` med `client-id`, `tenant-id` og `subscription-id` som variabler (ikke
  hemmeligheter). `permissions: id-token: write` bare i de jobbene som trenger det.
- **Roller med minst mulig tilgang.**
  - `backup`: Storage Blob Data Contributor på bare containeren `backup`. Uforanderligheten hindrer sletting.
  - `infra`: Contributor på bare ressursgruppen, og Storage Blob Data Contributor på containeren `tfstate`.
- **Lagringskontoen.** StorageV2, LRS, Norge øst eller Nord-Europa, `allowSharedKeyAccess = false` (bare Entra),
  `minimumTlsVersion = TLS1_2`, offentlig tilgang til blob av. Versjonering og myk sletting på.
  Containeren `backup` med uforanderlighet på versjonsnivå og tidsbasert oppbevaring (start med 30 dager ulåst, lås
  etter en prøveperiode; låsing kan ikke angres). Livssyklus: flytt til Cool etter 30 dager.
- **`backup.yml`.** Et nytt steg etter B2: `azure/login`, så rclone mot `azureblob` med `env_auth`, eller
  `az storage blob upload-batch --auth-mode login`. R2-lesenøkkelen trengs fortsatt.
- **`restore-drill.yml`.** Les fra Azure annenhver måned og fra B2 de andre, så begge kopiene er bevist.
- **Når kreditten går ut.** Legg et betalingskort på abonnementet før det, eller godta at kopien stopper og saken
  åpnes. Kostnaden er så lav at det er greit å betale. Skriv dette i et beslutningsnotat (0010 eller 0011).

### Målarkitektur (bare det som anbefales)

```mermaid
flowchart LR
  subgraph gh["GitHub (hpgt-com/flying-sites)"]
    repo["Repo: stedsfiler, kode,<br/>infra/ (OpenTofu)"]
    actions["Actions<br/>deploy, data-worker,<br/>backup, restore-drill,<br/>infra plan/apply"]
  end

  subgraph cf["Cloudflare (gratis, ev. Workers Paid)"]
    site["Worker flysteder<br/>statiske filer"]
    data["Worker data<br/>Durable Object + cron"]
    editor["Worker flysteder-editor<br/>+ D1 + Access"]
    r2[("R2 hpgt-data-archive")]
  end

  subgraph az["Azure (ressursgruppe hpgt-flysteder)"]
    id["Entra app-registrering<br/>føderert legitimasjon<br/>(ingen hemmelighet)"]
    sa[("Lagringskonto<br/>backup: WORM, versjoner<br/>tfstate: OpenTofu")]
    budget["Budsjettvarsel"]
  end

  b2[("Backblaze B2<br/>i overgangen")]
  users["Pilotene"]
  editors["Redaktører"]

  repo --> actions
  actions -- "Wrangler-token" --> site & data
  actions -- "OpenTofu" --> cf
  actions -- "OIDC" --> id --> sa
  data --> r2
  r2 -- "lesenøkkel, hver natt" --> actions
  actions -- "kopi (OIDC)" --> sa
  actions -. "kopi" .-> b2
  sa -- "øvelse" --> actions
  editor -- "PR via GitHub-app" --> repo
  users --> site & data
  editors --> editor
```

### Behold på Cloudflare, og hvorfor

- **Siden (Workeren `flysteder`)**: gratis, raskt CDN, egne headere, samme sted som DNS. GitHub Pages er reserven.
- **Datatjenesten (`data`) med Durable Object og cron**: virker, er testet mot kvotene, og har ingen like enkel
  motpart i Azure. Gå til Workers Paid før noe flyttes.
- **R2-arkivet**: ingen kostnad for utgående trafikk, og bundet til Workeren.
- **Redigeringsappen (0009) med D1 og Access**: kan gjenbruke competition, og Access er gratis til 50 brukere.
- **Turnstile, DNS for hpgt.com og rate limiting**: gratis og allerede i bruk.

---

## 5. Veikart: de neste tre stegene

1. **IaC-grunnmur (S–M, 1–2 helger).**
   Beslutningsnotat 0010 (OpenTofu, tilstand i Azure, OIDC, miljøet `infra`). Oppstart av Azure-ressursgruppen,
   lagringskontoen, identiteten og budsjettet. Importer GitHub-rulesettet og miljøene og Cloudflare-domenene og
   R2-bøtta. Ukentlig avviksjekk. Rett de fire dokumentasjonsfeilene i 3.9 samtidig.
2. **Redigeringsappen, trinn 1 (M–L).**
   Fullfør `lib/site-rules.js` og lag et JSON Schema av det, med en test mot `docs/site-files.md`. Lag Workeren
   `flysteder-editor`, D1, Access-applikasjonen og domenet som kode i `infra/`. Første versjon: tekst og lister for
   eksisterende steder, som PR.
3. **Uforanderlig kopi i Azure og bedre varsling (S–M).**
   `backup.yml` skriver også til Azure med OIDC, og øvelsen leser annenhver måned derfra. Etter 3 måneder: velg
   mellom B2 og Azure. Utvid `health.yml` med CPU-grensen og 5xx fra Cloudflares Analytics API. Start deretter
   ES-moduler og oppdeling av `common.js` (3.2), før 0008 trinn 2.

---

## Sammendrag (10 linjer)

1. Løsningen er sunn: statisk Eleventy-side og en Worker med Durable Object på Cloudflares gratisplan, filer i Git som fasit.
2. Styrker: validering i bygget, kvotetester, øvde gjenopprettinger, smale tokens og selvlukkende varslingssaker.
3. Største hull: mye er satt opp for hånd i Cloudflare, GitHub og Backblaze. Løs det med OpenTofu i `infra/`.
4. Nettleserkoden er tung og global (`home.js` 1 289, `common.js` 1 106 linjer) og har svake enhetstester. Del opp i ES-moduler før 0008 trinn 2.
5. Dekning: 85 % totalt, men 21–47 % på flere UI-filer. Fire hovedskript testes bare i Playwright.
6. Redigeringsappen (0009) er det viktigste for målet. Bygg den på et felles skjema fra `site-rules.js`, med alle ressurser som kode.
7. Gratisplanen holder i dag. Bestem på forhånd når Workers Paid (60 USD i året) tas i bruk, f.eks. ved 0008 trinn 3.
8. Azure: ikke flytt siden eller datatjenesten. Bruk Azure bare til uforanderlig kopi og OpenTofu-tilstand med OIDC, under 1–2 USD i måneden.
9. Entra, Functions, Static Web Apps, Maps og App Insights gir ikke nok over det Cloudflare gjør gratis, og koster etter kreditten.
10. Neste steg: (1) IaC-grunnmur med Azure-tilstand, (2) redigeringsappen trinn 1, (3) kopi til Azure og bedre varsling av Workeren.
