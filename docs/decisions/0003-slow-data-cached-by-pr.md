# 0003: Eksterne data som endres sjelden, mellomlagres i repoet og oppdateres med PR

- **Status:** Vedtatt
- **Dato:** 2026-10

## Bakgrunn
Luftrom, kraftlinjer, hindre og høyder endres sjelden, er trege å hente eller har bruksgrenser, og en feil endring
(et luftromsgulv, en kraftlinje som mangler) er en sikkerhetssak.

## Beslutning
Slike data hentes av månedlige arbeidsflyter (`airspace.yml`, `obstacles.yml`) eller i bygget for nye GPX-filer, og
committes til `src/_data/cache/`. Endringer kommer som pull requests fra GitHub-appen «HPGT Flying Sites», så en
person ser diffen før den publiseres.

**Endret desember 2026:** PR-ene for luftrom (2.12.2026) og kraftlinjer og hindre (5.12.2026) merges av seg selv når
PR-sjekken er grønn (`gh pr merge --auto`). openAIP, NVE og OpenStreetMap er kildene, og ingen i klubben har mulighet
til å kvalitetssikre dem, så en manuell gjennomgang ga bare forsinkelse. PR-ene beholdes, så sjekkene kjører og
historikken viser hva som endret seg når.

## Konsekvenser
- Byggene er raske og avhenger ikke av at openAIP, NVE eller Overpass er oppe.
- Historikken viser når noe endret seg. Endringene gjennomgås ikke av en person (se endringen over), men stoppes
  av PR-sjekken hvis bygget eller dataene er ugyldige.
- Dataene kan være opptil en måned gamle. IPPC er den autoritative kilden for luftrom.

## Alternativer som ble vurdert
Henting ved hvert bygg (tregt, sårbart, ikke gjennomgått), og henting i nettleseren (nøkler og bruksgrenser
eksponert).
