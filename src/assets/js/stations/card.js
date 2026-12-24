// Kortet for en stasjon.
import { isNum, make, text } from "./base.js";
import { TREND_MINUTES, ageText, altitudeText, change, character, dirText, isOld, otherText, signed, temperatureText, value } from "./data.js";
import { compass, launchDirs, launchText } from "./compass.js";
import { showsWind, stationLink } from "./rows.js";
import { chart } from "./chart.js";

// Vinden nå: kompasset og tallene slik de ble målt, «4,4 m/s» stort, så «kast 7,2 · min 2» og «SV 225°».
function windNow(item) {
  var w = item.wind || {};
  var box = make("div", "station-now__wind");
  var dirs = launchDirs(item.site);
  box.appendChild(compass(w.dir, dirs));
  var nums = make("div", "station-now__nums");
  nums.appendChild(make("strong", "station-now__speed", text("stations.speed", { speed: value(w.speed) })));
  var more = [];
  if (isNum(w.gust)) more.push(text("stations.gustValue", { gust: value(w.gust) }));
  if (isNum(w.min)) more.push(text("stations.minValue", { min: value(w.min) }));
  if (more.length) nums.appendChild(make("span", "station-now__more", more.join(" · ")));
  if (isNum(w.dir)) {
    var where = launchText(w.dir, dirs);
    nums.appendChild(make("span", "station-now__dir", text("stations.from", { dir: dirText(w.dir) }) + (where ? " · " + where : "")));
  }
  box.appendChild(nums);
  return box;
}

// Hvor målingen kommer fra: «Kilde: Holfuy, stasjon 490» eller «Kilde: MET Norge, stasjon SN84970», med kilden
// som lenke til stasjonen der når den har en side.
export function sourceLine(item) {
  var p = make("p", "station__source", text("stations.source", { source: "" }).trim() + " ");
  var a = stationLink(item);
  a.firstChild.textContent = item.source || "Holfuy";
  p.append(a, document.createTextNode(text("stations.stationId", { id: String(item.id) })));
  return p;
}

// En stasjon som et kort: navnet (til Holfuy) og hvor gammel målingen er, vinden nå med kompasset, resten,
// og grafen for de siste timene. En gammel måling viser bare alderen og grafen. På stedssiden (med «Målt nå
// på» foran navnet), og i popupen i kartet (uten grafen på små kart).
// sitePage: true på stedssiden («Målt nå på …»), eller avstanden i km for en stasjon i nærheten («Målt nå 1,3 km
// unna, på …»).
export function card(item, nowMs, tag, sitePage, noChart) {
  var old = isOld(item, nowMs);
  var el = make(tag, "station" + (old ? " station--old" : ""));
  var head = make("div", "station__head");
  var name = make("span", "station__title");
  if (sitePage) {
    var lead = isNum(sitePage) ? text("stations.nearNow", { km: value(sitePage), name: "" }) : text("stations.siteNow", { name: "" });
    name.appendChild(document.createTextNode(lead.trim() + " "));
  }
  name.appendChild(stationLink(item, "station__name"));
  head.append(name, make("span", "station__age", [altitudeText(item), ageText(item, nowMs)].filter(Boolean).join(" · ")));
  el.appendChild(head);
  if (showsWind(item, nowMs)) el.appendChild(windNow(item));
  if (!old && item.wind && isNum(item.wind.speed)) {
    // Trenden den siste halvtimen: «Siste 30 min: ▲ +0,8 · Jevn vind, øker».
    var ch = change(item, TREND_MINUTES), c = character(ch);
    if (ch && c && isNum(ch.speed)) {
      el.appendChild(make("p", "station__trend", text("stations.trendLine", {
        minutes: TREND_MINUTES, change: signed(ch.speed), character: text("stations.char_" + c.kind) + text("stations.trend_" + c.trend),
      })));
    }
  }
  var other = otherText(item);
  if (other && !old) el.appendChild(make("span", "station__other", other));
  var temps = temperatureText(item);
  if (temps && !old) el.appendChild(make("span", "station__other", temps));
  var graph = !noChart && chart(item);
  if (graph) el.appendChild(graph);
  el.appendChild(sourceLine(item));
  return el;
}
