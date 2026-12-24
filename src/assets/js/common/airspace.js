// Luftrommet i kartet.
import { t } from "./text.js";
import { h } from "./dom.js";
import { layerLabel, setStatusText, statusBox } from "./layers.js";

// --- Luftromslag ---
// Fire grupper som slås av og på i lagvelgeren på kartet, som i IPPC. Alle er av fra start, og
// luftrommet (fra openAIP, se scripts/update-airspace.mjs) lastes først når en gruppe slås på.
var AIRSPACE_GROUPS = [
  { key: "airspace-tma", name: t("map.airspaceTma"), types: ["TMA", "CTA"], color: "#2F6FB5", dash: null },
  { key: "airspace-ctr", name: t("map.airspaceCtr"), types: ["CTR", "MCTR", "ATZ", "TIZ"], color: "#C0392B", dash: null },
  { key: "airspace-military", name: t("map.airspaceMilitary"), types: ["MTA", "TRA", "TSA"], color: "#7B3FA0", dash: "6 4" },
  { key: "airspace-danger", name: t("map.airspaceDanger"), types: ["D", "R", "P"], color: "#C24A12", dash: "6 4" },
];

function formatLimit(l) {
  if (!l) return "";
  if (l.ref === "GND" && !l.value) return t("map.ground");
  if (l.unit === "FL") return "FL" + l.value;
  var text = l.value + (l.unit === "M" ? " m" : " ft");
  if (l.ref === "GND") return t("map.aboveGround", { text: text });
  return l.ref === "MSL" && l.unit === "FT" ? t("map.aboutMasl", { text: text, m: Math.round(l.value * 0.3048) }) : text;
}

function airspacePopup(p) {
  var rows = [[t("map.class"), p.class], [t("map.lower"), formatLimit(p.lower)], [t("map.upper"), formatLimit(p.upper)]]
    .filter(function (row) { return row[1]; })
    .map(function (row) { return h("tr", null, h("th", null, row[0]), h("td", null, row[1])); });
  return h("div", { class: "airspace-popup" }, h("strong", null, p.name), h("table", null, h("tbody", null, rows)),
    p.byNotam ? h("p", { class: "airspace-popup__notam" }, t("map.byNotam")) : null);
}

export function addAirspaceLayers(map, url) {
  if (!url || !map.layersControl) return;
  var groups = AIRSPACE_GROUPS.map(function (g) { return { def: g, layer: L.layerGroup() }; });
  groups.forEach(function (g) { map.layersControl.addOverlay(g.layer, layerLabel(map, g.def.key, g.def.name)); });
  var loading = null, attribution = null, active = 0;

  // Status under lagvelgeren mens luftrommet lastes, og ved feil, så et avkrysset lag uten innhold ikke
  // ser ut som «ingen luftrom her». «Prøv igjen» henter på nytt.
  var statusEl = statusBox(map, "airspace-status", function () { start(); });
  function setStatus(state) {
    statusEl.hidden = !state;
    statusEl.classList.toggle("airspace-status--error", state === "error");
    setStatusText(statusEl, state === "loading" ? t("map.airspaceLoading") : state === "error" ? t("map.airspaceError") : "", state === "error");
  }

  function load() {
    if (loading) return loading;
    loading = fetch(url).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (data) {
      if (!data || !Array.isArray(data.features)) throw new Error("ukjent format");
      attribution = t("map.airspaceAttribution", { date: (data.fetched || "").split("-").reverse().join(".") });
      data.features.forEach(function (f) {
        var g = groups.find(function (x) { return x.def.types.indexOf(f.properties.type) !== -1; });
        if (!g) return;
        // Gjennomsiktig fyll, så kartet synes gjennom der luftrom overlapper. Fyllet kan likevel
        // klikkes, og området lyser svakt opp når musen er over.
        L.geoJSON(f, {
          style: { color: g.def.color, weight: 2, opacity: 0.9, fillColor: g.def.color, fillOpacity: 0, dashArray: g.def.dash },
          onEachFeature: function (feature, layer) {
            layer.on("mouseover", function () { layer.setStyle({ fillOpacity: 0.12, weight: 3 }); });
            layer.on("mouseout", function () { layer.setStyle({ fillOpacity: 0, weight: 2 }); });
          },
        }).bindPopup(function () { return airspacePopup(f.properties); }).addTo(g.layer);
      });
    });
    return loading;
  }

  function start() {
    setStatus("loading");
    load().then(function () {
      setStatus(null);
      if (active && attribution) map.attributionControl.removeAttribution(attribution).addAttribution(attribution);
    }, function () {
      loading = null; // neste forsøk henter på nytt
      setStatus(active ? "error" : null);
    });
  }

  function isAirspace(layer) { return groups.some(function (g) { return g.layer === layer; }); }

  // Krediteringen vises mens minst ett luftromslag er på.
  map.on("overlayadd", function (ev) {
    if (!isAirspace(ev.layer)) return;
    active++;
    start();
  });
  map.on("overlayremove", function (ev) {
    if (!isAirspace(ev.layer)) return;
    active--;
    if (!active) setStatus(null);
    if (!active && attribution) map.attributionControl.removeAttribution(attribution);
  });
}
