// Kraftlinjer og hindre i kartet.
import { formatNumber, lookup, t } from "./text.js";
import { h } from "./dom.js";
import { layerLabel, setStatusText, statusBox } from "./layers.js";

// --- Kraftlinjer og hindre ---
// Ett lag i lagvelgeren, av fra start: kraftlinjene og mastene deres fra NVE, og fra OpenStreetMap
// lavspentlinjene, heisene og mastene (scripts/update-obstacles.mjs, lib/obstacles.js). Lastes først når det slås
// på, og da bare flisene i utsnittet fra OBSTACLE_MIN_ZOOM (url er indeksen; flisene ligger ved siden av). Ikke
// komplett, og det sier krediteringen.
var OBSTACLE_MIN_ZOOM = 10;
var OBSTACLE_STYLE = {
  power: { color: "#9B1D73", weight: 3, opacity: 0.9 },
  minor: { color: "#9B1D73", weight: 2, opacity: 0.9, dashArray: "5 5" },
  aerialway: { color: "#1F2937", weight: 3, opacity: 0.9, dashArray: "12 4" },
};
var OBSTACLE_POINT = {
  pylon: { radius: 3, color: "#FFFFFF", weight: 1, fillColor: "#9B1D73", fillOpacity: 1 },
  mast: { radius: 5, color: "#FFFFFF", weight: 1.5, fillColor: "#1F2937", fillOpacity: 1 },
  wind: { radius: 6, color: "#FFFFFF", weight: 1.5, fillColor: "#0F766E", fillOpacity: 1 },
};
var OBSTACLE_SOURCES = { nve: "NVE (NLOD)", osm: "© OpenStreetMap (ODbL)" };

function obstaclePopup(p) {
  var title;
  if (p.kind === "power") title = p.kv ? t("map.obstacle.power", { kv: formatNumber(p.kv) }) : t("map.obstacle.powerNoKv");
  else if (p.kind === "aerialway") title = lookup("map.obstacle.lifts." + p.sub) || t("map.obstacle.aerialway");
  else title = t("map.obstacle." + p.kind);
  var lines = [p.name, p.owner, p.height ? t("map.obstacle.height", { m: formatNumber(p.height) }) : null,
    t("map.obstacle.source", { source: p.src === "osm" ? "OpenStreetMap" : "NVE" })];
  return h("div", { class: "airspace-popup" }, h("strong", null, title),
    lines.filter(Boolean).map(function (l) { return [h("br"), l]; }));
}

export function addObstacleLayer(map, url) {
  if (!url || !map.layersControl) return;
  var group = L.layerGroup();
  map.layersControl.addOverlay(group, layerLabel(map, "obstacles", t("map.layerObstacles")));
  // Punktene i en egen pane over linjene, så en mast kan klikkes der en linje går forbi den, også når
  // linjen kommer fra en flis som er lastet senere.
  map.createPane("obstaclePoints").style.zIndex = 450;
  var lines = L.geoJSON(null, {
    style: function (f) { return OBSTACLE_STYLE[f.properties.kind] || OBSTACLE_STYLE.power; },
    onEachFeature: function (f, layer) { layer.bindPopup(function () { return obstaclePopup(f.properties); }); },
  }).addTo(group);
  var points = L.geoJSON(null, {
    pointToLayer: function (f, latlng) { return L.circleMarker(latlng, Object.assign({ pane: "obstaclePoints" }, OBSTACLE_POINT[f.properties.kind] || OBSTACLE_POINT.mast)); },
    onEachFeature: function (f, layer) { layer.bindPopup(function () { return obstaclePopup(f.properties); }); },
  }).addTo(group);
  // Flisene som er bedt om (et promise hver, som droppes igjen hvis det feiler) og objektene som vises, etter id: en
  // linje over en flisekant er i begge flisene.
  var index = null, tiles = {}, shown = {}, attribution = null, on = false;
  var statusEl = statusBox(map, "airspace-status", function () { update(); });
  function setStatus(state) {
    statusEl.hidden = !state;
    statusEl.classList.toggle("airspace-status--error", state === "error");
    setStatusText(statusEl, state === "loading" ? t("map.obstaclesLoading") : state === "zoom" ? t("map.obstaclesZoom")
      : state === "error" ? t("map.obstaclesError") : "", state === "error");
  }
  function getJson(u) {
    return fetch(u).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }
  function loadIndex() {
    if (index) return index;
    index = getJson(url).then(function (data) {
      if (!data || !Array.isArray(data.tiles) || !data.tileLat || !data.tileLon) throw new Error("ukjent format");
      var sources = (data.sources || ["nve"]).map(function (s) { return OBSTACLE_SOURCES[s]; }).filter(Boolean).join(", ");
      attribution = t("map.obstaclesAttribution", { sources: sources, date: (data.fetched || "").split("-").reverse().join(".") });
      if (on) map.attributionControl.removeAttribution(attribution).addAttribution(attribution);
      return data;
    });
    index.catch(function () { index = null; });
    return index;
  }
  function loadTile(key) {
    if (tiles[key]) return tiles[key];
    tiles[key] = getJson(url.replace(/[^/]*$/, "tiles/" + key + ".geojson")).then(function (data) {
      if (!data || !Array.isArray(data.features)) throw new Error("ukjent format");
      var fresh = data.features.filter(function (f) { return !shown[f.id] && (shown[f.id] = true); });
      lines.addData(fresh.filter(function (f) { return f.geometry.type !== "Point"; }));
      points.addData(fresh.filter(function (f) { return f.geometry.type === "Point"; }));
    });
    tiles[key].catch(function () { delete tiles[key]; });
    return tiles[key];
  }
  // Flisene i utsnittet og litt rundt, med de samme navnene som tileKey() i lib/obstacles.js.
  function update() {
    if (!on) return;
    if (map.getZoom() < OBSTACLE_MIN_ZOOM) return setStatus("zoom");
    setStatus("loading");
    loadIndex().then(function (data) {
      var b = map.getBounds().pad(0.2), have = {}, wanted = [];
      data.tiles.forEach(function (k) { have[k] = true; });
      for (var r = Math.floor(b.getSouth() / data.tileLat); r <= Math.floor(b.getNorth() / data.tileLat); r++) {
        for (var c = Math.floor(b.getWest() / data.tileLon); c <= Math.floor(b.getEast() / data.tileLon); c++) {
          if (have[r + "_" + c]) wanted.push(loadTile(r + "_" + c));
        }
      }
      return Promise.all(wanted);
    }).then(function () {
      if (on && map.getZoom() >= OBSTACLE_MIN_ZOOM) setStatus(null);
    }, function () {
      setStatus(on ? "error" : null);
    });
  }
  map.on("moveend", update);
  map.on("overlayadd", function (ev) {
    if (ev.layer !== group) return;
    on = true;
    if (attribution) map.attributionControl.removeAttribution(attribution).addAttribution(attribution);
    update();
  });
  map.on("overlayremove", function (ev) {
    if (ev.layer !== group) return;
    on = false;
    setStatus(null);
    if (attribution) map.attributionControl.removeAttribution(attribution);
  });
}
