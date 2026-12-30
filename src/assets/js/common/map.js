// Kartet: grunnkartene, størrelsen og det første utsnittet.
import { t } from "./text.js";
import { track } from "./track.js";
import { layerLabel } from "./layers.js";
import { useTwoFingers } from "./gestures.js";

// En flis i det nederste laget vises først når flisen over på samme sted er lastet. OpenTopoMap laster ofte raskere
// enn Kartverket, så uten dette blinker OpenTopoMap fram før Kartverket dekker det. Det nederste laget har
// maxNativeZoom 17, så på zoom 18 dekker én nedre flis fire fliser over.
function showUnderlayAfter(top, under) {
  var native = under.options.maxNativeZoom;
  var ready = {};
  function underKey(c) {
    var dz = Math.max(0, c.z - native);
    return (c.x >> dz) + ":" + (c.y >> dz) + ":" + (c.z - dz);
  }
  top.on("tileload tileerror", function (ev) {
    var key = underKey(ev.coords);
    ready[key] = true;
    var tile = under._tiles && under._tiles[key];
    if (tile) tile.el.style.visibility = "";
  });
  under.on("tileloadstart", function (ev) {
    if (!ready[under._tileCoordsToKey(ev.coords)]) ev.tile.style.visibility = "hidden";
  });
}

// Terrengskygge fra Kartverkets nasjonale høydemodell (hoydedata.no, åpne data), over grunnkartet. Viser
// fjellsidene og hvilken vei de vender. Tjenesten lager bilder for et utsnitt, ikke ferdige fliser, så hver
// flis hentes med sitt eget utsnitt i Web Mercator. Bare Norge, gjennomsiktig ellers. Av som standard.
var HILLSHADE_URL = "https://hoydedata.no/arcgis/rest/services/NHM_DTM_25833/ImageServer/exportImage";
function hillshadeLayer() {
  var Layer = L.TileLayer.extend({
    getTileUrl: function (coords) {
      var size = this.getTileSize();
      var nw = this._map.unproject(coords.scaleBy(size), coords.z);
      var se = this._map.unproject(coords.scaleBy(size).add(size), coords.z);
      var a = L.CRS.EPSG3857.project(nw), b = L.CRS.EPSG3857.project(se);
      return HILLSHADE_URL + "?bbox=" + [a.x, b.y, b.x, a.y].map(Math.round).join(",") +
        "&bboxSR=3857&imageSR=3857&size=" + size.x + "," + size.y + "&format=png&transparent=true" +
        "&renderingRule=" + encodeURIComponent('{"rasterFunction":"skyggerelieff"}') + "&f=image";
    },
  });
  return new Layer("", { minZoom: 8, maxZoom: 18, opacity: 0.4, className: "hillshade-tiles", attribution: t("map.hillshadeAttribution") });
}

// Å zoome ut venter på Kartverket: flisene for et vidt utsnitt er mest hav og utenfor Norge, og dem lager serveren
// på nytt for hver forespørsel (rundt et sekund hver), og ingenting vises før de kommer. På PC (presis peker,
// bredt vindu, ikke datasparing) hentes flisene for de neste WARM_LEVELS zoomnivåene ut i bakgrunnen,
// når de første flisene har vist seg og etter hver utzooming, så neste steg ut tegnes fra nettleserens buffer
// (og service workerens flislager). WARM_MAX fliser per sidevisning, noen få om gangen, aldri mens en zoom pågår.
var WARM_LEVELS = 2, WARM_MAX = 160, WARM_AT_ONCE = 4;
function warmZoomOut(map, layer) {
  if (!window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 900px)").matches) return;
  if (navigator.connection && navigator.connection.saveData) return;
  var seen = {}, count = 0, queue = [], busy = 0, timer = null;
  function next() {
    while (busy < WARM_AT_ONCE && queue.length) {
      var url = queue.shift();
      busy++;
      var img = new Image();
      img.onload = img.onerror = function () { busy--; next(); };
      img.src = url;
    }
  }
  function plan() {
    timer = null;
    if (!map.hasLayer(layer) || !layer._url) return;
    var zoom = map.getZoom(), size = map.getSize();
    for (var z = zoom - 1; z >= Math.max(zoom - WARM_LEVELS, map.getMinZoom(), 0); z--) {
      var center = map.project(map.getCenter(), z), tiles = Math.pow(2, z);
      var nw = center.subtract(size.divideBy(2)).divideBy(256).floor(), se = center.add(size.divideBy(2)).divideBy(256).ceil();
      for (var y = Math.max(0, nw.y); y < Math.min(tiles, se.y); y++) {
        for (var x = nw.x; x < se.x; x++) {
          var url = L.Util.template(layer._url, { z: z, x: ((x % tiles) + tiles) % tiles, y: y, s: "" });
          if (seen[url] || count >= WARM_MAX) continue;
          seen[url] = true;
          count++;
          queue.push(url);
        }
      }
    }
    next();
  }
  function schedule(delay) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(plan, delay);
  }
  layer.once("load", function () { schedule(1500); });
  var last = map.getZoom();
  map.on("zoomstart", function () { if (timer) { clearTimeout(timer); timer = null; } queue.length = 0; });
  map.on("zoomend", function () {
    var zoom = map.getZoom();
    if (zoom < last) schedule(400);
    last = zoom;
  });
}

export function createMap(element, options) {
  // Attribusjonen lages her med vårt eget prefiks, ikke Leaflets (med title og et SVG-flagg). Leaflet setter
  // prefikset som HTML når kartet lages, og Trusted Types-policyen slipper bare gjennom enkle lenker
  // (src/assets/js/trusted-types.js).
  var map = L.map(element, Object.assign({ scrollWheelZoom: true, zoomControl: true }, options || {}, { attributionControl: false }));
  // Leaflets egne tekster er på engelsk. En skjermleser leser dem opp.
  if (map.zoomControl) {
    [["_zoomInButton", "map.zoomIn"], ["_zoomOutButton", "map.zoomOut"]].forEach(function (b) {
      var button = map.zoomControl[b[0]];
      button.title = t(b[1]);
      button.setAttribute("aria-label", t(b[1]));
    });
  }
  map.on("popupopen", function (ev) {
    var close = ev.popup.getElement() && ev.popup.getElement().querySelector(".leaflet-popup-close-button");
    if (close) close.setAttribute("aria-label", t("map.closePopup"));
  });
  map.attributionControl = L.control.attribution({ prefix: '<a href="https://leafletjs.com">Leaflet</a>' }).addTo(map);
  var warm = options && options.warmZoomOut;
  if (warm) delete options.warmZoomOut;
  useTwoFingers(map);
  var kartverket = L.tileLayer("https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png", {
    maxZoom: 18,
    className: "base-tiles",
    attribution: '&copy; <a href="https://www.kartverket.no/">Kartverket</a>',
  });
  function openTopoLayer(zIndex) {
    return L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      maxNativeZoom: 17,
      maxZoom: 18,
      subdomains: "abc",
      className: "base-tiles",
      attribution: t("map.openTopoAttribution"),
      zIndex: zIndex,
    });
  }
  // Kartverkets fliser er gjennomsiktige utenfor Norge, så OpenTopoMap under fyller inn resten av verden. Det
  // legges til først når Kartverkets første fliser er lastet, så flisene (fra tregere servere) ikke tar plass fra
  // dem som betyr noe når siden åpnes; det blir liggende under dem (zIndex 0).
  function withUnderlay(top) {
    var under = openTopoLayer(0), group = L.layerGroup([top]);
    showUnderlayAfter(top, under);
    top.once("load", function () { group.addLayer(under); });
    return group;
  }
  var openTopo = openTopoLayer();
  var topo = withUnderlay(kartverket);
  if (warm) warmZoomOut(map, kartverket);
  // Satellittbilder fra Sentinel-2 cloudless (EOX), gratis for ikke-kommersiell bruk (CC BY-NC-SA 4.0) uten nøkkel.
  // 10 m oppløsning, så fliser finnes bare opp til zoom 14 og forstørres over det. Ikke invertert i mørkt tema.
  var satellite = L.tileLayer("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg", {
    maxNativeZoom: 14,
    maxZoom: 18,
    className: "photo-tiles",
    attribution: t("map.satelliteAttribution"),
  });
  // Kartverkets gråtonekart: roser, luftrom og vurderingsfarger synes bedre på grått. OpenTopoMap under, som for topo.
  var grayTiles = L.tileLayer("https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/default/webmercator/{z}/{y}/{x}.png", {
    maxZoom: 18,
    className: "base-tiles",
    attribution: '&copy; <a href="https://www.kartverket.no/">Kartverket</a>',
  });
  var gray = withUnderlay(grayTiles);
  topo.addTo(map);
  var baseLayers = {};
  baseLayers[layerLabel(map, "topo", t("map.layerTopo"))] = topo;
  baseLayers[layerLabel(map, "greyscale", t("map.layerGray"))] = gray;
  baseLayers[layerLabel(map, "opentopomap", t("map.layerOpenTopo"))] = openTopo;
  baseLayers[layerLabel(map, "satellite", t("map.layerSatellite"))] = satellite;
  map.layersControl = L.control.layers(baseLayers, null, { position: "topright" }).addTo(map);
  var toggle = map.layersControl.getContainer().querySelector(".leaflet-control-layers-toggle");
  if (toggle) toggle.title = t("map.layers");
  // Bare når noen velger et lag selv. Leaflet sender også baselayerchange når kartet lastes.
  map.layersControl.getContainer().addEventListener("change", function (ev) {
    if (!ev.target.checked) return;
    var label = ev.target.closest("label");
    track("map-layer/" + ((label && map.layerKeys[label.textContent.trim()]) || "unknown"));
  });
  // Termikk fra thermal.kk7.ch: statistikk fra loggede turer, ikke en prognose. Av som standard.
  // Flisene er i TMS-rekkefølge, og src må oppgi domenet vårt (vilkårene til thermal.kk7.ch).
  ["skyways_all_all", "thermals_all_all"].forEach(function (name, i) {
    var layer = L.tileLayer("https://thermal.kk7.ch/tiles/" + name + "/{z}/{x}/{y}.png?src=" + encodeURIComponent(location.hostname), {
      tms: true, maxNativeZoom: 13, maxZoom: 18, opacity: 0.7,
      attribution: t("map.thermalAttribution"),
    });
    map.layersControl.addOverlay(layer, i ? layerLabel(map, "thermals", t("map.layerThermals")) : layerLabel(map, "skyways", t("map.layerSkyways")));
  });
  map.layersControl.addOverlay(hillshadeLayer(), layerLabel(map, "hillshade", t("map.layerHillshade")));
  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
  return map;
}

// Leaflet må vite størrelsen på kartet før det zoomer til innholdet. Elementet kan ha null
// størrelse når skriptet kjører (skjult fane, oppsettet ikke ferdig), så vi venter på den første
// virkelige størrelsen og holder kartet oppdatert når den endres.
export function fitWhenVisible(map, element, fit) {
  var done = false, queued = false;
  // Det første utsnittet er det tilpassede når kartet allerede har en størrelse. Et midlertidig utsnitt først ville
  // fått Leaflet til å tegne markørene og hente fliser to ganger, og det koster tid på trege telefoner og nett.
  if (!element.clientWidth || !element.clientHeight) map.setView([68.8, 16.4], 9);
  function check() {
    queued = false;
    if (!element.clientWidth || !element.clientHeight) return;
    // moveend (som regner ut klyngene på nytt på forsiden) venter til størrelsen har satt seg.
    map.invalidateSize({ debounceMoveend: true });
    if (!done) { done = true; fit(); }
  }
  // Høyst én gang per bilde: kartet på forsiden endrer størrelse mens siden ruller på mobil, og eldre telefoner
  // henger etter hvis Leaflet tegner på nytt for hver endring.
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  }
  if ("ResizeObserver" in window) new ResizeObserver(queue).observe(element);
  else window.addEventListener("resize", queue);
  check();
}
