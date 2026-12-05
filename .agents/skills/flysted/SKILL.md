---
name: flysted
description: Legg til et nytt flysted eller endre et eksisterende i src/sites/<id>/ (stedsfil, engelsk tekst, gangrute, bilder, tegning). Bruk når en oppgave gjelder innholdet om et flysted, som start, landing, vind, farer, luftrom eller adkomst.
---

# Flysted

Formatet står i [docs/site-files.md](../../../docs/site-files.md), og fremgangsmåten for et nytt sted i
[docs/operations.md](../../../docs/operations.md#nytt-flysted). Les begge før du endrer noe. Et komplett eksempel er
`src/sites/elgen/index.md`. Valideringen er `lib/validation.js`: ukjente nøkler, ugyldige retninger, nivåer, kilder og
feil navngitte filer stopper bygget.

## Sikkerhet først

Innholdet brukes av piloter til å vurdere om de skal fly. Derfor:

- **Aldri gjett.** Et felt du ikke har en kilde for, skrives `null` (vises som «Ikke registrert ennå»). Det gjelder
  særlig vindretninger, `wind_limits`, nivå, høyder, farer og luftrom.
- **Hver opplysning har en kilde.** Bruk `source` med en av verdiene i `SOURCES` i `lib/validation.js`. Høyder og
  kommuner kommer fra Kartverket, ikke fra hukommelsen eller et kart du har sett.
- **Ikke sett `status: reviewed`** eller fyll inn `reviewed` selv. Det gjør en person som kjenner stedet.
- **Ikke endre vindgrenser** (`windRules.json`, `max_wind`, `soar_min_wind`), nivå eller farer uten en kilde fra
  brukeren. Er du usikker, spør.
- PR-malen spør om endringen berører vind, luftrom eller sikkerhet. Fyll ut hvem opplysningen kommer fra, og datoen.

## Fremgangsmåte

1. Nytt sted: lag `src/sites/<id>/` (små bokstaver, æ/ø/å som ae/o/a, bindestrek) og ta utgangspunkt i et lignende
   sted. Sett `status: draft`.
2. Hver opplysning hører hjemme ett sted: farer i `hazards`, adkomst i `access`, punkter og linjer i
   `<id>-drawing.geojson`. Teksten har en ingress på én eller to setninger, `## Start` og `## Landing`.
3. Gangruter er GPX uten tidsstempler og pulsdata. Bilder importeres med `npm run images` (fjerner GPS og metadata).
4. Endrer du `index.md`, oppdater `index.en.md` i samme endring (samme rekkefølge på listene, terminologien står i
   docs/site-files.md). Klarer du det ikke, si fra.
5. Kjør `npm run build`. Feilmeldingen sier hvilken fil og hvilket felt. Se så `/status/` i `npm start`: den viser
   hva som mangler.
6. Sjekk resten med skillen `sjekk-endring` før PR.
