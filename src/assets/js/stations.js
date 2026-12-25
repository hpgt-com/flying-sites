// Målt vind fra værstasjonene, fra datatjenesten (workers/data, /v1/stations.json): på forsidekartet som
// lagene «Klubbens værstasjoner», «METs værstasjoner» og «Svenske værstasjoner» (når kilden er på), som «Målt vind nå» i Vær-fanen, og på stedssiden for
// flystedet til stasjonen.
// Hentes på nytt hvert minutt mens siden er synlig. Sjekkene og tekstene er rene funksjoner, testet i
// test/stations.test.js; tegningen bruker bare DOM-metoder, så ingenting fra dataene leses som HTML.
// Lastes etter common.js og wind.js, og gjøres tilgjengelig som window.FlyingSitesStations.
import { make, useText } from "./stations/base.js";
import { OLD_MINUTES, OLD_MINUTES_MET, SHOW_MINUTES, ageMinutes, ageText, altitudeText, change, character, dirText, forecastFrom, groups, holfuyUrl, isHolfuy, isSwedish, isOld, isStationsData, measurement, otherText, signed, stationUrl, temperatureRange, temperatureText, value, windText } from "./stations/data.js";
import { compass, launchText, position, siteInfo } from "./stations/compass.js";
import { anchor, areaTables, assess, hasWind, ratingChip, row, showsWind, stationLink, useRules } from "./stations/rows.js";
import { chart, scale } from "./stations/chart.js";
import { card, sourceLine } from "./stations/card.js";
import { watch } from "./stations/watch.js";
import { addMapLayer, markerContent, markerLabel, thinned } from "./stations/map-layer.js";
import { loadVerification, nearOf, verifyBlock, verifyLines } from "./stations/verify.js";

// Stedssiden: stasjonen på dette flystedet (item.site), ellers en i nærheten (item.near), som et kort med
// navnet på stasjonen som lenke til Holfuy, og Holfuy-knappen blant værlenkene. Ingenting når stedet har ingen av dem.
// En stasjon i nærheten vises med stedets egen vindrose og hvor langt unna den er.
var siteEl = typeof document !== "undefined" && document.getElementById("station-now");
if (siteEl) {
  var linkEl = document.getElementById("station-link");
  watch(siteEl.getAttribute("data-url"), function (data) {
    var now = Date.now(), site = siteEl.getAttribute("data-site");
    var item = data.items.filter(function (i) { return i.site === site; })[0];
    var near = null;
    if (!item) {
      item = data.items.filter(function (i) { return nearOf(i, site); })[0];
      near = item ? nearOf(item, site) : null;
    }
    siteEl.hidden = !item;
    // «Holfuy»-knappen blant værlenkene, bare for en Holfuy-stasjon.
    if (linkEl) linkEl.hidden = !item || !isHolfuy(item);
    if (!item) return;
    if (linkEl && isHolfuy(item)) linkEl.href = stationUrl(item);
    siteEl.replaceChildren(near ? card(Object.assign({}, item, { site: site }), now, "div", near.km) : card(item, now, "div", true));
    // Hvor godt prognosen har truffet her, under kortet.
    loadVerification(siteEl.getAttribute("data-verify-url"), function (v) {
      var block = verifyBlock(v, site, near ? item.name : null);
      var old = siteEl.querySelector(".station-verify");
      if (old) old.remove();
      if (block) siteEl.appendChild(block);
    });
  });
}

globalThis.FlyingSitesStations = {
  OLD_MINUTES: OLD_MINUTES,
  OLD_MINUTES_MET: OLD_MINUTES_MET,
  SHOW_MINUTES: SHOW_MINUTES,
  thinned: thinned,
  markerContent: markerContent,
  markerLabel: markerLabel,
  groups: groups,
  areaTables: areaTables,
  verifyLines: verifyLines,
  verifyBlock: verifyBlock,
  nearOf: nearOf,
  loadVerification: loadVerification,
  isHolfuy: isHolfuy,
  isSwedish: isSwedish,
  isStationsData: isStationsData,
  ageMinutes: ageMinutes,
  isOld: isOld,
  showsWind: showsWind,
  windText: windText,
  ageText: ageText,
  otherText: otherText,
  holfuyUrl: holfuyUrl,
  stationUrl: stationUrl,
  stationLink: stationLink,
  value: value,
  dirText: dirText,
  scale: scale,
  compass: compass,
  measurement: measurement,
  useRules: useRules,
  hasWind: hasWind,
  anchor: anchor,
  assess: assess,
  ratingChip: ratingChip,
  row: row,
  altitudeText: altitudeText,
  temperatureRange: temperatureRange,
  temperatureText: temperatureText,
  change: change,
  signed: signed,
  character: character,
  forecastFrom: forecastFrom,
  siteInfo: siteInfo,
  sourceLine: sourceLine,
  position: position,
  addMapLayer: addMapLayer,
  launchText: launchText,
  card: card,
  chart: chart,
  make: make,
  watch: watch,
  useText: useText,
};
