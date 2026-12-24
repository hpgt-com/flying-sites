# Bidra til flysteder.hpgt.com

Velkommen! Denne siden er for deg som nettopp har fått tilgang, og skal la deg komme i gang uten å måtte spørre om
alt. Hva siden er, står i [README.md](README.md). Hvordan den virker, står i [docs/](README.md#dokumentasjon).

## Finn din vei

| Du vil … | Begynn her |
|---|---|
| Rette eller legge til noe om et flysted (tekst, bilder, gangrute) | [Innhold](#innhold) og [docs/site-files.md](docs/site-files.md) |
| Endre kode, utseende eller funksjoner | [Kode](#kode) og [docs/architecture.md](docs/architecture.md) |
| Jobbe med en kodeagent (Claude Code, Codex, Copilot) | [AGENTS.md](AGENTS.md). Agenten leser den selv. |
| Drifte siden (Cloudflare, nøkler, backup, feil) | [docs/operations.md](docs/operations.md) og [SECURITY.md](SECURITY.md) |
| Forstå hvorfor noe er som det er | [Beslutningsnotatene](docs/decisions/README.md) |

## Prinsipper

Disse gjelder alt arbeid på siden. Står du foran et valg, og svaret følger av dem, trenger du ikke spørre noen.

1. **Sikkerhet foran fullstendighet.** Siden brukes av nyutdannede PP2-piloter og tilreisende. En opplysning vi ikke
   har en kilde for, står som «Ikke registrert ennå», aldri som en gjetning. Hver opplysning om et flysted har en
   kilde (`source`).
2. **IPPC er den autoritative kilden** for luftrom og NOTAM. Siden er en grov veiledning, og sier det.
3. **Eksterne data vises slik kildene har dem.** Luftrom (openAIP), kraftlinjer og hindre (NVE, OpenStreetMap) og
   vær (MET) kvalitetssikres ikke av klubben ([ADR 0007](docs/decisions/0007-external-data-merged-automatically.md)).
   Mangler noe, rettes det helst hos kilden, for eksempel i OpenStreetMap.
4. **Personvern.** Ingen innlogging, ingen informasjonskapsler for statistikk, ingen IP-adresser i loggene. Bilder
   og gangruter legges inn uten GPS-data, tidsstempler og pulsdata.
5. **Repoet er offentlig.** Ingen hemmeligheter, tokens eller private opplysninger (telefonnumre, e-post) i filene
   eller i saker.
6. **Alle kan bruke siden.** Mobil først, lesbar ute i sollys, tilgjengelig med tastatur og skjermleser, og rask på
   dårlig dekning. PR-sjekken håndhever tilgjengelighet og et ytelsesbudsjett.
7. **Norsk først, engelsk alltid.** Teksten skrives på norsk bokmål. All fast tekst finnes også på engelsk
   (`src/_i18n/`), og flystedene kan oversettes (`index.en.md`).
8. **Eget design.** Vi henter gjerne ideer, men kopierer ikke andre apper eller sider.
9. **Dokumentasjonen er en del av endringen.** Den oppdateres i samme pull request, og større valg får et
   beslutningsnotat.

## Hvem bestemmer hva

| Endring | Hvem | Hvordan |
|---|---|---|
| Fakta om et flysted (tekst, parkering, gangrute, bilder) | Alle med tilgang | Pull request. Oppgi kilden. |
| Vindretninger, vindgrenser, nivå, farer, luftromsmerknader | Noen som kjenner stedet | Pull request med kilde og dato, under «Berører vind, luftrom eller sikkerhet?» i PR-malen. |
| Merke et sted som gjennomgått (`status: reviewed`) | Den som har sjekket stedet, med navnet sitt | Se [Gjennomgå et flysted](docs/operations.md#gjennomgå-et-flysted). |
| Kode, utseende og funksjoner | Alle med tilgang | Pull request med grønne sjekker. |
| Arbeidsflyter (`.github/`) og `SECURITY.md` | Teamet [maintainers](https://github.com/orgs/hpgt-com/teams/maintainers) | Godkjennes av dem (`.github/CODEOWNERS`). |
| Merge til `main` | Teamet maintainers | Siden publiseres automatisk etter merge. |
| Innstillinger i Cloudflare, GitHub og Backblaze, nøkler | De med admin-tilgang | Skrives inn i [docs/operations.md](docs/operations.md) samme dag. |
| Større valg (ny tjeneste, ny datakilde, endret arkitektur) | Teamet maintainers | Et beslutningsnotat i `docs/decisions/` i samme PR. |

## Innhold

Du trenger ikke kunne kode for å rette et flysted:

- **Uten konto:** «Meld fra om endring» nederst på stedssiden. Det blir en sak her.
- **I nettleseren:** åpne `src/sites/<id>/index.md` på GitHub, trykk blyanten, gjør endringen og velg «Create a new
  branch … and start a pull request». Sjekkene sier fra hvis noe er feil.
- **Lokalt:** se [Kode](#kode). Bilder importeres med `npm run images`, som gir dem riktig navn og fjerner GPS.

Formatet står i [docs/site-files.md](docs/site-files.md), med `src/sites/elgen/index.md` som komplett eksempel.
[Statussiden](https://flysteder.hpgt.com/status/) viser hva som mangler for hvert sted, og er et godt sted å finne
noe å gjøre.

## Kode

```bash
npm ci --ignore-scripts
npm start            # http://localhost:8080
```

Krever Node.js i versjonen i `.nvmrc`. Arbeidsflyten:

1. Lag en gren fra `main`. Ingen pusher til `main` direkte.
2. Gjør endringen, med tester for ny logikk i `test/` og fast tekst i `src/_i18n/` på alle språk.
3. Kjør sjekkene i rekkefølgen i [AGENTS.md](AGENTS.md#kommandoer) (`npm run test:coverage`, `npm run lint`,
   `npm run build`, så `check:*`).
4. Åpne en pull request og fyll ut malen. PR-sjekken kjører det samme.
5. Når sjekkene er grønne, merger noen i maintainers. Siden publiseres etter noen minutter.

Endringer i pakker og Actions kommer fra Dependabot og merges av seg selv når de er trygge (patch og minor).

## Finn noe å gjøre

- Saker merket [`good first issue`](https://github.com/hpgt-com/flying-sites/labels/good%20first%20issue) passer
  for en første endring, og [`help wanted`](https://github.com/hpgt-com/flying-sites/labels/help%20wanted) er
  ønsket hjelp med.
- Saker merket [`endringsforslag`](https://github.com/hpgt-com/flying-sites/labels/endringsforslag) er meldinger
  fra brukerne om flystedene.
- [Statussiden](https://flysteder.hpgt.com/status/) viser innhold som mangler.
- Planene står under «Senere» og «Fase 3» i [SPEC.md](SPEC.md) og i [sakene](https://github.com/hpgt-com/flying-sites/issues).
  Saker merket `blocked` venter på noe utenfor repoet, og saken sier hva.

Har du en idé eller ser noe som bør gjøres, lag en sak med malen «Oppgave eller idé», så den ikke bare finnes i hodet
til noen.

En ny oppgave vurderes fra flere sider (brukeropplevelse, innhold og data, sikkerhet, arkitektur og drift) før den
prioriteres.
Fremgangsmåten står i skillen [`vurder-oppgave`](.agents/skills/vurder-oppgave/SKILL.md), og kan følges av både mennesker
og kodeagenter.

## Står du fast?

Lag en sak merket `question`. Finner du et svar som burde stått i dokumentasjonen, legg det inn der i samme slengen.
