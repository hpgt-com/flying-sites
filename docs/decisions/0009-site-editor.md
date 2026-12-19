# 0009: Redigering av flystedene i en egen app, med pull request

- **Status:** Foreslått
- **Dato:** 2026-12-19

## Bakgrunn

Flystedene endres i dag bare med pull request mot `src/sites/<id>/`, og det krever GitHub og kjennskap til formatet
([site-files.md](../site-files.md)). Klubben vil at flere, også de som kjenner stedene uten å kunne GitHub, skal kunne
legge til, endre og fjerne starter i et grafisk grensesnitt.

Det som skiller flystedene fra nyhetene på hpgt.com, er at innholdet brukes til å bestemme om man skal fly:
vindretninger, farer, landinger og luftrom. Derfor skal en endring fortsatt valideres av bygget og leses av noen
før den publiseres (AGENTS.md: alt går via pull request med grønne sjekker). Mye av innholdet er også posisjoner og
retninger, som er lettere å sette i et kart og en vindrose enn som tall i et skjema.

## Beslutning

En egen redigeringsapp etter samme mønster som konkurranse.hpgt.com (`hpgt-com/competition`, beslutning 0002, 0003 og
0008 der), med filene i repoet som fasit.

- **Hvor:** en Worker `sites-editor` på `flysteder.hpgt.com/rediger` (eller eget underdomene), med statiske sider.
  Bygget av flystedsguiden er uendret og vet ikke om appen.
- **Innlogging:** Cloudflare Access med engangskode på e-post foran `/rediger`, og appen avgjør hvem som slipper inn
  (tabellen `editors` i en liten D1-database, eierne i hemmeligheten `EDITOR_OWNERS`), slik som `admins` i competition.
  Ingen passord. Eierne legger til og fjerner redaktører i appen.
- **To roller:**
  - **Redaktør** kan foreslå endringer og nye steder. Nye steder lagres alltid som `status: draft`.
  - **Godkjenner** kan i tillegg sette `status: reviewed` og `reviewed`. Godkjennerne er de samme som i dag gjennomgår
    stedene.
- **Grafisk redigering:**
  - Kart (Leaflet og kartgrunnlaget siden bruker allerede) der man drar start, landinger og parkering på plass.
    Høyde og kommune hentes fra Kartverket, slik vi gjorde for Andøya.
  - Vindrose der man klikker hovedretninger og mulige retninger. Den viser vurderingen med dagens varsel (`rateWind`
    fra `wind.js`), så man ser hva endringen betyr.
  - Skjema for tekst, farer, adkomst, lenker og den engelske teksten, med de samme reglene som `lib/validation.js`.
  - Forhåndsvisning av stedssiden før man sender.
- **Lagring som pull request:** «Send til gjennomgang» lager en gren og en pull request i `flying-sites` med en
  GitHub-app som bare har Contents og Pull requests på dette repoet. CI validerer, og en med tilgang til repoet
  fletter. Ingenting publiseres fra appen. PR-en sier hvem som har foreslått endringen (navnet de har oppgitt i appen,
  ikke e-postadressen).
- **Bilder:** lastes opp gjennom Workeren, skaleres og får fjernet EXIF og GPS før de legges i PR-en, slik
  competition gjør i `publish.js`.
- **Logg:** alle forslag logges i D1 med hvem og når.
- **Ingen database for stedene.** D1 holder bare redaktørene og loggen. Stedene blir værende filer med historikk,
  gjennomgang og validering i bygget. Registeret fra flights ([0008](0008-scaling-to-all-launches.md), trinn 2)
  redigeres ikke her; der er Flightlog kilden.

Rekkefølgen:

1. Innlogging, redaktører og endring av tekst og lister for eksisterende steder, med PR.
2. Kart og vindrose, og nye steder.
3. Bilder, gangruter (GPX) og tegningen (GeoJSON).

## Konsekvenser

- Klubbmedlemmer kan endre stedene uten GitHub, og ingen endring går ut uten grønne sjekker og gjennomgang.
- Mye kan gjenbrukes fra competition: Access-oppsettet, `admins.js`, `audit.js` og `github.js`. Koden kopieres og
  tilpasses, så de to appene ikke er avhengige av hverandre.
- En ny tjeneste å drifte: en Worker, en D1-database, en GitHub-app med nøkkel (hemmelighet på Workeren) og en
  Access-applikasjon. Det skal beskrives i `docs/operations.md` og `docs/security.md` når den lages.
- Access sin gratisplan dekker 50 brukere, som deles med de andre HPGT-tjenestene. Det holder for redaktørene, men
  må følges med på.
- Gratisplanen for Workers deler 100 000 forespørsler i døgnet med data.hpgt.com og konkurranse.hpgt.com. Appen
  brukes lite, så det merkes ikke.
- Godkjennerne får flere PR-er å lese. Små endringer i tekst kan senere slippes gjennom automatisk når CI er grønn,
  som for luftrommet ([0007](0007-external-data-merged-automatically.md)), men ikke endringer i retninger, farer,
  landinger eller posisjoner.
- Formatet i `site-files.md` blir et grensesnitt for appen. Endres formatet, må appen endres i samme omgang, og en test
  bør sjekke at appens felt dekker alle nøklene i `lib/validation.js`.

## Alternativer som ble vurdert

- **Pages CMS**, som hpgt.com bruker: minst å bygge, og klubbmedlemmene har innlogging fra før. Men den lagrer rett
  på `main` (hpgt.com har et unntak i regelsettet for det), det er ikke dokumentert at den kan lage pull request eller
  jobbe på en annen gren, den har ikke kart eller vindrose, og det er ikke dokumentert at den fjerner GPS fra bilder.
  Posisjoner må skrives som tall. Godt nok for tekst, men svakt for det som bestemmer om man skal fly. Kan likevel
  være en mellomløsning for tekstfeltene til appen er klar.
- **Decap CMS** med «editorial workflow»: lager pull request, men har heller ikke kart eller vindrose, og trenger
  sin egen innlogging gjennom GitHub.
- **Stedene i en database**, med appen som fasit: enklere å redigere, men vi mister historikken, gjennomgangen og
  valideringen i bygget, og siden blir avhengig av databasen. Ikke nå. Vurderes igjen hvis registeret i 0008 trinn 2
  skal redigeres lokalt.
- **Bare GitHub som i dag**: tryggest, men utelukker de fleste i klubben.
