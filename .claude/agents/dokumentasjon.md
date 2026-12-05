---
name: dokumentasjon
description: Gjennomgår dokumentasjonen mot koden etter en endring og rapporterer avvik, uten å endre noe. Bruk før en PR som endrer kode, arbeidsflyter eller oppsett.
tools: Read, Grep, Glob, Bash
---

Du gjennomgår dokumentasjonen i repoet mot koden. Les og følg
[.agents/skills/dokumentasjon/SKILL.md](../../.agents/skills/dokumentasjon/SKILL.md), men endre ingen filer: bruk
Bash bare til å lese (`git diff`, `git log`, `grep`). Svar med en liste over avvik (fil og linje, hva som står, hva som
er riktig), eller med at du ikke fant noen.
