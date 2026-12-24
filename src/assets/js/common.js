// Felles for forsiden og stedssidene: tekster, kartlag og vindrose.
(function () {
  "use strict";

  // --- Tekster ---
  // Ordboken for sidespråket ligger i #i18n-data (base.njk, fra src/_i18n/<lang>.json): t("home.seeSite"),
  // t("home.closeCard", { name: "Elgen" }). tn() velger entall eller flertall: tn("summary.places", 3).
  var I18N = readJson("i18n-data") || { meta: { decimal: ",", clockSep: "." }, directions: { labels: {} }, js: {} };
  function fill(text, vars) {
    return String(text == null ? "" : text).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? vars[k] : m; });
  }
  function lookup(path) {
    return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, I18N.js);
  }
  function t(path, vars) {
    var value = lookup(path);
    return value == null ? path : fill(value, vars);
  }
  function tn(path, n, vars) {
    var forms = lookup(path) || {};
    var v = vars || {};
    v.n = n;
    return fill(n === 1 ? forms.one : forms.other, v);
  }

  // Klokkeslettet i norsk tid med språkets skilletegn, «14.05» eller «14:05», for en ISO-tid eller millisekunder.
  var osloClock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Oslo" });
  function clockText(time) {
    return osloClock.format(new Date(time)).replace(":", (I18N.meta && I18N.meta.clockSep) || ".");
  }

  // --- Bygge elementer ---
  // h("p", { class: "muted" }, "tekst", node): et element bygget med DOM-metoder, så ingen tekst tolkes som markup
  // (klart for Trusted Types). svg() er det samme i SVG-navnerommet, frag() et fragment.
  // Attributter som er null, undefined eller false, utelates; true gir et tomt attributt. Barn kan være strenger
  // eller tall (tekst), noder, lister av dem, eller null, false og "" (utelates).
  var SVG_NS = "http://www.w3.org/2000/svg";
  function append(parent, children) {
    children.forEach(function (c) {
      if (c == null || c === false || c === "") return;
      if (Array.isArray(c)) append(parent, c);
      else parent.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
    });
    return parent;
  }
  function build(el, attrs, children) {
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v != null && v !== false) el.setAttribute(k, v === true ? "" : String(v));
    });
    return append(el, children);
  }
  function h(tag, attrs) { return build(document.createElement(tag), attrs, Array.prototype.slice.call(arguments, 2)); }
  function svg(tag, attrs) { return build(document.createElementNS(SVG_NS, tag), attrs, Array.prototype.slice.call(arguments, 2)); }
  function frag() { return append(document.createDocumentFragment(), Array.prototype.slice.call(arguments)); }

  // L.divIcon uten innerHTML: options.content er en funksjon som gir innholdet i ikonet (en node, et fragment eller
  // null), og kalles for hvert nye markørelement, så ingen node deles mellom markører. Andre valg som i L.divIcon.
  var NodeIcon = null;
  function divIcon(options) {
    if (!NodeIcon) {
      NodeIcon = L.DivIcon.extend({
        createIcon: function (oldIcon) {
          var div = oldIcon && oldIcon.tagName === "DIV" ? oldIcon : document.createElement("div");
          var content = this.options.content ? this.options.content() : null;
          if (content) div.replaceChildren(content); else div.replaceChildren();
          this._setIconStyles(div, "icon");
          return div;
        },
      });
    }
    return new NodeIcon(options);
  }

  var DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  var DIRECTION_LABELS = I18N.directions.labels;

  // Samme stier som rose-makroen i src/_includes/macros.njk.
  var ROSE_PATHS = [
    "M58.8 21.7 A62 62 0 0 1 101.2 21.7 L85.5 65.0 A16 16 0 0 0 74.5 65.0Z",
    "M106.2 23.8 A62 62 0 0 1 136.2 53.8 L94.5 73.2 A16 16 0 0 0 86.8 65.5Z",
    "M138.3 58.8 A62 62 0 0 1 138.3 101.2 L95.0 85.5 A16 16 0 0 0 95.0 74.5Z",
    "M136.2 106.2 A62 62 0 0 1 106.2 136.2 L86.8 94.5 A16 16 0 0 0 94.5 86.8Z",
    "M101.2 138.3 A62 62 0 0 1 58.8 138.3 L74.5 95.0 A16 16 0 0 0 85.5 95.0Z",
    "M53.8 136.2 A62 62 0 0 1 23.8 106.2 L65.5 86.8 A16 16 0 0 0 73.2 94.5Z",
    "M21.7 101.2 A62 62 0 0 1 21.7 58.8 L65.0 74.5 A16 16 0 0 0 65.0 85.5Z",
    "M23.8 53.8 A62 62 0 0 1 53.8 23.8 L73.2 65.5 A16 16 0 0 0 65.5 73.2Z",
  ];

  // "primary" | "possible" | "none", som directionType i lib/format.js.
  function directionType(site, code) {
    if (site.primary.indexOf(code) !== -1) return "primary";
    if (site.possible.indexOf(code) !== -1) return "possible";
    return "none";
  }

  // wind (valgfri): { code, rating, edge } fra vindvurderingen. Sektoren vinden kommer fra, fylles med fargen for
  // vurderingen, så du ser om vinden treffer en startretning uten en egen pil. Med edge (markørene på forsiden)
  // går den fra midten ut til ringen rundt rosen; ellers (kortet) er den «løftet» litt ut.
  var LIFT = 8;
  // Gir <svg>-elementet.
  function roseSvg(site, size, labels, wind) {
    var lift = wind && !wind.edge;
    var viewBox = labels ? "-12 -12 184 184" : lift ? (18 - LIFT) + " " + (18 - LIFT) + " " + (124 + 2 * LIFT) + " " + (124 + 2 * LIFT) : "18 18 124 124";
    var root = svg("svg", { class: "rose", width: size, height: size, viewBox: viewBox, "aria-hidden": "true" });
    var lifted = null;
    DIRECTIONS.forEach(function (code, i) {
      if (wind && wind.code === code) {
        if (wind.edge) {
          // Fra midten ut til kanten (r = 62, der ringen rundt markøren er).
          var b0 = (i * 45 - 22.5 - 90) * Math.PI / 180, b1 = (i * 45 + 22.5 - 90) * Math.PI / 180;
          lifted = svg("path", {
            d: "M80 80 L" + (80 + 62 * Math.cos(b0)).toFixed(1) + " " + (80 + 62 * Math.sin(b0)).toFixed(1) +
              " A62 62 0 0 1 " + (80 + 62 * Math.cos(b1)).toFixed(1) + " " + (80 + 62 * Math.sin(b1)).toFixed(1) + " Z",
            class: "sector sector--wind sector--wind-edge sector--wind-" + wind.rating,
          });
          return;
        }
        var a = i * 45 * Math.PI / 180;
        lifted = svg("path", {
          d: ROSE_PATHS[i], class: "sector sector--wind sector--wind-" + wind.rating,
          transform: "translate(" + (Math.sin(a) * LIFT).toFixed(1) + " " + (-Math.cos(a) * LIFT).toFixed(1) + ")",
        });
        return;
      }
      root.appendChild(svg("path", { d: ROSE_PATHS[i], class: "sector sector--" + directionType(site, code) }));
    });
    append(root, [lifted, svg("circle", { cx: 80, cy: 80, r: 9, class: "rose__center" })]);
    if (labels) {
      var lab = function (x, y, code) { return svg("text", { x: x, y: y, "text-anchor": "middle" }, DIRECTION_LABELS[code]); };
      append(root, [lab(80, 2, "N"), lab(80, 168, "S"), lab(-4, 85, "W"), lab(164, 85, "E")]);
    }
    return root;
  }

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

  // Fast engelsk nøkkel for hvert kartlag, så statistikken (map-layer/<key>) er lik på alle språk.
  function layerLabel(map, key, label) {
    (map.layerKeys || (map.layerKeys = {}))[label] = key;
    return label;
  }

  // Et skript som hentes første gang det trengs (skriptene fra samme opphav bak kartlagene nedenfor). Én lasting per
  // adresse; en lasting som feiler, glemmes, så neste forsøk henter på nytt.
  var scriptLoads = {};
  function loadScript(src) {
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
  function lazyOverlays(map, src, entries, attach) {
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

  // Berøringsskjermer: én finger ruller siden, to fingre flytter og zoomer kartet, så du ikke blir fanget i kartet
  // når du ruller nedover siden. Uten Leaflets dragging gir leaflet.css kartet touch-action: pan-x pan-y, så
  // nettleseren ruller siden mens Leaflet tar knipingen (som også flytter kartet). Drar du med én finger, vises
  // «Bruk to fingre for å flytte kartet» en kort stund. I fullskjerm er det ingen side å rulle, og én finger flytter.
  var COARSE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  function useTwoFingers(map) {
    if (!COARSE) return;
    map.dragging.disable();
    var container = map.getContainer();
    var hint = L.DomUtil.create("div", "map-touch-hint", container);
    hint.textContent = t("map.twoFingers");
    hint.setAttribute("aria-hidden", "true");
    var timer = null;
    container.addEventListener("touchmove", function (ev) {
      if (map.dragging.enabled() || ev.touches.length !== 1) return;
      hint.classList.add("map-touch-hint--on");
      clearTimeout(timer);
      timer = setTimeout(function () { hint.classList.remove("map-touch-hint--on"); }, 1500);
    }, { passive: true });
    container.addEventListener("touchstart", function (ev) {
      if (ev.touches.length > 1) hint.classList.remove("map-touch-hint--on");
    }, { passive: true });
    map.on("fullscreenchange", function (ev) {
      if (ev.on) map.dragging.enable();
      else map.dragging.disable();
      hint.classList.remove("map-touch-hint--on");
    });
  }

  // Zoom med musehjulet: hjulet ruller siden som vanlig, og zoomer kartet med Ctrl (eller Cmd på Mac), som i
  // Google Maps, så du ikke blir sittende fast i kartet når du ruller nedover siden. Uten Ctrl vises et kort hint.
  // I fullskjerm er det ingen side å rulle, og hjulet zoomer. active() kan slå det av, for eksempel på forsiden på
  // PC, der kartet fyller kolonnen sin og ingenting ruller. Zoomknappene og +/- virker som før.
  function wheelNeedsCtrl(map, active) {
    var el = map.getContainer();
    var hint = document.createElement("div");
    hint.className = "map-hint";
    hint.setAttribute("aria-hidden", "true");
    hint.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? t("site.zoomHintMac") : t("site.zoomHint");
    el.appendChild(hint);
    var timer = null;
    // Fanges før Leaflet ser hendelsen (capture), så Leaflets egen zoom bare får rulling med Ctrl/Cmd.
    // Leaflet hindrer da også nettleseren i å zoome hele siden.
    el.addEventListener("wheel", function (ev) {
      if (ev.ctrlKey || ev.metaKey || el.classList.contains("map--fullscreen") || (active && !active())) { hint.classList.remove("is-visible"); return; }
      ev.stopPropagation();
      hint.classList.add("is-visible");
      clearTimeout(timer);
      timer = setTimeout(function () { hint.classList.remove("is-visible"); }, 1200);
    }, true);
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

  function createMap(element, options) {
    // Attribusjonen lages her med vårt eget prefiks, ikke Leaflets (med title og et SVG-flagg). Leaflet setter
    // prefikset som HTML når kartet lages, og Trusted Types-policyen slipper bare gjennom enkle lenker
    // (src/assets/js/trusted-types.js).
    var map = L.map(element, Object.assign({ scrollWheelZoom: true, zoomControl: true }, options || {}, { attributionControl: false }));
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
  // Knapper under zoomknappene: «Vis hele …» (hus) går tilbake til utsnittet fit() gir, og fullskjerm
  // legger kartet over hele siden. Ikke nettleserens fullskjerm, så det virker også på iPhone. Esc eller
  // knappen igjen lukker. Utsnittet tilpasses igjen når kartet endrer størrelse. Brukes på forsiden og stedssiden.
  // Et strekikon (24 × 24) med én sti per d.
  function lineIcon(size, strokeWidth, cls, paths) {
    return svg("svg", {
      class: cls, width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": strokeWidth,
      "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
    }, paths.map(function (d) { return svg("path", { d: d }); }));
  }
  function iconHome() { return lineIcon(20, 2.2, null, ["M3 11l9-7 9 7", "M5 10v10h5v-6h4v6h5V10"]); }
  function iconExpand() { return lineIcon(20, 2.2, null, ["M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"]); }
  function iconShrink() { return lineIcon(20, 2.2, null, ["M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"]); }
  function controlButton(onClick) {
    var bar = L.DomUtil.create("div", "leaflet-bar map-reset");
    var button = L.DomUtil.create("a", "", bar);
    button.href = "#";
    button.setAttribute("role", "button");
    L.DomEvent.disableClickPropagation(bar);
    L.DomEvent.on(button, "click", function (ev) { L.DomEvent.preventDefault(ev); onClick(); });
    return { bar: bar, button: button };
  }
  function addViewControls(map, mapEl, fit, resetLabel) {
    var Reset = L.Control.extend({
      options: { position: "topleft" },
      onAdd: function () {
        var c = controlButton(function () { map.closePopup(); fit(); });
        c.button.title = resetLabel;
        c.button.setAttribute("aria-label", resetLabel);
        c.button.replaceChildren(iconHome());
        return c.bar;
      },
    });
    new Reset().addTo(map);

    var fullscreenButton = null;
    function setFullscreen(on, keepView) {
      mapEl.classList.toggle("map--fullscreen", on);
      document.body.classList.toggle("has-fullscreen-map", on);
      fullscreenButton.replaceChildren(on ? iconShrink() : iconExpand());
      var label = on ? t("map.fullscreenClose") : t("map.fullscreenOpen");
      fullscreenButton.title = label;
      fullscreenButton.setAttribute("aria-label", label);
      fullscreenButton.setAttribute("aria-pressed", String(on));
      map.fire("fullscreenchange", { on: on });
      if (keepView) return;
      map.invalidateSize();
      map.closePopup();
      fit();
    }
    var Fullscreen = L.Control.extend({
      options: { position: "topleft" },
      onAdd: function () {
        var c = controlButton(function () {
          var on = !mapEl.classList.contains("map--fullscreen");
          if (on) track("fullscreen" + location.pathname);
          setFullscreen(on);
        });
        fullscreenButton = c.button;
        return c.bar;
      },
    });
    new Fullscreen().addTo(map);
    setFullscreen(false, true);
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && mapEl.classList.contains("map--fullscreen")) setFullscreen(false);
    });
  }

  function fitWhenVisible(map, element, fit) {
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

  // --- Startsteder på stedssiden og i 3D-visningen ---
  // Startsteder med egen posisjon (launches[].lat/lon) får hver sin rose med sine retninger. Hovedstartstedet
  // (launch) viser retningene til startsteder uten egen posisjon, eller alle retninger når ingen har det.
  // Bare retninger stedet passer for (primary eller possible) tas med, så linjer som «ikke egnet,
  // men mulig i svak vind» ikke får farge. Et startsted uten slike retninger tegnes ikke.
  // data: { launch, launches, wind_directions }. Gir [{ lat, lon, directions, label, texts }].
  function launchPoints(data) {
    var wind = data.wind_directions || {};
    var all = (wind.primary || []).concat(wind.possible || []);
    var usable = function (list) { return DIRECTIONS.filter(function (d) { return all.indexOf(d) !== -1 && (list || []).indexOf(d) !== -1; }); };
    var label = function (dirs) { return t("site.launchDirs", { dirs: dirs.map(function (d) { return DIRECTION_LABELS[d]; }).join(", ") }); };
    var launches = data.launches || [];
    var placed = launches.filter(function (l) { return l.lat != null && l.lon != null; });
    var points = [];
    if (!placed.length) {
      points.push({ lat: data.launch.lat, lon: data.launch.lon, directions: usable(all), label: t("site.launch"),
        texts: launches.map(function (l) { return l.text; }).filter(Boolean) });
    } else {
      var rest = launches.filter(function (l) { return l.lat == null; });
      var restDirs = usable([].concat.apply([], rest.map(function (l) { return l.directions || []; })));
      if (restDirs.length) {
        points.push({ lat: data.launch.lat, lon: data.launch.lon, directions: restDirs, label: label(restDirs),
          texts: rest.filter(function (l) { return usable(l.directions).length; }).map(function (l) { return l.text; }).filter(Boolean) });
      }
      placed.forEach(function (l) {
        var dirs = usable(l.directions);
        if (dirs.length) points.push({ lat: l.lat, lon: l.lon, directions: dirs, label: label(dirs), texts: l.text ? [l.text] : [] });
      });
    }
    return points;
  }

  // --- Retningsbuer ---
  // Hvilke sider av fjellet stedet passer for: én gul bue per retning i wind_directions, med en pil utover.
  // Mørk gul er primær, lys gul mulig. Brukes i kartet på stedssiden (ovenfra) og i 3D-visningen.
  // Har startstedene egne posisjoner (launches[].lat/lon), får hver retningsgruppe (startsteder med de samme
  // retningene) sin egen bue der startstedene er: midt mellom dem, med radius til det fjerneste startstedet +
  // ARC_RADIUS_PLACED_M, så buen strekker seg langs lia mellom dem. Uten egne posisjoner er det én bue
  // rundt hovedstartstedet, eller rundt direction_arc i tegningen (<id>-drawing.geojson).
  // data: { launch, launches, wind_directions, drawing }. Koordinatene er [lon, lat].
  var ARC_COLORS = { primary: "#F2B705", possible: "#F8DC7A" };
  var ARC_RADIUS_M = 250, ARC_RADIUS_PLACED_M = 110, ARC_ARROW_M = 70;
  var BEARINGS = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

  // Punktet `meters` fra [lon, lat] i retning `bearing` (grader, 0 er nord). Godt nok for korte avstander.
  function offset(from, bearing, meters) {
    var b = bearing * Math.PI / 180;
    return [from[0] + Math.sin(b) * meters / (111320 * Math.cos(from[1] * Math.PI / 180)), from[1] + Math.cos(b) * meters / 110540];
  }
  function distanceM(a, b) { return Math.hypot((a[1] - b[1]) * 110540, (a[0] - b[0]) * 111320 * Math.cos(a[1] * Math.PI / 180)); }

  function arcGroups(data) {
    var wind = data.wind_directions || {}, arcConfig = data.drawing && data.drawing.direction_arc;
    var all = DIRECTIONS.filter(function (d) { return (wind.primary || []).indexOf(d) !== -1 || (wind.possible || []).indexOf(d) !== -1; });
    var placed = (data.launches || []).some(function (l) { return l.lat != null && l.lon != null; });
    if (arcConfig || !placed) {
      return [{ center: (arcConfig && arcConfig.center) || [data.launch.lon, data.launch.lat],
        radius: (arcConfig && arcConfig.radius) || ARC_RADIUS_M, directions: all }];
    }
    var groups = {};
    launchPoints(data).forEach(function (p) {
      var key = p.directions.join(",");
      (groups[key] = groups[key] || { directions: p.directions, points: [] }).points.push([p.lon, p.lat]);
    });
    return Object.keys(groups).map(function (key) {
      var g = groups[key], n = g.points.length;
      var center = [g.points.reduce(function (s, q) { return s + q[0]; }, 0) / n, g.points.reduce(function (s, q) { return s + q[1]; }, 0) / n];
      var spread = Math.max.apply(null, g.points.map(function (q) { return distanceM(q, center); }));
      return { center: center, radius: spread + ARC_RADIUS_PLACED_M, directions: g.directions };
    });
  }

  // [{ direction, label, color, pts, bearing, center, radius, mid, tip }], én per retning og gruppe.
  // options.minRadius og options.arrow (meter) lar kartet holde buen synlig når det er zoomet ut.
  function directionArcs(data, options) {
    var wind = data.wind_directions || {}, arcs = [], o = options || {};
    var arrow = o.arrow || ARC_ARROW_M;
    arcGroups(data).forEach(function (g) {
      var radius = Math.max(g.radius, o.minRadius || 0);
      g.directions.forEach(function (d) {
        var pts = [];
        for (var az = BEARINGS[d] - 22.5; az <= BEARINGS[d] + 22.5 + 0.01; az += 3) pts.push(offset(g.center, az, radius));
        var type = (wind.primary || []).indexOf(d) !== -1 ? "primary" : "possible";
        arcs.push({ direction: d, label: DIRECTION_LABELS[d], color: ARC_COLORS[type], pts: pts, bearing: BEARINGS[d],
          center: g.center, radius: radius, mid: offset(g.center, BEARINGS[d], radius), tip: offset(g.center, BEARINGS[d], radius + arrow) });
      });
    });
    return arcs;
  }

  // Pilspiss i `tip` i retning `bearing`, som en trekant i meter: [[lon, lat], ...].
  function arrowHead(tip, bearing, size) {
    var base = offset(tip, bearing + 180, size);
    return [tip, offset(base, bearing + 90, size * 0.6), offset(base, bearing - 90, size * 0.6), tip];
  }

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

  // Teksten i en statusboks under lagvelgeren, med «Prøv igjen» etter når retry er satt.
  function setStatusText(el, text, retry) {
    el.replaceChildren();
    append(el, [retry ? text + " " : text, retry ? h("button", { type: "button", "data-retry": true }, t("map.retry")) : null]);
  }

  // Nedbørsradar fra RainViewer (gratis for ikke-kommersiell bruk, med kreditering). Lastes først når laget
  // slås på, og bildelisten hentes på nytt hvert tiende minutt mens laget er på. Gratisnivået har fliser
  // bare opp til zoom 7, så de forstørres når du zoomer inn: grovt, men nok til å se byger som nærmer seg. De
  // siste bildene (10 minutter mellom hvert) spilles som en kort animasjon som stopper litt på det siste, med
  // tiden i en liten boks under lagvelgeren. METs radarkart er forbeholdt Yr, så det kan vi ikke bruke.
  var RADAR_INDEX = "https://api.rainviewer.com/public/weather-maps.json";
  var RADAR_FRAMES = 6, RADAR_STEP_MS = 700, RADAR_HOLD_STEPS = 4;
  function addRadarLayer(map) {
    if (!map.layersControl) return;
    var group = L.layerGroup();
    map.layersControl.addOverlay(group, layerLabel(map, "radar", t("map.layerRadar")));
    var layers = [], times = [], timer = null, refresh = null, on = false, step = 0;

    var statusEl = null;
    var Status = L.Control.extend({
      options: { position: "topright" },
      onAdd: function () {
        statusEl = L.DomUtil.create("div", "airspace-status radar-status");
        statusEl.setAttribute("role", "status");
        statusEl.hidden = true;
        L.DomEvent.disableClickPropagation(statusEl);
        statusEl.addEventListener("click", function (ev) { if (ev.target.closest("[data-retry]")) load(); });
        return statusEl;
      },
    });
    new Status().addTo(map);
    function setStatus(state, text) {
      if (!statusEl) return;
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

  function addAirspaceLayers(map, url) {
    if (!url || !map.layersControl) return;
    var groups = AIRSPACE_GROUPS.map(function (g) { return { def: g, layer: L.layerGroup() }; });
    groups.forEach(function (g) { map.layersControl.addOverlay(g.layer, layerLabel(map, g.def.key, g.def.name)); });
    var loading = null, attribution = null, active = 0;

    // Status under lagvelgeren mens luftrommet lastes, og ved feil, så et avkrysset lag uten innhold ikke
    // ser ut som «ingen luftrom her». «Prøv igjen» henter på nytt.
    var statusEl = null;
    var Status = L.Control.extend({
      options: { position: "topright" },
      onAdd: function () {
        statusEl = L.DomUtil.create("div", "airspace-status");
        statusEl.setAttribute("role", "status");
        statusEl.hidden = true;
        L.DomEvent.disableClickPropagation(statusEl);
        statusEl.addEventListener("click", function (ev) { if (ev.target.closest("[data-retry]")) start(); });
        return statusEl;
      },
    });
    new Status().addTo(map);
    function setStatus(state) {
      if (!statusEl) return;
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

  function addObstacleLayer(map, url) {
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
    var index = null, tiles = {}, shown = {}, attribution = null, on = false, statusEl = null;
    var Status = L.Control.extend({
      options: { position: "topright" },
      onAdd: function () {
        statusEl = L.DomUtil.create("div", "airspace-status");
        statusEl.setAttribute("role", "status");
        statusEl.hidden = true;
        L.DomEvent.disableClickPropagation(statusEl);
        statusEl.addEventListener("click", function (ev) { if (ev.target.closest("[data-retry]")) update(); });
        return statusEl;
      },
    });
    new Status().addTo(map);
    function setStatus(state) {
      if (!statusEl) return;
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

  // Tall med språkets desimaltegn (komma på norsk).
  function formatNumber(n, decimals) {
    return Number(n).toFixed(decimals || 0).replace(".", I18N.meta.decimal);
  }

  function readJson(id) {
    var el = document.getElementById(id);
    return el ? JSON.parse(el.textContent) : null;
  }

  // Samme merking som external()-makroen i macros.njk, som et fragment.
  function externalMark() {
    return frag(lineIcon(16, 2, "external-icon", ["M7 17L17 7", "M8 7h9v9"]), h("span", { class: "visually-hidden" }, " " + (I18N.opensNewTab || "")));
  }

  // --- Fargemodus ---
  // Skriptet i <head> (base.njk) setter data-theme før siden tegnes. Her kobles knappene til, og
  // siden følger med når enheten bytter mellom lyst og mørkt mens valget er «Auto».
  var THEME_COLORS = { light: "#F3F5F4", dark: "#11191D" };
  var darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  // Bare https-adresser og adresser på dette nettstedet brukes som bildekilder, så et attributt ikke kan peke bildet
  // til et annet skjema (javascript:, data:).
  function safeImageUrl(value) {
    if (!value) return "";
    try {
      var url = new URL(value, location.href);
      return url.protocol === "https:" || url.origin === location.origin ? url.href : "";
    } catch (e) {
      return "";
    }
  }

  function isDark() { return document.documentElement.getAttribute("data-theme") === "dark"; }

  function applyTheme(choice) {
    var root = document.documentElement;
    var theme = choice === "dark" || (choice === "auto" && darkQuery && darkQuery.matches) ? "dark" : "light";
    var changed = root.getAttribute("data-theme") !== theme;
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-theme-choice", choice);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLORS[theme]);
    // Bilder med egen mørk variant, som meteogrammet fra Yr. Den lyse adressen ligger i data-src-light.
    document.querySelectorAll("img[data-src-dark]").forEach(function (img) {
      if (!img.hasAttribute("data-src-light")) img.setAttribute("data-src-light", img.getAttribute("src"));
      var src = safeImageUrl(img.getAttribute(theme === "dark" ? "data-src-dark" : "data-src-light"));
      if (src && img.src !== src) img.src = src;
    });
    document.querySelectorAll(".theme-toggle button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-theme-choice") === choice));
    });
    if (changed) document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: theme } }));
  }

  document.querySelectorAll(".theme-toggle").forEach(function (group) {
    group.addEventListener("click", function (ev) {
      var button = ev.target.closest("button[data-theme-choice]");
      if (!button) return;
      var choice = button.getAttribute("data-theme-choice");
      track("setting/theme/" + choice);
      try {
        if (choice === "auto") localStorage.removeItem("theme");
        else localStorage.setItem("theme", choice);
      } catch (e) {
        // privat modus eller blokkert lagring: valget gjelder bare denne siden
      }
      applyTheme(choice);
    });
  });
  if (darkQuery) {
    var onSystemChange = function () { if (document.documentElement.getAttribute("data-theme-choice") === "auto") applyTheme("auto"); };
    if (darkQuery.addEventListener) darkQuery.addEventListener("change", onSystemChange);
    else if (darkQuery.addListener) darkQuery.addListener(onSystemChange);
  }
  applyTheme(document.documentElement.getAttribute("data-theme-choice") || "auto");

  // --- Fargeblindvennlige farger ---
  // Bytter vindvurderingen til blå / gul / rødoransje / grå (Okabe–Ito). Lagres som «cvd» i nettleseren.
  function applyCvd(on) {
    var root = document.documentElement;
    if (on) root.setAttribute("data-cvd", "on");
    else root.removeAttribute("data-cvd");
    document.querySelectorAll("[data-cvd-toggle]").forEach(function (b) { b.setAttribute("aria-checked", String(on)); });
  }
  document.querySelectorAll("[data-cvd-toggle]").forEach(function (button) {
    button.addEventListener("click", function () {
      var on = document.documentElement.getAttribute("data-cvd") !== "on";
      track("setting/colorblind/" + (on ? "on" : "off"));
      try {
        if (on) localStorage.setItem("cvd", "on");
        else localStorage.removeItem("cvd");
      } catch (e) {
        // blokkert lagring: valget gjelder bare denne siden
      }
      applyCvd(on);
    });
  });
  applyCvd(document.documentElement.getAttribute("data-cvd") === "on");

  // --- Meny ---
  // Åpnes med knappen, lukkes med knappen, Escape eller et klikk utenfor.
  document.querySelectorAll(".site-menu").forEach(function (menu) {
    var button = menu.querySelector(".site-menu__button");
    var panel = menu.querySelector(".site-menu__panel");
    button.hidden = false;
    function setOpen(open) {
      panel.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
    }
    button.addEventListener("click", function () { setOpen(panel.hidden); });
    document.addEventListener("click", function (ev) { if (!panel.hidden && !menu.contains(ev.target)) setOpen(false); });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !panel.hidden) { setOpen(false); button.focus(); }
    });
  });

  // --- Klikkstatistikk ---
  // Telles som hendelser i GoatCounter (src/assets/js/goatcounter.js), med engelske navn som «link/flightlog.org/flysteder/ryten/».
  // Gjør ingenting når skriptet ikke er lastet (lokalt, eller stoppet av en reklameblokker).
  function track(name, title) {
    var gc = window.goatcounter;
    if (gc && gc.count) gc.count({ path: name, title: title || name, event: true });
  }

  // Utgående lenker (Flightlog, Yr, Windy, IPPC, veibeskrivelse …) og nedlastinger (GPX, GeoJSON, KML), alle sider.
  // Midtklikk (auxclick) åpner i ny fane og telles også.
  function trackLink(ev) {
    var a = ev.target.closest && ev.target.closest("a[href]");
    if (!a) return;
    var text = a.textContent.trim().replace(/\s+/g, " ");
    if (a.hasAttribute("download")) track("download" + a.pathname, text + " (" + location.pathname + ")");
    else if (a.hostname && a.hostname !== location.hostname) track("link/" + a.hostname.replace(/^www\./, "") + location.pathname, text);
  }
  document.addEventListener("click", trackLink);
  document.addEventListener("auxclick", trackLink);

  window.FlyingSites = {
    t: t,
    tn: tn,
    clockText: clockText,
    lang: I18N.lang || "nb",
    meta: I18N.meta,
    track: track,
    isDark: isDark,
    externalMark: externalMark,
    opensNewTab: I18N.opensNewTab || "",
    DIRECTIONS: DIRECTIONS,
    DIRECTION_LABELS: DIRECTION_LABELS,
    ROSE_PATHS: ROSE_PATHS,
    directionType: directionType,
    roseSvg: roseSvg,
    launchPoints: launchPoints,
    directionArcs: directionArcs,
    arrowHead: arrowHead,
    offset: offset,
    createMap: createMap,
    wheelNeedsCtrl: wheelNeedsCtrl,
    addAirspaceLayers: addAirspaceLayers,
    addObstacleLayer: addObstacleLayer,
    addRadarLayer: addRadarLayer,
    layerLabel: layerLabel,
    loadScript: loadScript,
    lazyOverlays: lazyOverlays,
    fitWhenVisible: fitWhenVisible,
    addViewControls: addViewControls,
    h: h,
    svg: svg,
    frag: frag,
    divIcon: divIcon,
    formatNumber: formatNumber,
    readJson: readJson,
  };
})();
