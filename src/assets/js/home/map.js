// Kartet på forsiden: markørene, klyngene, lagene og utsnittet.
import { FS, MOBILE, RATINGS, W, WEAK, markers, sites } from "./state.js";
import { forecastTime } from "./forecast.js";
import { addStations } from "./stations.js";
import { select } from "./select.js";

// --- Kart ---
export var mapEl = document.getElementById("home-map");
export var map = FS.createMap(mapEl, { warmZoomOut: true });
FS.addAirspaceLayers(map, mapEl.getAttribute("data-airspace-url"));
FS.addObstacleLayer(map, mapEl.getAttribute("data-obstacles-url"));
FS.addRadarLayer(map);
addStations();
// På PC fyller kartet kolonnen sin og ingenting ruller, så hjulet zoomer. Ellers ruller hjulet siden,
// og Ctrl/Cmd + hjul zoomer (common.js).
FS.wheelNeedsCtrl(map, function () { return MOBILE.matches; });
// Krediteringen ligger under kartet, på én linje, så den ikke dekker det lille kartet på mobil eller tidslinjen.
var attributionEl = map.attributionControl.getContainer();
attributionEl.classList.add("map-attribution");
document.getElementById("home-map-wrap").appendChild(attributionEl);
// Kartet åpner over startstedene i hjemregionen (site.homeRegion), ikke over alle steder, så et sted langt
// unna ikke zoomer kartet ut. Steder utenfor er i listen og søket.
export var homeRegion = mapEl.getAttribute("data-home-region");
export var bounds = [];

// Pilen står på siden vinden kommer fra og peker inn mot startstedet, som vind som blåser inn i rosen.
// Demping og valg ligger i className, så de overlever når markøren tas ut av og inn i en klynge igjen.
// match: "match", "unknown" (nivå ikke satt), "nowind" (mangler prognose) eller "no", se matches().
// Rosen i markøren (46 px med ring, så den er lett å se): den samme rosen som på kortet og stedssiden. Med vind
// på fylles sektoren vinden kommer fra, med vurderingsfargen ut til ringen (roseSvg i common.js).
function markerRose(site, assessment) {
  return FS.roseSvg(site, 40, false, assessment ? { code: W.directionCode(assessment.wind.dir), rating: assessment.rating, edge: true } : null);
}
// Middelvind og kast under navnet, «5 (8) m/s», når det er zoomet nok inn til at navnene vises. Retningen er i rosen.
function markerWind(assessment) {
  if (!assessment) return null;
  var w = assessment.wind;
  return FS.h("span", { class: "rose-marker__wind" }, FS.t("wind.mapWind", { speed: Math.round(w.speed), gust: w.gust != null ? Math.round(w.gust) : "?" }));
}
export function markerIcon(site, assessment, match, selected) {
  var ring = assessment ? " rose-marker__ring--" + assessment.rating : "";
  return FS.divIcon({
    className: "rose-marker" + (match === "no" ? " rose-marker--dimmed" : WEAK[match] ? " rose-marker--unknown" : "") +
      (selected ? " rose-marker--selected" : ""),
    content: function () {
      return FS.frag(FS.h("span", { class: "rose-marker__ring" + ring }, markerRose(site, assessment)),
        FS.h("span", { class: "rose-marker__name" }, site.name, markerWind(assessment)));
    },
    iconSize: [46, 46],
    iconAnchor: [23, 23],
  });
}

// Startsteder som overlapper i kartet, slås sammen til en klynge med et antall.
// Antallet er steder som treffer filteret, eller steder uten nivå når ingen treffer helt.
// Med vind på får ringen fargen til den beste vurderingen blant dem som telles.
export var markerState = {}; // id: { match, rating, selected }, oppdateres i update()
function clusterIcon(cluster) {
  var children = cluster.getAllChildMarkers();
  var counts = { match: 0, unknown: 0, no: 0 }, best = { match: null, unknown: null }, selected = false;
  children.forEach(function (m) {
    var st = markerState[m.options.siteId] || { match: "match" };
    var group = WEAK[st.match] ? "unknown" : st.match;
    if (st.selected) selected = true;
    counts[group]++;
    if (group === "no" || !st.rating) return;
    if (!best[group] || RATINGS[st.rating].order < RATINGS[best[group]].order) best[group] = st.rating;
  });
  var shown = counts.match ? "match" : counts.unknown ? "unknown" : "no";
  var rating = best[shown];
  var ring = rating ? " rose-marker__ring--" + rating : "";
  return FS.divIcon({
    className: "rose-marker site-cluster" + (shown === "no" ? " rose-marker--dimmed" : shown === "unknown" ? " rose-marker--unknown" : "") +
      (selected ? " rose-marker--selected" : ""),
    label: FS.t("home.sites", { n: shown === "no" ? children.length : counts[shown] }) + (rating ? ": " + RATINGS[rating].label : ""),
    content: function () { return FS.h("span", { class: "rose-marker__ring site-cluster__ring" + ring }, shown === "no" ? children.length : counts[shown]); },
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}
export var cluster = L.markerClusterGroup({
  // Minst like stor som en stedsmarkør (46 px), så en markør og en klynge aldri overlapper uten å slås sammen (det
  // ga en klynge med bare en stripe å trykke på).
  maxClusterRadius: 48,
  showCoverageOnHover: false,
  spiderfyDistanceMultiplier: 1.6,
  iconCreateFunction: clusterIcon,
}).addTo(map);
// «Flysteder» som et lag, så kartet kan vise bare været. Det som hører til stedene (statusen, linjen om
// det valgte stedet, tidslinjen, kortet), skjules sammen med det.
map.layersControl.addOverlay(cluster, FS.layerLabel(map, "sites", FS.t("map.layerSites")));
var homeMapEl = mapEl.closest(".home__map");
map.on("overlayadd overlayremove", function (ev) {
  if (ev.layer === cluster && homeMapEl) homeMapEl.classList.toggle("home__map--no-sites", ev.type === "overlayremove");
});

sites.forEach(function (site) {
  var marker = L.marker([site.lat, site.lon], { icon: markerIcon(site, null, "match", false), title: site.name, alt: site.name, keyboard: true, riseOnHover: true, siteId: site.id });
  marker.bindTooltip(document.createTextNode(site.name), { direction: "top", offset: [0, -14] });
  marker.on("click", function () { FS.track("map/select/" + site.id, site.name); select(site.id, "map"); });
  cluster.addLayer(marker);
  markers[site.id] = marker;
  if (site.region === homeRegion) bounds.push([site.lat, site.lon]);
});
// Uten steder i hjemregionen dekker kartet alle steder.
if (!bounds.length) sites.forEach(function (site) { bounds.push([site.lat, site.lon]); });
// Stedsnavn under rosene når det er zoomet tett inn.
var NAMES_ZOOM = 11;
function toggleNames() { mapEl.classList.toggle("map--names", map.getZoom() >= NAMES_ZOOM); }
map.on("zoomend", toggleNames);

function fitAllSites() {
  if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], animate: false });
}

// --- Tilbake fra en stedsside: samme visning som før ---
// Posisjonen og zoomen i kartet, og tilstanden i adressen (filtre, tid, søk, valgt sted), tas vare på for
// økten (sessionStorage) og brukes igjen når besøkeren kommer tilbake fra en stedsside («‹ Alle flysteder», eller
// tilbakeknappen når nettleseren ikke beholdt siden): kartet og listen er da som de ble forlatt, ikke
// hjemregionen. Et nytt besøk, eller et fra et annet sted, starter som før.
var VIEW_KEY = "fs-home-view";
export function saveView() {
  try {
    var c = map.getCenter();
    sessionStorage.setItem(VIEW_KEY, JSON.stringify({ lat: c.lat, lng: c.lng, zoom: map.getZoom(), hash: location.hash }));
  } catch (e) { /* no view yet, or storage off */ }
}
function cameBackFromSite() {
  var nav = performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  if (nav && nav.type === "back_forward") return true;
  try {
    var ref = new URL(document.referrer);
    return ref.origin === location.origin && /\/(flysteder|sites)\/[^/]+\/?$/.test(ref.pathname);
  } catch (e) { return false; }
}
var restoredView = null;
if (cameBackFromSite()) {
  try { restoredView = JSON.parse(sessionStorage.getItem(VIEW_KEY)); } catch (e) { /* storage off */ }
  if (!restoredView || typeof restoredView.lat !== "number" || typeof restoredView.lng !== "number" || typeof restoredView.zoom !== "number") restoredView = null;
  else if (!location.hash && typeof restoredView.hash === "string" && restoredView.hash) history.replaceState(null, "", restoredView.hash);
}
map.on("moveend", saveView);
FS.fitWhenVisible(map, mapEl, function () {
  if (restoredView) map.setView([restoredView.lat, restoredView.lng], restoredView.zoom, { animate: false });
  else fitAllSites();
  releaseFirstMap();
});
// Det første kartbildet fra bygget (index.njk, lib/home-map.js) ligger under Leaflets fliser til de er lastet. Viser
// kartet noe annet (en tidligere visning, et annet zoomnivå), eller flyttes det først, tas bildet bort med en gang.
function releaseFirstMap() {
  var first = mapEl.querySelector(".first-map");
  if (!first) return;
  var remove = function () { first.remove(); };
  if (restoredView || map.getZoom() !== Number(first.getAttribute("data-zoom"))) { remove(); return; }
  map.once("movestart zoomstart baselayerchange", remove);
  // Flisene tones inn over 0,2 s.
  map.eachLayer(function (layer) { if (layer instanceof L.TileLayer) layer.once("load", function () { setTimeout(remove, 300); }); });
}
// «Vis flysteder i Harstad og Kvæfjord» og fullskjerm under zoomknappene, som på stedssiden.
FS.addViewControls(map, mapEl, fitAllSites, FS.t("home.showSitesIn", { region: homeRegion }));
// «Piloter i lufta» (live.js) og «Prognose» (forecast-layer.js): av til de slås på i lagvelgeren, og skriptene
// deres hentes først da (FS.lazyOverlays). Prognoselagene følger tidspunktet på tidslinjen (update()).
FS.lazyOverlays(map, mapEl.getAttribute("data-live-script"), [{ key: "live", label: FS.t("live.layer"), attribution: FS.t("live.credit") }], function (layers) {
  window.FlyingSitesLive.addMapLayer(map, mapEl.getAttribute("data-live-url"), layers.live);
});
export var forecastLayers = null;
// De fem lagene, som LAYERS i forecast-layer.js, med navnene sine i lagvelgeren.
var FORECAST_LAYERS = {
  thermal: FS.t("forecast.layer_thermal"), top: FS.t("forecast.layer_top"), wind: FS.t("forecast.layer_wind"),
  temp: FS.t("forecast.layer_temp"), cloud: FS.t("forecast.layer_cloud"),
};
FS.lazyOverlays(map, mapEl.getAttribute("data-forecast-script"), Object.keys(FORECAST_LAYERS).map(function (key) {
  return { key: "forecast-" + key, label: FORECAST_LAYERS[key], attribution: FS.t("forecast.credit") };
}), function (layers) {
  var existing = {};
  Object.keys(FORECAST_LAYERS).forEach(function (key) { existing[key] = layers["forecast-" + key]; });
  forecastLayers = window.FlyingSitesForecast.addMapLayers(map, { close: mapEl.getAttribute("data-grid-url"), wide: mapEl.getAttribute("data-grid-wide-url") }, existing);
  if (forecastLayers) forecastLayers.setTime(forecastTime());
});
