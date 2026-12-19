# 0010: Azure som ekstra, uforanderlig sikkerhetskopi

- **Status:** Foreslått (konsept: skal diskuteres før noe lages)
- **Dato:** 2026-12-19

## Bakgrunn

Klubben har fått 2 000 USD i Azure-kreditt i året gjennom Microsofts program for ideelle organisasjoner. Eieren vil
vurdere om noe bør flyttes dit, og krever at alt som lages der, lages som kode.

Innstillingene som gjelder flere av klubbens repoer, er allerede kode: OpenTofu i `infra/` i det private repoet
hpgt-com/operations, med state kryptert i R2-bøtta `hpgt-tofu-state`, plan i pull request, apply fra `main` i miljøet
`cloudflare`, og en ukentlig avvikssjekk. Der ligger også `github.json` (regelsett, miljøer, hemmelighetenes navn),
`expiry.json` og `certificates.json`. flying-sites bruker det samme oppsettet som hpgt-web og competition (se «Hva
ligger i Git, og hva gjør ikke» i `docs/operations.md`). Azure trengs derfor ikke for IaC.

Det som gjenstår fra den [tekniske gjennomgangen](../reviews/2026-12-teknisk-gjennomgang.md) (3.8), er
sikkerhetskopien: nøkkelen til Backblaze B2 kan lese og skrive, utløper aldri, og bøtta har ikke Object Lock. En lekket
nøkkel kan i verste fall ødelegge kopien.

## Forslag

1. **Én lagringskonto i Azure** med containeren `backup`, uforanderlig (WORM) på versjonsnivå med tidsbasert
   oppbevaring, som en ekstra nattlig kopi ved siden av B2. GitHub Actions logger inn med **OIDC** (føderert
   legitimasjon for miljøet `backup`), så det finnes ingen langlivet nøkkel til Azure. Et budsjett med e-postvarsel ved
   5 og 20 USD i måneden.
2. **Som kode i hpgt-com/operations**, ved siden av `infra/hpgt.com/`: en mappe `infra/azure/` med provideren
   `azurerm`, state i den samme R2-bøtta (egen nøkkel), og samme flyt (plan, apply fra `main`, avvikssjekk). Én gang
   lager en eier en identitet for apply med `az login`, slik tokenene til Cloudflare lages for hånd i dag.
3. **Ingenting annet flyttes.** Siden, datatjenesten, R2, redigeringsappen og Turnstile blir på Cloudflare. Når
   gratisplanen ikke holder, er neste steg Workers Paid (5 USD i måneden). Kreditten i Azure kan ikke betale Cloudflare.

Anslått kostnad: under 1–2 USD i måneden, også etter at kreditten er brukt opp.

## Skisse

```mermaid
flowchart LR
  subgraph ops["hpgt-com/operations (privat)"]
    infra["infra/hpgt.com (Cloudflare-sonen)<br/>infra/azure (forslag)"]
    gjson["github.json, expiry.json,<br/>certificates.json"]
  end

  subgraph fs["hpgt-com/flying-sites"]
    actions["Actions: deploy, data-worker, editor,<br/>backup, restore-drill"]
  end

  subgraph cf["Cloudflare"]
    zone["Sonen hpgt.com<br/>DNS, brannmur, innstillinger"]
    workers["Workerne flysteder, data,<br/>flysteder-editor"]
    r2[("R2 hpgt-data-archive")]
    state[("R2 hpgt-tofu-state")]
  end

  subgraph az["Azure (forslag)"]
    id["Entra-identitet<br/>føderert legitimasjon"]
    sa[("Lagringskonto<br/>backup: WORM")]
    budget["Budsjettvarsel"]
  end

  b2[("Backblaze B2")]

  infra -- "OpenTofu" --> zone
  infra -. "OpenTofu (forslag)" .-> az
  infra --- state
  actions -- "Wrangler" --> workers
  workers --> r2
  r2 -- "lesenøkkel, hver natt" --> actions
  actions -- "kopi" --> b2
  actions -. "kopi (OIDC)" .-> id --> sa
```

## Konsekvenser

- **Bedre:** en kopi som ikke kan slettes med en lekket nøkkel, uten nøkkel å holde på. B2-nøkkelen kan fases ut etter
  tre måneder med begge, eller beholdes som en kopi hos en tredje leverandør.
- **Mer å holde oversikt over:** en leverandør til, og en identitet med rettigheter i Azure. Kreditten fornyes hvert år
  og overføres ikke. Før den går ut må et betalingskort legges inn (under 25 USD i året), eller kopien stopper og
  `backup.yml` åpner en sak.
- **Alternativ uten Azure:** Object Lock i en ny B2-bøtte med en nøkkel som utløper. Det gir det samme vernet med én
  leverandør mindre, men nøkkelen må fortsatt byttes for hånd.

## Alternativer som ble vurdert

- **Flytte siden til Static Web Apps eller datatjenesten til Functions:** mer drift, to skyer og ingen bedre kvalitet.
- **Application Insights og tilgjengelighetstester:** koster etter kreditten og kan få med personopplysninger. Bedre
  varsling fra Cloudflares Analytics API i `health.yml` (gjennomgangen 3.5) gir mer for mindre.
- **Entra External ID i stedet for Access:** kommer rundt grensen på 50 plasser, men flytter innlogging, økter og CSRF
  inn i vår kode. Vurderes hvis redaktørene og de andre HPGT-tjenestene nærmer seg 50.
- **Entra ID som innlogging i Access** for styret og godkjennerne, hvis klubben har en Microsoft 365-tenant: gratis, og
  kan legges til senere uten å endre noe her.
- **State for OpenTofu i Azure:** unødvendig, den ligger allerede kryptert i R2.
