// Værstasjonene på forsiden: kartlaget, radene i Vær-fanen og den ferske målingen på et sted.
import { rules, state } from "./state.js";
import { map } from "./map.js";
import { update } from "./update.js";

// Den ferske målingen fra værstasjonen på et sted (stations.js), eller null. stationData er siste svar fra
// datatjenesten, satt av addStations nedenfor.
var stationData = null;
export function stationMeasurement(siteId, now) {
  var ST = window.FlyingSitesStations;
  if (!ST || !stationData) return null;
  var item = stationData.items.filter(function (i) { return i.site === siteId; })[0];
  return item ? ST.measurement(item, now) : null;
}

// --- Værstasjoner (stations.js) ---
// Den målte vinden som kartlagene «Klubbens værstasjoner» og «METs værstasjoner», og de samme stasjonene som korte
// rader i Vær-fanen (endringen den siste halvtimen); grafene og resten er på værsiden, som hver rad lenker til.
export function addStations() {
  var ST = window.FlyingSitesStations;
  var stationsEl = document.getElementById("stations");
  var listEl2 = document.getElementById("station-list");
  if (!ST || !stationsEl) return;
  ST.useRules(rules);
  // Hver rad lenker til kortet for stasjonen på værsiden (lenken under listen gir adressen).
  var more = stationsEl.querySelector(".stations__more");
  var weatherUrl = more ? more.getAttribute("href") : "";
  var lastMeasured = null;
  ST.addMapLayer(map, stationsEl.getAttribute("data-url"), function (data, now) {
    stationData = data;
    // Stasjonene svarer hvert minutt, og update() tegner alle markørene, radene og klyngene på nytt, som er mye på
    // en telefon. Målingene går inn i vurderingen bare ved «Nå» (assessAll), så siden tegnes på nytt bare da,
    // og bare når en måling som teller, har endret seg (eller blitt gammel).
    var measured = state.windSlot === "0" ? JSON.stringify(data.items.filter(function (i) { return i.site; }).map(function (i) {
      var m = ST.measurement(i, now);
      return [i.site, m ? m.wind : null, m ? m.steady : null];
    })) : null;
    if (measured !== lastMeasured) { lastMeasured = measured; update(); }
    // Klubbens stasjoner som rader, i sin egen rekkefølge (Heia først); METs som en liten sammenbrettet tabell under.
    listEl2.replaceChildren.apply(listEl2, ST.groups(data.items).club.map(function (item) { return ST.row(item, now, 30, weatherUrl + "#" + ST.anchor(item), true); }));
    var oldMet = stationsEl.querySelector(".met-stations"), met = ST.metTable(data.items, now, oldMet && oldMet.open);
    if (oldMet) oldMet.remove();
    if (met) listEl2.after(met);
    stationsEl.hidden = !data.items.length;
  });
}
