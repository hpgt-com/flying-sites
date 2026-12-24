// Nedbørsradaren i kartet.
import { clockText, t } from "./text.js";
import { layerLabel, setStatusText, statusBox } from "./layers.js";

// Nedbørsradar fra RainViewer (gratis for ikke-kommersiell bruk, med kreditering). Lastes først når laget
// slås på, og bildelisten hentes på nytt hvert tiende minutt mens laget er på. Gratisnivået har fliser
// bare opp til zoom 7, så de forstørres når du zoomer inn: grovt, men nok til å se byger som nærmer seg. De
// siste bildene (10 minutter mellom hvert) spilles som en kort animasjon som stopper litt på det siste, med
// tiden i en liten boks under lagvelgeren. METs radarkart er forbeholdt Yr, så det kan vi ikke bruke.
var RADAR_INDEX = "https://api.rainviewer.com/public/weather-maps.json";
var RADAR_FRAMES = 6, RADAR_STEP_MS = 700, RADAR_HOLD_STEPS = 4;
export function addRadarLayer(map) {
  if (!map.layersControl) return;
  var group = L.layerGroup();
  map.layersControl.addOverlay(group, layerLabel(map, "radar", t("map.layerRadar")));
  var layers = [], times = [], timer = null, refresh = null, on = false, step = 0;

  var statusEl = statusBox(map, "airspace-status radar-status", function () { load(); });
  function setStatus(state, text) {
    statusEl.hidden = !state;
    statusEl.classList.toggle("airspace-status--error", state === "error");
    setStatusText(statusEl, state === "error" ? t("map.radarError") : text, state === "error");
  }

  function show(i) {
    layers.forEach(function (layer, j) { layer.setOpacity(j === i ? 0.7 : 0); });
    var clock = clockText(times[i] * 1000);
    setStatus("frame", t("map.radarTime", { time: clock }));
  }
  function play() {
    clearInterval(timer);
    step = 0;
    show(0);
    // Går gjennom bildene og blir stående på det siste noen steg før det starter på nytt.
    timer = setInterval(function () {
      step = (step + 1) % (layers.length + RADAR_HOLD_STEPS);
      show(Math.min(step, layers.length - 1));
    }, RADAR_STEP_MS);
  }
  function stop() {
    clearInterval(timer);
    clearInterval(refresh);
    timer = refresh = null;
    group.clearLayers();
    layers = [];
    setStatus(null);
  }
  function load() {
    if (!layers.length) setStatus("loading", t("map.radarLoading"));
    // Tidsavbrudd, så laget ikke blir stående på «Laster radar …» hvis RainViewer ikke svarer.
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timeout = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    fetch(RADAR_INDEX, ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
      clearTimeout(timeout);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (data) {
      var past = data && data.radar && Array.isArray(data.radar.past) ? data.radar.past.slice(-RADAR_FRAMES) : [];
      if (!on) return;
      if (!past.length || typeof data.host !== "string" || data.host.indexOf("https://") !== 0) throw new Error("ukjent format");
      group.clearLayers();
      times = past.map(function (f) { return f.time; });
      layers = past.map(function (f) {
        return L.tileLayer(data.host + f.path + "/256/{z}/{x}/{y}/2/1_1.png", {
          maxNativeZoom: 7, maxZoom: 18, opacity: 0, className: "radar-tiles", attribution: t("map.radarAttribution"),
        }).addTo(group);
      });
      play();
    }).catch(function () {
      if (on && !layers.length) setStatus("error");
    });
  }
  map.on("overlayadd", function (ev) {
    if (ev.layer !== group) return;
    on = true;
    load();
    refresh = setInterval(load, 10 * 60000);
  });
  map.on("overlayremove", function (ev) {
    if (ev.layer !== group) return;
    on = false;
    stop();
  });
}
