# AGENTS.md

Instruksjoner for kodeagenter og andre som jobber i repoet. Beskrivelsen av prosjektet står i [README.md](README.md),
og prinsippene og hvem som bestemmer hva i [CONTRIBUTING.md](CONTRIBUTING.md).

## Prosjektet

Flystedsguiden flysteder.hpgt.com: en statisk Eleventy-side på Cloudflare, med datatjenesten data.hpgt.com som
Cloudflare Worker i `workers/data/`. Arkitekturen står i [docs/architecture.md](docs/architecture.md), og drift og
fremgangsmåter i [docs/operations.md](docs/operations.md).

## Kommandoer

| Kommando | Når |
|---|---|
| `npm ci --ignore-scripts` | Etter kloning og etter endringer i låsefilen |
| `npm start` | Utviklingsserver |
| `npm test` | Etter endringer i koden |
| `npm run test:coverage` | Før hver pull request: testene med den nedre grensen for testdekning, som i PR-sjekken |
| `npm run lint` | Etter endringer i koden |
| `npm run build` | Før hver pull request |
| `npm run check:links`, `check:html`, `check:output` | Etter bygget |
| `npm run check:a11y`, `check:behaviour`, `check:budget`, `check:editor` | Etter bygget, med Playwright (`npx playwright install chromium`) |

## Regler

- Følg de felles retningslinjene i https://github.com/hpgt-com/guidelines.
- Alle endringer går via pull request med grønne sjekker. Ikke push til `main`.
- Oppdater dokumentasjonen i samme pull request som endringen.
- Ingen hemmeligheter, tokens eller private opplysninger i repoet. Repoet er offentlig.
- Flystedene ligger i `src/sites/<id>/`. Formatet står i [docs/site-files.md](docs/site-files.md), og ukjente
  nøkler stopper bygget. Reglene i `lib/site-rules.js` brukes også av redigeringsappen (`workers/editor`), så en
  endring i formatet gjelder begge.
- All fast tekst i maler og skript ligger i ordbøkene i `src/_i18n/`, med de samme nøklene i alle språk.
- Innstillinger i Cloudflare, GitHub og Backblaze som ikke er kode, beskrives i
  [docs/operations.md](docs/operations.md).

## Skills og agenter

Skillene er arbeidsbeskrivelser for oppgaver som går igjen. De ligger i `.agents/skills/<navn>/SKILL.md`, som Codex
og GitHub Copilot (også i VS Code) leser. Claude Code leser `.claude/skills/`, der hver skill bare er en henvisning med
samme navn og beskrivelse. Bruker du et verktøy uten støtte for skills, les filen når oppgaven passer.

| Skill | Når |
|---|---|
| [`vurder-oppgave`](.agents/skills/vurder-oppgave/SKILL.md) | Ny oppgave eller idé: vurder den fra flere perspektiver og gi én anbefaling før arbeidet begynner |
| [`flysted`](.agents/skills/flysted/SKILL.md) | Nytt flysted, eller endringer i innholdet om et flysted |
| [`sjekk-endring`](.agents/skills/sjekk-endring/SKILL.md) | Før en pull request: testene, sjekkene og PR-malen |
| [`dokumentasjon`](.agents/skills/dokumentasjon/SKILL.md) | Finn dokumentasjon som ikke stemmer med koden etter en endring |

Agenten `dokumentasjon` gjør den samme gjennomgangen uten å endre noe, i Claude Code (`.claude/agents/`) og Copilot
(`.github/agents/`). En ny skill legges i `.agents/skills/`, med en henvisning i `.claude/skills/` og en rad her.
`test/agent-skills.test.js` sjekker at de er i takt.
