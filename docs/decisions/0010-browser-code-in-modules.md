# 0010: Nettleserkoden deles i moduler og settes sammen med esbuild

- **Status:** Vedtatt
- **Dato:** 2026-12-24

## Bakgrunn

Skriptene for siden var skrevet som én fil hver og kopiert uendret til siden. `common.js`, `stations.js` og `home.js`
hadde vokst til de tre største filene i koden, med mye som henger sammen på tvers. De var vanskelige å lese og endre,
og det meste kunne ikke testes uten en nettleser. Skriptene og CSS-en ble også sendt med alle kommentarene.

## Beslutning

De tre største skriptene deles i ES-moduler i mapper med samme navn (`src/assets/js/common/`, `stations/` og `home/`).
Bygget setter dem sammen til de samme filene som før med esbuild, og minifiserer skriptene og CSS-en
(`lib/scripts.js`). Sidene laster de samme skriptene, i samme rekkefølge. PR-sjekken har fått en nedre grense for
testdekning (`npm run test:coverage`).

## Konsekvenser

- **Enklere:** en del kan leses, endres og testes for seg. Skriptene på forsiden er 29 % mindre over nettet, og CSS-en
  32 %.
- **Vanskeligere:** det som kjører i nettleseren, er ikke lenger linje for linje det som står i repoet. Det blir én
  pakke til å holde oppdatert, men bare i bygget. Den samme pakken følger allerede med Wrangler.
- **Å følge med på:** testdekningen teller bare filer som en test laster. Modulene som bare tegner på siden, dekkes av
  `check:behaviour`. En modul skal ikke endre en verdi som en annen modul eier; felles verdier på forsiden ligger i
  `home/state.js`.

## Alternativer som ble vurdert

- **Modulene rett til nettleseren** (`<script type="module">`): ingen pakke, men over 40 små filer som hentes etter
  hverandre, og det er tregest på et dårlig mobilnett.
- **Fortsette med én fil per skript:** ingenting å bygge, men filene ville fortsatt å vokse.
- **Vite eller en annen større løsning:** gjør mye siden ikke trenger, ved siden av Eleventy.
