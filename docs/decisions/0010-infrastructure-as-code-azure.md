# 0010: Innstillingene som kode (OpenTofu), og Azure bare til kopi og tilstand

- **Status:** Foreslått (konsept: skal diskuteres før noe lages)
- **Dato:** 2026-12-19

## Bakgrunn

Mye av oppsettet er gjort for hånd i dashbordene og står bare som sjekklister i `docs/operations.md` og `SECURITY.md`:
domenene på Workerne, R2-bøttene, Turnstile, Access, rate limiting og tokenene i Cloudflare; rulesettet, miljøene,
Pages og Actions-innstillingene i GitHub; bøtta og nøklene i Backblaze. Katastrofeplanen sier at scenario 3 (ny
Cloudflare-konto) og 4 (nytt repo) tar «en halv dag, mest innstillinger», og ingen av dem er øvd. Redigeringsappen
(0009) og bildene i «Meld fra» legger til en D1-database, en Access-applikasjon, en bøtte, et domene og en GitHub-app.

Klubben har fått 2 000 USD i Azure-kreditt i året gjennom Microsofts program for ideelle organisasjoner. Eieren vil
vurdere om noe bør flyttes dit, og krever at alt som lages der, lages som kode.

Den samlede vurderingen står i [den tekniske gjennomgangen](../reviews/2026-12-teknisk-gjennomgang.md), del 3.1 og 4.

## Beslutning

1. **Innstillingene beskrives som kode i `infra/` med OpenTofu**, ett verktøy for alle leverandørene (`cloudflare`,
   `integrations/github`, `Backblaze/b2`, `azurerm`). Eksisterende ressurser tas over med `import`-blokker, uten å
   lages på nytt. Rekkefølge: GitHub (rulesett, miljøer, Pages), så Cloudflare (domener, bøtter, Turnstile, og alt nytt
   for redigeringsappen fra første dag), så Backblaze og Azure.
2. **Workerkoden publiseres fortsatt med Wrangler**, slik som i dag. OpenTofu styrer ressursene rundt, ikke koden.
   Verdiene til hemmelighetene settes fortsatt for hånd; OpenTofu og sjekkene kjenner bare navnene.
3. **`tofu plan` kjøres i hver PR som endrer `infra/`**, med lesetilgang. **`tofu apply` kjøres bare fra `main`**, i
   miljøet `infra` med påkrevd godkjenner. En ukentlig `tofu plan -detailed-exitcode` åpner en sak når noe er endret
   for hånd (samme mønster som `health.yml`).
4. **Azure brukes bare der det er bedre enn det vi har**: én lagringskonto med
   - containeren `tfstate` for tilstanden til OpenTofu, og
   - containeren `backup` med uforanderlighet (WORM) for en ekstra nattlig kopi ved siden av Backblaze B2,

   pluss et budsjett med e-postvarsel. GitHub Actions logger inn med **OIDC** (føderert legitimasjon per miljø), så det
   finnes ingen langlivet nøkkel til Azure. Anslått kostnad under 1–2 USD i måneden, også etter kreditten.
5. **Siden, datatjenesten, R2, redigeringsappen og Turnstile blir på Cloudflare.** Når gratisplanen ikke holder, er
   neste steg Workers Paid (5 USD i måneden), ikke en flytting. Kreditten i Azure kan ikke betale Cloudflare.

## Målarkitektur

```mermaid
flowchart LR
  subgraph gh["GitHub: hpgt-com/flying-sites"]
    repo["Repo<br/>stedsfiler, kode, infra/"]
    actions["Actions<br/>deploy, data-worker, editor,<br/>backup, restore-drill,<br/>infra plan / apply"]
  end

  subgraph cf["Cloudflare"]
    site["Worker flysteder<br/>statiske filer"]
    data["Worker data<br/>Durable Object + cron"]
    editor["Worker flysteder-editor<br/>D1 + Access"]
    r2[("R2 hpgt-data-archive")]
    r2img[("R2 hpgt-report-images")]
  end

  subgraph az["Azure: ressursgruppe hpgt-flysteder"]
    id["Entra-identitet<br/>føderert legitimasjon,<br/>ingen hemmelighet"]
    sa[("Lagringskonto<br/>backup: WORM<br/>tfstate: OpenTofu")]
    budget["Budsjettvarsel"]
  end

  b2[("Backblaze B2")]
  pilots["Pilotene"]
  editors["Redaktører og godkjennere"]

  repo --> actions
  actions -- "Wrangler-token per Worker" --> site & data & editor
  actions -- "OpenTofu (miljøet infra)" --> cf & gh
  actions -- "OIDC" --> id --> sa
  data --> r2 & r2img
  r2 -- "lesenøkkel, hver natt" --> actions
  actions -- "kopi" --> b2
  actions -- "kopi (OIDC)" --> sa
  sa & b2 -- "øvelse" --> actions
  editor -- "PR via GitHub-app" --> repo
  pilots --> site & data
  editors --> editor
```

### Azure-ressursene

| Ressurs | Innstillinger | Tilgang |
|---|---|---|
| Ressursgruppe `hpgt-flysteder` | Norge øst (eller Nord-Europa) | – |
| Lagringskonto | StorageV2, LRS, `allowSharedKeyAccess = false` (bare Entra), TLS 1.2, ingen offentlig blob, versjonering og myk sletting | – |
| Container `backup` | Uforanderlighet på versjonsnivå, tidsbasert oppbevaring 30 dager (ulåst i en prøveperiode, så låst; låsing kan ikke angres), Cool etter 30 dager | Miljøet `backup`: Storage Blob Data Contributor på bare containeren |
| Container `tfstate` | Privat, versjonering | Miljøet `infra`: Storage Blob Data Contributor på bare containeren |
| Entra-identitet | Føderert legitimasjon for `repo:hpgt-com/flying-sites:environment:backup` og `…:environment:infra` | `infra` også Contributor på ressursgruppen |
| Budsjett | Varsel på e-post ved 5 og 20 USD i måneden | – |

`client-id`, `tenant-id` og `subscription-id` er variabler i miljøene, ikke hemmeligheter. Jobbene som logger inn, får
`permissions: id-token: write`, ingen andre.

### Oppstart

Én gang, av en eier med `az login` lokalt: en liten oppstartsmodul i `infra/bootstrap/` lager ressursgruppen,
lagringskontoen og identiteten med lokal tilstand. Tilstanden flyttes så til `tfstate`, og alt videre går fra Actions.
Stegene skrives i `docs/operations.md` når modulen lages.

## Konsekvenser

- **Enklere:** gjenoppretting etter scenario 3 og 4 blir `tofu apply` mot en ny konto, og kan øves en gang i året.
  Endringer i oppsettet går gjennom PR som alt annet. Avvik fra koden oppdages. Kopien i Azure kan ikke slettes med en
  lekket nøkkel, og B2-nøkkelen som aldri utløper, kan fases ut etter tre måneder med begge.
- **Vanskeligere:** Cloudflare har ikke OIDC, så tokenet til OpenTofu trenger flere rettigheter enn dagens smale tokens
  (0005). Det holdes i miljøet `infra` med godkjenner, får bare ressurstypene som styres, og utløper. En leverandør til
  å holde oversikt over.
- **Følg med på:** kreditten fornyes hvert år og overføres ikke. Før den går ut: legg et betalingskort på abonnementet
  (kostnaden er under 25 USD i året), eller godta at kopien stopper og `backup.yml` åpner en sak.

## Alternativer som ble vurdert

- **Bicep** i stedet for OpenTofu: godt for Azure alene, men dekker ikke Cloudflare, GitHub og Backblaze, som er det
  meste av oppsettet.
- **Tilstanden i R2:** krever en langlivet S3-nøkkel og ligger i kontoen den skal gjenopprette.
- **Flytte siden til Static Web Apps eller datatjenesten til Functions:** mer drift, to skyer og ingen bedre kvalitet.
  Workers Paid gir mer CPU på samme plattform.
- **Application Insights og tilgjengelighetstester:** koster etter kreditten og kan få med personopplysninger. Bedre
  varsling fra Cloudflares Analytics API i `health.yml` (gjennomgangen 3.5) gir mer for mindre.
- **Entra External ID i stedet for Access:** kommer rundt grensen på 50 plasser, men flytter innlogging, økter og CSRF
  inn i vår kode. Vurderes hvis redaktørene og de andre HPGT-tjenestene nærmer seg 50.
- **Entra ID som innlogging i Access** for styret og godkjennerne, hvis klubben har en Microsoft 365-tenant: valgfritt
  og gratis, og kan legges til senere uten å endre noe her.
