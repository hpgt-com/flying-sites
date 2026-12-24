// Varselet og vurderingen av alle stedene på det valgte tidspunktet.
import { FS, H, W, rules, sites, state } from "./state.js";
import { stationMeasurement } from "./stations.js";
import { bounds } from "./map.js";
import { suggestButton } from "./filters.js";
import { timelineEl } from "./timeline.js";

var forecastStatusEl = document.getElementById("forecast-status");
export var dayShort = new Intl.DateTimeFormat(FS.lang === "nb" ? "nb-NO" : "en-GB", { weekday: "short", timeZone: "Europe/Oslo" });
// «nå», «kl. 17.00», «i morgen kl. 09.00» eller «søn. kl. 13.00», for prognosetimen ved index.
export function whenLabel(index) {
  return state.windSlot === "0" ? FS.t("home.whenNow") : H.whenLabel(state.forecast, index, Date.now());
}
// «i dag kl. 08:47», eller «16.10 kl. 23:47» for en annen dag.
function whenText(iso) { return H.whenText(iso, Date.now()); }
function fetchedText() { return whenText(state.forecast.fetched); }

// Gir true når prognosen akkurat har blitt for gammel, så den som kaller, kan tegne siden på nytt.
export function checkStale() {
  if (!state.forecast || state.stale || !W.isStale(state.forecast, rules, Date.now())) return false;
  state.stale = true;
  state.windSlot = "off";
  state.suggest = false;
  if (timelineEl) timelineEl.hidden = true;
  if (suggestButton) suggestButton.hidden = true;
  forecastStatusEl.replaceChildren(FS.h("strong", null, FS.t("wind.staleTitle")), " " + FS.t("wind.staleHome", { when: fetchedText() }));
  return true;
}

// Tekst under vindvelgeren: når prognosen ble hentet, og hvilket tidspunkt vurderingen gjelder.
function updateForecastStatus(index) {
  if (!state.forecast || state.stale) return;
  // METs egen oppdateringstid (modellkjøringen) når prognosen har den, i tillegg til når den ble hentet.
  var text = (Number.isFinite(Date.parse(state.forecast.updated))
    ? FS.t("wind.fetchedUpdated", { updated: whenText(state.forecast.updated), when: fetchedText() })
    : FS.t("wind.fetched", { when: fetchedText() })) + sunLine(index);
  if (state.windSlot === "off") forecastStatusEl.replaceChildren(text);
  else if (index < 0) forecastStatusEl.replaceChildren(FS.h("strong", null, FS.t("wind.notCovered")), " " + text);
  else forecastStatusEl.replaceChildren(FS.t("wind.showingWhen", { when: whenLabel(index) }) + (W.stepAt(state.forecast.times, index) > 3600000 ? " " + FS.t("home.coarse") : "") + " " + text);
}
// Soloppgang og solnedgang midt i hjemregionen, for dagen som vises (i dag når vind er av). Forskjellen
// mellom startstedene i regionen er noen få minutter.
function sunLine(index) {
  if (!bounds.length) return "";
  var lat = 0, lon = 0;
  bounds.forEach(function (b) { lat += b[0] / bounds.length; lon += b[1] / bounds.length; });
  var date = W.osloParts(index >= 0 ? Date.parse(state.forecast.times[index]) : Date.now()).date;
  return " " + W.sunText(date, lat, lon);
}

// Hovedgrunnen til at ingen steder passer, i én setning.
export function noneReason(sum) { return H.noneReason(sum, rules); }
export function windText(wind) { return H.windText(wind, rules, FS.DIRECTION_LABELS); }

// Vurdering for alle steder på det valgte tidspunktet: { id: { wind, rating, reasons } }, eller null når vind er av
// eller prognosen ikke dekker tidspunktet. Steder uten prognose (hentingen feilet) mangler i resultatet.
export function assessAll() {
  checkStale();
  if (!state.forecast || state.stale) return null;
  if (state.windSlot === "off") { updateForecastStatus(-1); return null; }
  var index = W.slotIndex(state.forecast.times, state.windSlot, Date.now());
  state.windIndex = index;
  updateForecastStatus(index);
  if (index < 0) return null;
  var result = {}, now = Date.now();
  sites.forEach(function (site) {
    var wind = W.windAt(state.forecast, site.id, index);
    if (!wind) return;
    // «Nå» for et sted med værstasjon: den ferske målingen teller som på stedssiden (wind.js rateNow), og vinden
    // som vises, er da den målte, merket «målt».
    var m = state.windSlot === "0" ? stationMeasurement(site.id, now) : null;
    // Timen nå vurderes for tidspunktet nå, de andre for hele timen i varselet (mørkt bare når hele timen er natt).
    var assessed = state.windSlot === "0" ? W.rateNow(site, wind, m && m.wind, rules, m && m.steady, now)
      : { result: W.rateAt(site, wind, rules, Date.parse(state.forecast.times[index]), W.stepAt(state.forecast.times, index)), basis: "forecast" };
    var rating = assessed.result;
    if (assessed.basis === "measured") wind = { dir: m.wind.dir, speed: m.wind.speed, gust: m.wind.gust, rain: wind.rain, measured: true };
    result[site.id] = { wind: wind, rating: rating.rating, reasons: rating.reasons, codes: rating.codes };
  });
  return result;
}

// Tidspunktet prognoselagene viser: timen valgt på tidslinjen, eller nå når vindvurderingen er av.
export function forecastTime() {
  return state.windIndex >= 0 && state.windSlot !== "off" && state.forecast && !state.stale ? Date.parse(state.forecast.times[state.windIndex]) : Date.now();
}
