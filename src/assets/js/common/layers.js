// Kartlagene i lagvelgeren: navnene i statistikken, skript som hentes ved behov, og statusboksen under lagvelgeren.
import { t } from "./text.js";
import { append, h } from "./dom.js";

// Fast engelsk nøkkel for hvert kartlag, så statistikken (map-layer/<key>) er lik på alle språk.
export function layerLabel(map, key, label) {
  (map.layerKeys || (map.layerKeys = {}))[label] = key;
  return label;
}

// Et skript som hentes første gang det trengs (skriptene fra samme opphav bak kartlagene nedenfor). Én lasting per
// adresse; en lasting som feiler, glemmes, så neste forsøk henter på nytt.
var scriptLoads = {};
export function loadScript(src) {
  if (!scriptLoads[src]) {
    scriptLoads[src] = new Promise(function (resolve, reject) {
      var el = document.createElement("script");
      el.src = globalThis.FSTrustedTypes.scriptURL(src);
      el.async = true;
      el.onload = function () { resolve(); };
      el.onerror = function () { delete scriptLoads[src]; el.remove(); reject(new Error("Could not load " + src)); };
      document.head.appendChild(el);
    });
  }
  return scriptLoads[src];
}

// Kartlag der skriptet (live.js, forecast-layer.js) hentes første gang ett av dem slås på, så sidene ikke laster
// det for de mange som aldri gjør det. Lagvelgeren får oppføringene med en gang, som tomme lag; når ett slås på,
// lastes skriptet, og attach(layers) kalles med de tomme lagene, med nøkler som i entries. Skriptet tar dem over
// og fyller dem fra da av. Kan ikke skriptet lastes (frakoblet), slås laget av igjen, og neste påslag prøver på
// nytt. entries: [{ key, label, attribution }].
export function lazyOverlays(map, src, entries, attach) {
  if (!map.layersControl || !src) return null;
  var layers = {};
  entries.forEach(function (e) {
    layers[e.key] = L.layerGroup([], { attribution: e.attribution });
    map.layersControl.addOverlay(layers[e.key], layerLabel(map, e.key, e.label));
  });
  var isOurs = function (layer) { return Object.keys(layers).some(function (k) { return layers[k] === layer; }); };
  var loading = false;
  function onAdd(ev) {
    if (loading || !isOurs(ev.layer)) return;
    loading = true;
    loadScript(src).then(function () {
      map.off("overlayadd", onAdd);
      attach(layers);
    }, function () {
      loading = false;
      Object.keys(layers).forEach(function (k) { if (map.hasLayer(layers[k])) map.removeLayer(layers[k]); });
    });
  }
  map.on("overlayadd", onAdd);
  return layers;
}

// Teksten i en statusboks under lagvelgeren, med «Prøv igjen» etter når retry er satt.
export function setStatusText(el, text, retry) {
  el.replaceChildren();
  append(el, [retry ? text + " " : text, retry ? h("button", { type: "button", "data-retry": true }, t("map.retry")) : null]);
}

// En statusboks under lagvelgeren, skjult til laget setter den. retry kjøres når «Prøv igjen» trykkes.
export function statusBox(map, className, retry) {
  var el = L.DomUtil.create("div", className);
  el.setAttribute("role", "status");
  el.hidden = true;
  L.DomEvent.disableClickPropagation(el);
  el.addEventListener("click", function (ev) { if (ev.target.closest("[data-retry]")) retry(); });
  var Status = L.Control.extend({ options: { position: "topright" }, onAdd: function () { return el; } });
  new Status().addTo(map);
  return el;
}
