// Målingene uten DOM: alder, tekster, endring over tid og den ferske målingen som teller.
import { W, isNum, okNum, text } from "./base.js";
import { chartRows } from "./chart.js";

// En måling som er eldre enn dette, vises som gammel (stasjonen kan være nede), og ikke som vinden nå. Klubbens
// Holfuy-stasjoner sender hvert minutt eller annethvert; METs stasjoner stort sett én gang i timen, og Frost har dem
// noen minutter etter, så deres blir gamle først etter OLD_MINUTES_MET.
export var OLD_MINUTES = 30;
export var OLD_MINUTES_MET = 90;
// En gammel måling vises dempet med alderen, ikke som en strek, til den er SHOW_MINUTES gammel. Den teller aldri
// som vinden nå (vurderingen, endringen og trenden bruker bare ferske målinger, hasWind).
export var SHOW_MINUTES = 180;
// Trendlinjen på kortene (stedssiden, forsiden) går over så mange minutter; på værsiden kan du velge.
export var TREND_MINUTES = 30;

// Bare data i forventet form brukes: elementer med id, navn, og tall eller null der det skal være tall.
export function isStationsData(d) {
  if (!d || d.dataset !== "stations" || !Array.isArray(d.items)) return false;
  return d.items.every(function (i) {
    return i && (typeof i.id === "number" || typeof i.id === "string") && typeof i.name === "string" &&
      (i.time === null || (typeof i.time === "string" && Number.isFinite(Date.parse(i.time)))) &&
      (i.wind === null || (typeof i.wind === "object" && okNum(i.wind.dir) && okNum(i.wind.speed) && okNum(i.wind.gust) && (i.wind.min === undefined || okNum(i.wind.min)))) &&
      okNum(i.temperature) && ["humidity", "pressure", "rain", "altitude"].every(function (k) { return i[k] === undefined || okNum(i[k]); }) && okNum(i.lat) && okNum(i.lon) &&
      Array.isArray(i.history) && i.history.every(function (r) {
        return Array.isArray(r) && typeof r[0] === "string" && okNum(r[1]) && okNum(r[2]) && okNum(r[3]) && (r[4] === undefined || okNum(r[4])) && (r[5] === undefined || okNum(r[5]));
      });
  });
}

export function ageMinutes(item, now) {
  return item.time ? Math.max(0, Math.round((now - Date.parse(item.time)) / 60000)) : null;
}
function oldMinutes(item) { return isHolfuy(item) ? OLD_MINUTES : OLD_MINUTES_MET; }
export function isOld(item, now) {
  var age = ageMinutes(item, now);
  return age === null || age > oldMinutes(item);
}

// En verdi slik stasjonen sendte den, med desimaltegnet til siden: 4.4 → «4,4», 7 → «7». Ikke rundet av til hele
// tall, så siden viser det som ble målt.
export function value(v) {
  var FS = globalThis.FlyingSites;
  if (!isNum(v)) return "";
  return Number.isInteger(v) ? String(v) : FS.formatNumber(v, Math.min(2, (String(v).split(".")[1] || "").length));
}

// «SV 225°», retningen vinden kommer fra, som kompassretning og gradene slik de ble målt.
export function dirText(dir) {
  return isNum(dir) ? globalThis.FlyingSites.DIRECTION_LABELS[W().directionCode(dir)] + " " + Math.round(dir) + "°" : "";
}

// «SV 225°, 4,4 m/s, kast 7,2», med tallene slik de ble målt, eller null uten vind.
export function windText(item) {
  var w = item.wind;
  if (!w || !isNum(w.speed)) return null;
  var dir = dirText(w.dir);
  return (dir ? dir + ", " : "") + text("stations.speed", { speed: value(w.speed) }) + (isNum(w.gust) ? text("stations.gust", { gust: value(w.gust) }) : "");
}

// «Nå nettopp», «for 3 min siden» eller «for 1 t 10 min siden».
export function agoText(age) {
  if (age < 1) return text("stations.justNow");
  if (age < 60) return text("stations.minutesAgo", { n: age });
  return age % 60 ? text("stations.hoursMinutesAgo", { h: Math.floor(age / 60), n: age % 60 }) : text("stations.hoursAgo", { h: age / 60 });
}
// Alderen, eller «Gammel måling, kl. 13.05 (for 1 t 40 min siden)» når den er gammel.
export function ageText(item, now) {
  var age = ageMinutes(item, now);
  if (age === null) return text("stations.noData");
  if (age > oldMinutes(item)) return text("stations.old", { time: W().formatClock(Date.parse(item.time)), ago: agoText(age) });
  return agoText(age);
}

// Temperatur, fuktighet, trykk og regn (når det regner), de stasjonen har, som målt: «6,2 °C · 81 % · 1012,4 hPa».
export function otherText(item) {
  var parts = [];
  if (isNum(item.temperature)) parts.push(value(item.temperature) + " °C");
  if (isNum(item.humidity)) parts.push(value(item.humidity) + " %");
  if (isNum(item.pressure)) parts.push(value(item.pressure) + " hPa");
  if (isNum(item.rain) && item.rain > 0) parts.push(value(item.rain) + " mm");
  return parts.join(" · ");
}

// «460 moh», høyden over havet til stasjonen fra kilden, eller "" når den ikke sender den.
export function altitudeText(item) { return isNum(item.altitude) ? text("stations.masl", { m: Math.round(item.altitude) }) : ""; }

// Laveste og høyeste temperatur i historikken (de siste timene), { min, max, hours }, eller null når stasjonen ikke
// sender temperatur (rader uten en sjette verdi, fra før datatjenesten tok vare på den).
export function temperatureRange(item) {
  var rows = item.history.filter(function (r) { return isNum(r[5]); });
  if (rows.length < 2) return null;
  var temps = rows.map(function (r) { return r[5]; });
  return { min: Math.min.apply(null, temps), max: Math.max.apply(null, temps),
    hours: Math.max(1, Math.round((Date.parse(rows[rows.length - 1][0]) - Date.parse(rows[0][0])) / 3600000)) };
}

// «Siste 6 t: laveste 4,1 °C, høyeste 7 °C».
export function temperatureText(item) {
  var r = temperatureRange(item);
  return r ? text("stations.tempRange", { hours: r.hours, min: value(r.min), max: value(r.max) }) : "";
}

// Stasjonens egen side hos kilden: adressen datatjenesten gir (url), eller Holfuys for en Holfuy-stasjon
// fra før den ga en. null når kilden ikke har en side per stasjon (MET).
export function isHolfuy(item) { return !item.source || /holfuy/i.test(item.source); }

// Stasjonene på svensk side: Trafikverkets langs veien, SMHIs, og Naturvårdsverkets på fjellet.
export function isSwedish(item) { return ["Trafikverket", "SMHI", "Naturvårdsverket"].includes(item.source); }

// Klubbens stasjoner (Holfuy, der vi flyr) først, så METs (i området, ofte ved sjøen eller på en flyplass) og
// de svenske, hver i sin egen rekkefølge: { club: [...], met: [...], se: [...] }.
export function groups(items) {
  return { club: items.filter(isHolfuy), met: items.filter(function (i) { return !isHolfuy(i) && !isSwedish(i); }), se: items.filter(isSwedish) };
}
export function holfuyUrl(item) { return "https://holfuy.com/en/weather/" + encodeURIComponent(String(item.id)); }
export function stationUrl(item) {
  if (typeof item.url === "string" && /^https:\/\//.test(item.url)) return item.url;
  return isHolfuy(item) ? holfuyUrl(item) : null;
}

// --- Endring over en periode (værsiden) ---
// Hvordan vinden har endret seg de siste `minutes`: den siste målingen mot den som er nærmest så lenge før, og
// over målingene imellom det høyeste kastet og hvor langt kastene i snitt ligger over middelvinden.
// { speed, gust, dir (grader, korteste vei, + med klokka), spread, maxGust, minutes } med null for det som mangler,
// eller null uten to målinger i perioden.
export function change(item, minutes) {
  var rows = chartRows(item);
  if (rows.length < 2) return null;
  var last = rows[rows.length - 1], from = last[0] - minutes * 60000;
  var part = rows.filter(function (r) { return r[0] >= from - 2 * 60000; });
  if (part.length < 2) return null;
  var first = part[0];
  var diff = function (a, b) { return isNum(a) && isNum(b) ? Math.round((a - b) * 10) / 10 : null; };
  var turn = isNum(last[1]) && isNum(first[1]) ? ((last[1] - first[1] + 540) % 360) - 180 : null;
  var withGust = part.filter(function (r) { return isNum(r[3]); });
  return {
    minutes: minutes,
    speed: diff(last[2], first[2]),
    gust: diff(last[3], first[3]),
    dir: turn === null ? null : Math.round(turn),
    spread: withGust.length ? Math.round(withGust.reduce(function (t, r) { return t + r[3] - r[2]; }, 0) / withGust.length * 10) / 10 : null,
    maxGust: withGust.length ? Math.max.apply(null, withGust.map(function (r) { return r[3]; })) : null,
  };
}

// «▲ +0,8», «▼ −0,4» eller «● 0»: en endring med pil og fortegn, så den ikke vises med farge alene.
export function signed(v) {
  if (!isNum(v)) return "";
  if (v === 0) return "● 0";
  return (v > 0 ? "▲ +" : "▼ −") + value(Math.abs(v));
}

// Hvor jevn vinden er, ut fra hvor langt kastene i snitt ligger over middelvinden: "steady" under 2,5 m/s, "gusty"
// under 4, ellers "turbulent". Og om middelvinden øker eller avtar: "stable" innenfor ±0,5 m/s.
export function character(ch) {
  if (!ch || !isNum(ch.spread)) return null;
  return {
    kind: ch.spread < 2.5 ? "steady" : ch.spread < 4 ? "gusty" : "turbulent",
    trend: !isNum(ch.speed) || Math.abs(ch.speed) < 0.5 ? "stable" : ch.speed > 0 ? "rising" : "falling",
  };
}

// Prognosen for et flysted fra timen nå: { now: { dir, speed, gust }, next: [{ time, dir, speed, gust }] } for
// `hours` timer etter denne, og past: hva prognosen sa for timene før (når datatjenesten har dem).
// Null uten prognose for stedet.
export function forecastFrom(forecast, siteId, now, hours) {
  var Wn = W();
  if (!forecast || !siteId || !forecast.sites || !forecast.sites[siteId] || !Wn) return null;
  var i = Wn.slotIndex(forecast.times, "0", now);
  if (i < 0) return null;
  var at = function (k) { var w = Wn.windAt(forecast, siteId, k); return w ? { time: Date.parse(forecast.times[k]), dir: w.dir, speed: w.speed, gust: w.gust } : null; };
  var next = [];
  for (var k = i + 1; k < forecast.times.length && next.length < hours; k++) { var w = at(k); if (w) next.push(w); }
  // Prognosen slik den sto i timene før denne (past fra datatjenesten), i samme form.
  var start = Date.parse(forecast.times[i]);
  var past = ((forecast.past && forecast.past[siteId]) || []).filter(function (r) {
    return Array.isArray(r) && typeof r[0] === "string" && Date.parse(r[0]) < start && isNum(r[2]) && okNum(r[1]) && okNum(r[3]);
  }).map(function (r) { return { time: Date.parse(r[0]), dir: r[1], speed: r[2], gust: r[3] }; });
  return { now: at(i), next: next, past: past };
}

// Den siste målingen fra en stasjon til vurderingen av timen nå (wind.js rateNow), så lenge den er høyst FRESH_MINUTES
// gammel: { item, wind, steady, rising }, der steady betyr at vinden den siste halvtimen verken øker eller er byget,
// som en måling som er bedre enn prognosen, trenger for å telle. Null uten en fersk måling.
var FRESH_MINUTES = 15;
export function measurement(item, now) {
  if (!item || !item.wind || !isNum(item.wind.speed) || !isNum(item.wind.dir)) return null;
  var age = ageMinutes(item, now);
  if (age === null || age > FRESH_MINUTES) return null;
  var c = character(change(item, 30));
  return {
    item: item,
    wind: { dir: item.wind.dir, speed: item.wind.speed, gust: isNum(item.wind.gust) ? item.wind.gust : null },
    steady: !!c && c.kind !== "turbulent" && c.trend !== "rising",
    rising: !!c && c.trend === "rising",
  };
}
