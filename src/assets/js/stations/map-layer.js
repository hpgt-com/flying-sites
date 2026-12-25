// Stasjonene som kartlag.
import { isNum, make, text } from "./base.js";
import { dirText, isHolfuy, isOld, isSwedish, value } from "./data.js";
import { position } from "./compass.js";
import { showsWind } from "./rows.js";
import { card } from "./card.js";
import { watch } from "./watch.js";

// Stasjonene som kartlaget «Værstasjoner» (på som standard): en kompasskive med en pil for hvor vinden blåser, og
// middelvinden og kastet slik de ble målt («4,4 (7,2)»), dempet når målingen er gammel. Et trykk viser kortet til
// stasjonen, med grafen når kartet er høyt nok. Brukes på forsidekartet og kartet på stedssiden. onData(data, now)
// kalles med hvert nye svar, til sidens eget bruk (listen i Vær-fanen).
// Stasjonene på et kart: klubbens, METs og de svenske i hvert sitt lag, som små runde markører med middelvinden (eller
// temperaturen, valgt med «Vind | Temp» på kartet) og et hakk i kanten som peker dit vinden blåser. Zoomet ut
// tynnes markører som ville overlappet: klubbens blir alltid stående, så METs med sterkest vind (thin()). Zoomet
// inn (LABEL_ZOOM) viser en etikett ved hver vind og kast slik de ble målt, eller temperaturen.
var THIN_ZOOM = 12, LABEL_ZOOM = 11, THIN_PX = 34, MODE_KEY = "fs-station-mode";
function readMode() { try { return localStorage.getItem(MODE_KEY) === "temp" ? "temp" : "wind"; } catch (e) { return "wind"; } }
function saveMode(m) { try { localStorage.setItem(MODE_KEY, m); } catch (e) { /* private window: not remembered */ } }

// Om markøren har et tall å vise: vinden, eller temperaturen når det er den som er valgt.
export function hasReading(item, now, mode) {
  return mode === "temp" ? (showsWind(item, now) || !isOld(item, now)) && isNum(item.temperature) : showsWind(item, now);
}

// Innholdet i markøren som et fragment, bare fra tall. mode: "wind" eller "temp".
export function markerContent(item, now, mode) {
  var w = item.wind || {};
  var hasW = hasReading(item, now, "wind"), hasT = hasReading(item, now, "temp");
  var out = document.createDocumentFragment(), label = make("span", "station-marker__label");
  if (!isHolfuy(item)) label.appendChild(make("span", "station-marker__tag", isSwedish(item) ? "SE" : "MET"));
  if (mode === "temp") {
    label.append(hasT ? value(item.temperature) + " °C" : "–");
    out.append(make("span", "station-marker__dial", hasT ? Math.round(item.temperature) + "°" : "–"), label);
    return out;
  }
  // Hakket: hele markøren dreid etter retningen, med hakket nederst (der en vind fra nord blåser).
  if (hasW && isNum(w.dir)) {
    var notch = out.appendChild(make("span", "station-marker__notch"));
    notch.setAttribute("data-dir", String(Math.round(w.dir)));
  }
  if (!hasW) label.append("–");
  else if (!isNum(w.gust)) label.append(value(w.speed));
  else label.append(value(w.speed) + " ", make("small", null, "(" + value(w.gust) + ")"));
  out.append(make("span", "station-marker__dial", hasW ? String(Math.round(w.speed)) : "–"), label);
  return out;
}
// Det en skjermleser får lest opp: navnet og det markøren viser («HPGT Heia: SV 225° 5 m/s, kast 7»).
export function markerLabel(item, now, mode) {
  var w = item.wind || {}, out = "";
  if (hasReading(item, now, mode)) {
    if (mode === "temp") out = value(item.temperature) + " °C";
    else out = [dirText(w.dir), text("stations.speed", { speed: value(w.speed) })].filter(Boolean).join(" ") +
      (isNum(w.gust) ? text("stations.gust", { gust: value(w.gust) }) : "");
  }
  return item.name + ": " + (out || text("stations.noData"));
}
function markerClass(item, now, mode) {
  var cold = mode === "temp" && !isOld(item, now) && isNum(item.temperature) && item.temperature <= 0;
  return "station-marker" + (isHolfuy(item) ? "" : " station-marker--met") + (isOld(item, now) ? " station-marker--old" : "") +
    (mode === "temp" ? " station-marker--temp" : "") + (cold ? " station-marker--cold" : "");
}
// Hvilke markører som skal vises på denne zoomen: alle fra THIN_ZOOM; under det grådig fra den viktigste, uten dem
// innenfor THIN_PX fra en som alt vises, og uten stasjoner som ikke har noe å vise (reads), så en strek ikke dekker
// flystedene. entries: [{ item, latlng }]; project: latlng → punkt. Gir et Set med entries.
export function thinned(entries, zoom, project, reads) {
  var keep = new Set();
  if (zoom >= THIN_ZOOM) { entries.forEach(function (e) { keep.add(e); }); return keep; }
  var speed = function (e) { return e.item.wind && isNum(e.item.wind.speed) ? e.item.wind.speed : -1; };
  var order = entries.filter(function (e) { return !reads || reads(e.item); }).sort(function (a, b) {
    return (isHolfuy(b.item) - isHolfuy(a.item)) || speed(b) - speed(a);
  });
  var shown = [];
  order.forEach(function (e) {
    var p = project(e.latlng);
    if (isHolfuy(e.item) || shown.every(function (q) { return Math.abs(q.x - p.x) > THIN_PX || Math.abs(q.y - p.y) > THIN_PX; })) {
      keep.add(e);
      shown.push(p);
    }
  });
  return keep;
}

export function addMapLayer(map, url, onData) {
  var L = globalThis.L, FS = globalThis.FlyingSites;
  if (!L || !url || !map.layersControl) return null;
  // Et lag per kilde, så METs stasjoner (i området, mest én gang i timen) og Trafikverkets (langs veien i Sverige) kan
  // slås av og ikke forveksles med klubbens. Lagene for dem legges til når den første stasjonen derfra kommer.
  var layer = L.layerGroup().addTo(map), areaLayers = {};
  map.layersControl.addOverlay(layer, FS.layerLabel(map, "stations", text("stations.layer")));
  function groupOf(item) {
    if (isHolfuy(item)) return layer;
    var key = isSwedish(item) ? "stations-se" : "stations-met";
    if (!areaLayers[key]) {
      areaLayers[key] = L.layerGroup().addTo(map);
      map.layersControl.addOverlay(areaLayers[key], FS.layerLabel(map, key, text(isSwedish(item) ? "stations.layerSe" : "stations.layerMet")));
    }
    return areaLayers[key];
  }
  var mode = readMode(), entries = [], lastNow = Date.now();
  // Dreiningen av hakket settes på elementet når markøren er på kartet, ikke i HTML-en: siden tillater ingen
  // innebygde stiler (CSP style-src 'self').
  function turnNotch(marker) {
    var el = marker.getElement(), notch = el && el.querySelector(".station-marker__notch");
    if (notch) notch.style.transform = "rotate(" + notch.getAttribute("data-dir") + "deg)";
  }
  // En stasjon som er plassert ved startstedet til stedet sitt (ingen egen posisjon), tegnes opp og til høyre for
  // punktet, så den ikke dekker markøren til selve startstedet.
  function icon(item, now, atLaunch) {
    var met = !isHolfuy(item), size = met ? 26 : 30;
    var shown = mode;
    return FS.divIcon({ className: markerClass(item, now, shown), label: markerLabel(item, now, shown), content: function () { return markerContent(item, now, shown); },
      iconSize: [size, size], iconAnchor: atLaunch ? [-12, size + 12] : [size / 2, size / 2], popupAnchor: atLaunch ? [12 + size / 2, -size - 12] : [0, -size / 2] });
  }
  function thin() {
    var keep = thinned(entries, map.getZoom(), function (ll) { return map.latLngToLayerPoint(ll); }, function (item) { return hasReading(item, lastNow, mode); });
    entries.forEach(function (e) {
      // Under startstedene når den ikke har noe å vise, og alltid for METs, så de aldri dekker dem.
      e.marker.setZIndexOffset(isHolfuy(e.item) && hasReading(e.item, lastNow, mode) ? 500 : -1000);
      var group = groupOf(e.item);
      if (keep.has(e)) { if (!group.hasLayer(e.marker)) group.addLayer(e.marker); }
      else if (group.hasLayer(e.marker)) group.removeLayer(e.marker);
    });
  }
  function labels() { map.getContainer().classList.toggle("map--station-labels", map.getZoom() >= LABEL_ZOOM); }
  map.on("zoomend", function () { thin(); labels(); });
  labels();

  // «Vind | Temp»: hva markørene viser. Legges til med de første dataene, huskes i denne nettleseren.
  var modeControl = null;
  function addModeControl() {
    var Ctl = L.Control.extend({ options: { position: "topright" }, onAdd: function () {
      var box = L.DomUtil.create("div", "leaflet-bar station-mode");
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", text("stations.modeLabel"));
      ["wind", "temp"].forEach(function (m) {
        var b = L.DomUtil.create("button", "station-mode__btn", box);
        b.type = "button";
        b.textContent = text("stations.mode_" + m);
        b.setAttribute("aria-pressed", String(mode === m));
        b.addEventListener("click", function () {
          mode = m;
          saveMode(m);
          box.querySelectorAll("button").forEach(function (x, k) { x.setAttribute("aria-pressed", String(["wind", "temp"][k] === m)); });
          entries.forEach(function (e) { e.marker.setIcon(icon(e.item, lastNow, e.atLaunch)); turnNotch(e.marker); });
          thin();
        });
      });
      L.DomEvent.disableClickPropagation(box);
      return box;
    } });
    modeControl = new Ctl().addTo(map);
  }

  watch(url, function (data) {
    var now = Date.now();
    lastNow = now;
    layer.clearLayers();
    Object.keys(areaLayers).forEach(function (k) { areaLayers[k].clearLayers(); });
    entries = [];
    data.items.forEach(function (item) {
      var at = position(item);
      if (!at) return;
      var box = card(item, now, "div", false, map.getSize().y < 600);
      box.classList.add("station-popup");
      var atLaunch = !(isNum(item.lat) && isNum(item.lon));
      var marker = L.marker(at, { icon: icon(item, now, atLaunch), keyboard: true, title: item.name })
        .bindPopup(box, { autoPanPaddingTopLeft: [60, 90], autoPanPaddingBottomRight: [20, 110] });
      marker.on("add", function () { turnNotch(marker); });
      entries.push({ item: item, latlng: L.latLng(at), marker: marker, atLaunch: atLaunch });
    });
    thin();
    if (!modeControl && entries.length) addModeControl();
    if (onData) onData(data, now);
  });
  return layer;
}
