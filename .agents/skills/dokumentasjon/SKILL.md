---
name: dokumentasjon
description: Finn dokumentasjon som ikke stemmer med koden etter en endring, i docs/, README.md, SECURITY.md, SPEC.md, AGENTS.md og kommentarene øverst i arbeidsflytene. Bruk før en PR som endrer kode, arbeidsflyter eller oppsett, eller når brukeren ber om en gjennomgang av dokumentasjonen.
---

# Dokumentasjonen mot koden

Regelen er at dokumentasjonen endres i samme PR som det den beskriver. Denne skillen finner det som er glemt.

## Fremgangsmåte

1. Finn hva som er endret: `git diff --name-only origin/main...HEAD` (og endringer som ikke er committet).
2. For hver endret fil, søk etter filnavnet, arbeidsflyten, skriptet, `npm run`-kommandoen, nøkkelen eller begrepet i
   dokumentasjonen: `README.md`, `AGENTS.md`, `SPEC.md`, `SECURITY.md`, `docs/**/*.md`, kommentarene øverst i
   `.github/workflows/*.yml` og skillene i `.agents/skills/`. Typiske steder:
   - arbeidsflyter: tabellen og diagrammene i `docs/architecture.md`, og `docs/operations.md`
   - stedsfiler og validering: `docs/site-files.md`
   - åpne data: `docs/open-data.md`
   - innstillinger i Cloudflare, GitHub og Backblaze: `docs/operations.md`
   - større valg: et beslutningsnotat i `docs/decisions/`, eller et tillegg i et eksisterende
3. Les avsnittene og sammenlign med koden. Se også etter tekst som var feil fra før, i de samme avsnittene.
4. Rapporter hvert avvik med fil og linje, hva som står, og hva som er riktig. Rett dem når oppgaven er å endre, ikke
   når du bare er bedt om en gjennomgang.

Dokumentasjonen er på norsk bokmål. Skriv kort og konkret, i samme stil som teksten rundt. Hemmeligheter skrives aldri
ned, bare hvor de ligger.
