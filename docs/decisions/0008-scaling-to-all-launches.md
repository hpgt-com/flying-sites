# 0008: Fra 68 flysteder til alle startene i Norge og utlandet

- **Status:** Foreslått
- **Dato:** 2026-12-19

## Bakgrunn

Siden har 68 flysteder (desember 2026). Startstedsregisteret i flights (`flights.hofstad.net`, fra flightlog.org) har
6 534 starter i 101 land, 4 005 av dem i Norge. Spørsmålet er hva som må endres for å ta med alle.

I dag vokser nesten alt med antall steder, fordi hvert sted er en fil i repoet som bygges inn overalt:

| Hva | Per sted i dag | Med 6 534 steder |
|---|---|---|
| Listen på forsiden (HTML, én `<li>` per sted) | ca. 0,85 KB | ca. 5,6 MB |
| `#sites-data` i forsiden (JSON) | ca. 0,45 KB | ca. 2,9 MB |
| `#forecast-data` i forsiden (48 timer fra MET) | ca. 1,1 KB | ca. 7 MB |
| DOM-noder på forsiden | ca. 35 | ca. 230 000 |
| Varselet i datatjenesten (`PER_RUN = 6` per kjøring, alt fornyet hver halvtime) | | over 18 timer per runde |
| Det tette prognosenettet (Open-Meteo, en boks rundt alle stedene) | | hele Europa, langt over 600 punkter |
| Sider i bygget (norsk og engelsk) | 2 | ca. 13 000, omtrent 5 min med dagens 20 ms per side |

Målt på forsiden 19.12.2026: 208 KB HTML lokalt (135 KB i CI), 2 276 av 2 300 DOM-noder i ytelsesbudsjettet
(`scripts/check-budget.mjs`). Budsjettet er vårt eget, men det vokser ikke med 100 ganger flere steder, og det gjør heller
ikke en telefon på fjellet med dårlig dekning.

Grensene utenfor vår kontroll:

- **Open-Meteo**, gratis: høyst 600 punkter i minuttet og 10 000 i døgnet (`docs/operations.md`).
- **MET Locationforecast**: identifiserende `User-Agent`, høyst 20 forespørsler i sekundet, og respekt for `Expires`
  og `If-Modified-Since` (vilkårene på api.met.no).
- **Cloudflare Workers, gratis**: 10 ms CPU per kjøring, som er grunnen til at varselet hentes seks starter om gangen.
- **flightlog.org**: dataene er brukerskrevne. Å vise noen få steder med kreditering er noe annet enn å publisere hele
  registeret. Det må avklares med Flightlog før registeret vises.

## Beslutning (forslag)

Skillet går mellom det som må vokse med antall steder og det som ikke må det: **forsiden og varselet skal hentes for
området man ser på, ikke for alle stedene.** Det gjøres i tre trinn, så hvert trinn gir gevinst for seg.

### Trinn 1: forsiden vokser ikke med antall steder (uten ny infrastruktur)

- Listen tegnes fra `#sites-data` i nettleseren. Bygget skriver bare radene for hjemmeregionen som HTML, så siden virker
  uten JavaScript og ikke flytter seg når den lastes. `home.js` lager de andre radene først når de vises, og bare
  radene som vises, ligger i DOM-en (5 uten filter, alle som passer med filter eller «Vis alle»).
- `#forecast-data` har bare varselet for hjemmeregionen, merket `partial`. Siden henter allerede varselet fra
  datatjenesten med en gang (SPEC.md, «Vindvurdering»), og tar det da selv om det er opptil en time eldre, så de
  andre stedene får en vurdering.
- `check:output` feiler hvis forsiden får rader eller varsel for steder utenfor hjemmeregionen. Det tester at den ikke
  vokser, ikke bare at den er under budsjettet i dag.
- Målt lokalt 19.12.2026, med 68 steder: forsiden gikk fra 208 til 133 KB HTML og fra 2 991 til 777 DOM-noder.

Gir plass til noen hundre steder. Det som fortsatt vokser med antall steder, er `#sites-data` (ca. 0,45 KB per sted),
markørene i kartet og listen med filter på. Det tas i trinn 2: kompakte data hentet i ruter, prikker i stedet for roser
når man har zoomet ut, og listen i sider à 50.

### Trinn 2: to slags steder

- **Klubbstedene** er som i dag: en fil i `src/sites/<id>/`, gjennomgått, med farer, landing, gangrute og egen side.
- **Registeret** er alle de andre startene, med navn, posisjon, retninger, høyde og lenke til Flightlog. De ligger ikke
  som filer i repoet, men som data:
  - Bygget henter registeret fra flights (med `FLIGHTS_TOKEN` som GitHub-hemmelighet) og skriver det delt opp i ruter
    på kartet (for eksempel 1° × 1°, `/data/sites/69_15.json`), og et lite søkeindeks (navn, kommune/region og rute).
    6 534 starter med navn og posisjon er omtrent 150 KB komprimert, og søkeindeksen lastes først når man søker.
  - Kartet henter rutene det viser. Starter i registeret vises som enkle prikker når man har zoomet ut, og som roser
    først når man har zoomet inn, så antallet DOM-noder holder seg lavt. `Leaflet.markercluster` erstattes eller
    suppleres med `supercluster`, som klynger i nettleseren uten en DOM-node per start.
  - Et sted i registeret har ingen egen statisk side. Et trykk viser kortet (retninger, vurdering, lenke til Flightlog),
    og eventuelt en enkel side som datatjenesten lager på forespørsel. Da øker ikke bygget fra omtrent 100 til 13 000 sider.
  - Et sted fra registeret blir et klubbsted ved at noen lager filen (med skillen `flysted`, som for Andøya), og
    registeret hopper over det på `flightlog_id`.
- Kreditering «Startsteder fra flightlog.org» der registeret vises, og bare etter avtale med Flightlog.

### Trinn 3: varsel og vurdering på forespørsel

- Datatjenesten får `/v1/forecast?tile=69_15` (eller en liste med id-er) som henter METs varsel for startene i ruten
  når noen ser på dem, og mellomlagrer hvert svar til `Expires`. Starter innenfor samme rute på 0,05° deler ett kall
  til MET. Klubbstedene hentes fortsatt fast, som i dag.
- «Bare steder som kan passe» og «Når kan det passe?» gjelder stedene i kartutsnittet, ikke hele registeret.
- Det tette prognosenettet blir en fast boks rundt hjemmeregionen (som `grid-wide`), ikke en boks rundt alle stedene.
  Prognoselag andre steder krever Open-Meteos betalte API.
- Trinnet krever trolig Workers Paid: lesing av mange varsel bruker mer enn 10 ms CPU, og mellomlagringen passer i
  Durable Object-lageret som finnes, eller i D1.

### Cloudflare-planen

Datatjenesten blir på gratisplanen. Eieren bestemte det 24.12.2026. Resten av forslaget er ikke vedtatt.

| Grense | Gratisplanen | Målt i desember 2026 |
|---|---|---|
| Forespørsler i døgnet, for hele kontoen | 100 000 | ca. 2 000 til datatjenesten |
| Kall til lageret i døgnet | 100 000 | ca. 27 000 |
| Rader lest i døgnet | 5 millioner | ca. 650 000 |
| Rader skrevet i døgnet | 100 000 | ca. 17 000 |
| CPU per kjøring | 10 ms | 7 til 9 ms i midten, 26 til 41 ms for de tyngste, og ingen kjøringer stoppet |

CPU-tiden er den trangeste grensen. Cloudflare godtar at den overskrides av og til. Tjenesten måler derfor selv om
kjøringer stoppes og om kvotene nærmer seg, og åpner en sak (`docs/operations.md`, «Helsesjekk for datatjenesten»).

Workers Paid (fra 5 USD i måneden for hele kontoen) vurderes når den saken åpnes og årsaken ikke kan rettes i koden, eller
når trinn 3 bygges. Risikoen ved å vente er at noen bruker opp kvoten med vilje. Da stopper ferske data, «Meld fra» og
redigeringsappen til kl. 00:00 UTC, mens siden viser det innebygde varselet.

## Konsekvenser

- **Enklere:** forsiden holder seg rask uansett antall steder, og budsjettet slutter å være et tak for nye steder.
  Klubbstedene beholder alt de har i dag.
- **Vanskeligere:** forsiden blir mer avhengig av JavaScript og av datatjenesten. Uten den vises klubbstedene og
  varselet fra bygget, men ikke registeret. Det må testes i `check:behaviour` («Sidene virker når datatjenesten er nede»).
- **Følges med på:** hvor mye MET og Open-Meteo brukes (antall kall per time), størrelsen på rutene, og at
  registeret ikke viser steder som klubben har merket som stengt eller forbudt.
- Registeret er brukerskrevne data uten gjennomgang. Det må synes på kortet at det ikke er gjennomgått, på samme måte
  som `status: draft` i dag.

## Alternativer som ble vurdert

- **Heve budsjettet og legge alle stedene inn som filer.** Fungerer for noen hundre steder, men ikke for tusenvis:
  forsiden blir flere MB, og varselet for alle kan ikke hentes på gratisplanen.
- **En database (D1) for alle stedene, også klubbstedene.** Gir endringer uten bygg, men mister gjennomgangen i pull
  request, valideringen i bygget og historikken, som er viktig for innhold piloter bruker til å avgjøre om de skal fly.
  For registeret kan D1 brukes i trinn 3 (se over), uten at klubbstedene flyttes.
- **Server-rendret forside i Workeren.** Gir like liten HTML som trinn 1, men gjør hele forsiden avhengig av Workeren.
  Den statiske siden med reserve på GitHub Pages (0006) ville da ikke lenger virke alene.
