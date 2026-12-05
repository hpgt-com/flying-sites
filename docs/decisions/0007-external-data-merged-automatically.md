# 0007: PR-ene med luftrom, kraftlinjer og hindre merges automatisk

- **Status:** Vedtatt
- **Dato:** 2026-12-05

## Bakgrunn
Etter [0003](0003-slow-data-cached-by-pr.md) kom endringene i luftrom (openAIP), kraftlinjer og hindre (NVE og
OpenStreetMap) som pull requests, så en person skulle se diffen før publisering. I praksis gjør ingen i klubben en
kvalitetssjekk av disse dataene: klubben har ingen annen kilde å sammenligne med, og PR-ene ble liggende eller merget
uten gjennomgang.

## Beslutning
PR-ene fra `airspace.yml` (fra 2.12.2026) og `obstacles.yml` (fra 5.12.2026) merges av seg selv når de påkrevde
sjekkene er grønne (`gh pr merge --auto --squash`, med GitHub-appens token, så publiseringen starter). Siden viser
dataene slik kildene har dem i dag. Mellomlagringen i repoet og PR-ene fra 0003 beholdes.

## Konsekvenser
- Endringene publiseres uten forsinkelse, og luftrommet kontrolleres hver måned uten at noen må gjøre noe.
- PR-sjekken stopper fortsatt ugyldige data og bygg som feiler, og historikken viser hva som endret seg når.
- En feil i kildene (et luftromsgulv, en kraftlinje som mangler) kommer på siden uten at en person har sett den.
  Ansvarsfraskrivelsen og henvisningen til IPPC som autoritativ kilde gjelder som før.

## Alternativer som ble vurdert
Fortsette med manuell gjennomgang (ble ikke gjort i praksis, og forsinket publiseringen), og publisere direkte til
`main` uten PR (ingen sjekker, og ingen historikk per henting).
