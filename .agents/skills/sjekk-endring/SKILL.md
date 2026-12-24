---
name: sjekk-endring
description: Kjør testene og alle sjekkene i riktig rekkefølge før en pull request, og fyll ut PR-malen. Bruk før du lager eller oppdaterer en PR, eller når brukeren ber deg sjekke en endring.
---

# Sjekk en endring

Det samme som PR-sjekken (`.github/workflows/pr-check.yml`) kjører, så feil kommer lokalt og ikke i CI.

## Rekkefølge

```bash
npm ci --ignore-scripts      # bare etter kloning eller endringer i package-lock.json
npm run test:coverage        # testene, med den nedre grensen for testdekning
npm run lint
npm run build
npm run check:links
npm run check:html
npm run check:output
```

Med Playwright (Chromium må være installert, `npx playwright install chromium`; er den allerede installert, ikke
installer en ny):

```bash
npm run check:a11y
npm run check:behaviour
npm run check:budget
npm run check:editor
```

Endringer i `workers/data/` sjekkes også med en tørrkjøring av publiseringen, som i jobben `worker` i pr-check.yml:

```bash
node scripts/data-sites.mjs
cd workers/data && npm ci --ignore-scripts && npx wrangler deploy --dry-run --outdir /tmp/worker
```

Stopp ved første feil, rett den og kjør fra den sjekken igjen. Ikke slå av, hopp over eller svekk en test eller sjekk
for å få grønt, og ikke senk grensen for testdekning: skriv testen som mangler. Rapporter det som feilet, med utdataene.

## Før PR

- **Tekst:** ny fast tekst i maler og skript ligger i `src/_i18n/`, med samme nøkkel i alle språk (`test/i18n.test.js`
  sjekker det).
- **Dokumentasjon:** oppdatert i samme PR (se README.md, «Dokumentasjon»). Bruk skillen `dokumentasjon` hvis du er
  usikker på hva som er berørt.
- **Ingen hemmeligheter** eller private opplysninger. Repoet er offentlig.
- **PR-malen** `.github/PULL_REQUEST_TEMPLATE.md`: fyll ut overskriftene. «Berører vind, luftrom eller sikkerhet?» skal
  alltid besvares, og «Testet» lister hva du kjørte.
- Aldri push til `main`. Alt går via en gren og en pull request.
