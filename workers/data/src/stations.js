// Holfuy-stasjonene datatjenesten henter (sources/holfuy.js). id: stasjonens nummer hos Holfuy (i adressen
// holfuy.com/en/weather/<id>). name: navnet på nettstedet (Holfuys eget navn når det utelates). model: stasjonstypen
// (for eksempel "Holfuy 2.0"), når den er kjent, så målinger fra ulike stasjonstyper kan skilles. site: flystedet
// stasjonen hører til (mappenavnet under src/sites/), når den har et. near: flysteder nær nok, og på omtrent samme
// høyde, til at stasjonen sier noe om dem også ({ site, km }). Sidene deres viser den som en stasjon i nærheten, og
// hvor godt varselet traff der, regnes ut mot den. awayUntil: datoen (ÅÅÅÅ-MM-DD) en stasjon som er ute av drift av en kjent
// grunn, ventes tilbake. Til da åpnes ingen sak om den, og bare nuller fra den vises ikke. Målingene vises av seg selv
// når den er i gang igjen, og etter datoen gjelder de vanlige varslene, så feltet kan bli stående. API-nøkkelen er hemmeligheten HOLFUY_KEY i Cloudflare, aldri her.
//
// Klubbens nøkkel gir tilgang til HPGT Heia (490, på flystedet Heia) og Modellflystripa (820).
export const HOLFUY_STATIONS = [
  // Starten på Hinnstein (558 moh) er 1,3 km fra stasjonen (472 moh).
  // Lavt batteri i mørketiden: sender igjen når sola lader det.
  { id: 490, site: "heia", near: [{ site: "hinnstein", km: 1.3 }], awayUntil: "2027-03-01" },
  // Tatt ned for vinteren, men sender fortsatt 0 m/s.
  { id: 820, awayUntil: "2027-05-01" },
];

// METs stasjoner (sources/frost.js) finner MET selv innenfor området til flystedene, så de står ikke her. En
// MET-stasjon som hører til et flysted, kobles til det her, med METs nummer (SN…) og mappen til stedet, som `site`
// over. Da viser stedssiden den og bruker den i vurderingen av timen nå.
export const MET_STATION_SITES = {
  // «Sætertinden ved tjeldsundet», 1095 moh, omtrent 100 m fra starten (1089 moh). Måler én gang i timen.
  SN87772: "saetertinden",
};
// METs stasjoner som finnes i området, men som ikke skal vises (METs nummer, "SN…"), for eksempel en som ikke sier noe
// nyttig for flyging.
export const MET_EXCLUDE = [];

// Stasjonene lenger inn i Sverige, for et bilde av været på svensk side. De er langt fra startene og teller ikke i noen
// vurdering. Trafikverkets (sources/trafikverket.js) med nummeret derfra, i tillegg til dem kilden finner selv nær grensen.
export const TRAFIKVERKET_EXTRA = [
  "2533", // Nikkaluokta
  "2520", // Bergfors, langs E10 mellom Torneträsk og Kiruna
  "2580", // Kiruna
];
// SMHIs (sources/smhi.js) med nummeret, posisjonen og høyden derfra. SMHI har også stasjoner i Nikkaluokta og Kiruna, men
// Trafikverkets måler hvert tiende minutt.
export const SMHI_STATIONS = [
  { id: "188790", name: "Abisko", lat: 68.3538, lon: 18.8164, altitude: 392 },
  { id: "178970", name: "Tarfala", lat: 67.9124, lon: 18.6101, altitude: 1144 },
  { id: "177930", name: "Ritsem", lat: 67.7255, lon: 17.4668, altitude: 541 },
];

// Naturvårdsverkets fjellstasjoner (sources/naturvardsverket.js) med katalognavnet, posisjonen og høyden derfra. Den på
// Riksgränsfjället (Gátternjunni) er den eneste vindstasjonen oppe på fjellet der. Kebnetjåkka
// (Giebmecohkka) står ved Kebnekaise.
export const NATURVARDSVERKET_STATIONS = [
  { id: "riksgransen", name: "Riksgränsfjället", lat: 68.418167, lon: 18.10475, altitude: 909 },
  { id: "kebnekaise", name: "Kebnetjåkka", lat: 67.896667, lon: 18.549028, altitude: 1720 },
];

// Flystedene med egen stasjon, eller en i nærheten (near), for hvor godt varselet traff der (sources/verify.js):
// { site, source, station }, med nøkkelen til kilden som i lageret (measurements.js).
export function siteLinks() {
  return [
    ...HOLFUY_STATIONS.filter((s) => s.site).map((s) => ({ site: s.site, source: "holfuy", station: String(s.id) })),
    ...HOLFUY_STATIONS.flatMap((s) => (s.near ?? []).map((n) => ({ site: n.site, source: "holfuy", station: String(s.id) }))),
    ...Object.entries(MET_STATION_SITES).map(([station, site]) => ({ site, source: "met", station })),
  ];
}
