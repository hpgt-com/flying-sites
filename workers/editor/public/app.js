// Redigeringsappen for flystedene (beslutning 0009). Ren JavaScript uten rammeverk, og all HTML bygges med DOM-metoder,
// aldri fra strenger (Trusted Types i _headers). Alt lagres som et forslag: Workeren (src/proposals.js) sjekker reglene
// og lager en pull request. Feltene følger docs/site-files.md; tekstene på engelsk følger lib/translations.js.
(function () {
  "use strict";

  var main = document.getElementById("main");
  var me = null, index = null, codes = null;
  var map = null;

  // --- Små hjelpere ---

  function h(tag, attrs) {
    var el = document.createElement(tag);
    for (var k in attrs || {}) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { add(el, c); });
    else el.append(child.nodeType ? child : String(child));
  }
  function api(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: "same-origin",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.status = r.status; d.okay = r.ok; return d; });
    });
  }
  function show() {
    if (map) { map.remove(); map = null; }
    onMainChange = null;
    main.replaceChildren();
    add(main, Array.prototype.slice.call(arguments));
    main.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }
  function status(el, kind, text, list) {
    el.replaceChildren(text, list && list.length ? h("ul", { class: "errors" }, list.map(function (e) { return h("li", null, e); })) : null);
    el.className = "status status--" + kind;
    el.hidden = false;
  }
  var isApprover = function () { return me && (me.role === "owner" || me.role === "approver"); };
  var ROLE = { owner: "eier", approver: "godkjenner", editor: "redaktør" };
  var DIR_NAMES = { N: "N", NE: "NØ", E: "Ø", SE: "SØ", S: "S", SW: "SV", W: "V", NW: "NV" };
  var round = function (n) { return Math.round(n * 1e5) / 1e5; };
  var num = function (v) { return v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); };
  var today = function () { return new Date().toISOString().slice(0, 10); };

  // Et felt koblet til obj[key]. type: text, textarea, md, number, select, checkbox.
  function field(label, obj, key, opt) {
    opt = opt || {};
    var type = opt.type || "text";
    var input;
    var set = function (v) {
      if (v === "" || v === null) { if (opt.keepEmpty) obj[key] = v === null ? null : ""; else delete obj[key]; }
      else obj[key] = v;
      if (opt.onchange) opt.onchange(v);
    };
    if (type === "select") {
      input = h("select", { onchange: function () { set(input.value === "" ? null : input.value); } },
        (opt.options || []).map(function (o) { return h("option", { value: o[0] }, o[1]); }));
      input.value = obj[key] == null ? "" : String(obj[key]);
    } else if (type === "checkbox") {
      input = h("input", { type: "checkbox", checked: !!obj[key], onchange: function () { set(input.checked ? true : opt.falseValue === undefined ? null : opt.falseValue); } });
      return h("label", { class: "field field--row" }, input, h("span", null, label));
    } else if (type === "textarea" || type === "md") {
      input = h("textarea", { class: type === "md" ? "md" : null, value: obj[key] == null ? "" : obj[key], oninput: function () { set(input.value); } });
    } else {
      input = h("input", { type: type, step: opt.step, min: opt.min, max: opt.max, list: opt.list, value: obj[key] == null ? "" : obj[key],
        oninput: function () { set(type === "number" ? num(input.value) : input.value); } });
    }
    if (opt.ref) opt.ref(input);
    // De engelske feltene skjules til man slår på «Vis engelsk» (klassen lang-en), så skjemaet blir halvparten så bredt.
    var isEn = opt.en || /engelsk/i.test(label);
    return h("label", { class: "field" + (isEn ? " lang-en" : "") }, h("span", null, label), input, opt.hint ? h("small", { class: "hint" }, opt.hint) : null);
  }

  // --- Oppstart og meny ---

  function nav() {
    var links = [h("a", { href: "#/" }, "Steder"), h("a", { href: "#/nytt" }, "Nytt sted")];
    if (me.role === "owner") links.push(h("a", { href: "#/personer" }, "Personer"), h("a", { href: "#/logg" }, "Logg"));
    links.push(h("a", { href: "/cdn-cgi/access/logout" }, "Logg ut"));
    document.getElementById("nav").replaceChildren.apply(document.getElementById("nav"), links);
    document.getElementById("who").textContent = me.email + " · " + ROLE[me.role] + (me.regions.length ? " (" + me.regions.join(", ") + ")" : "");
  }

  // Ulagrede endringer i skjemaet: spør før man går fra dem (en annen side i appen, eller å lukke fanen).
  var dirty = function () { return false; };
  // Skjemaet som er åpent, får vite om alle endringer i det (én lytter på main, så de ikke hoper seg opp).
  var onMainChange = null;
  ["input", "change", "click"].forEach(function (t) { main.addEventListener(t, function () { if (onMainChange) onMainChange(); }); });
  var lastHash = location.hash;
  window.addEventListener("beforeunload", function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });
  function onHash() {
    if (dirty() && !window.confirm("Du har endringer som ikke er sendt. Vil du gå fra dem?")) { history.replaceState(null, "", lastHash || "#/"); return; }
    dirty = function () { return false; };
    lastHash = location.hash;
    route();
  }

  function route() {
    var hash = location.hash.replace(/^#/, "") || "/";
    var m;
    if (hash === "/") return home();
    if (hash === "/nytt") return editSite(null);
    if ((m = /^\/sted\/([a-z0-9-]+)$/.exec(hash))) return editSite(m[1]);
    if (hash === "/personer" && me.role === "owner") return people();
    if (hash === "/logg" && me.role === "owner") return log();
    show(h("p", null, "Fant ikke siden. ", h("a", { href: "#/" }, "Til listen")));
  }

  Promise.all([api("GET", "/api/me"), fetch("sites.json").then(function (r) { return r.json(); })]).then(function (r) {
    if (!r[0].okay) { show(h("h1", null, "Ingen tilgang"), h("p", null, r[0].error || "Prøv igjen senere.")); return; }
    me = r[0]; index = r[1]; codes = index.codes;
    nav();
    if (!me.github) main.before(h("p", { class: "main status status--info" }, "Koblingen til GitHub er ikke satt opp ennå, så forslag kan ikke sendes."));
    window.addEventListener("hashchange", onHash);
    route();
  }).catch(function () { show(h("h1", null, "Appen kunne ikke starte"), h("p", null, "Last siden på nytt.")); });

  // --- Listen ---

  function home() {
    var q = h("input", { type: "search", placeholder: "Søk på navn, region eller kommune", "aria-label": "Søk" });
    var list = h("ul", { class: "sites" });
    var draw = function () {
      var s = q.value.trim().toLowerCase();
      list.replaceChildren.apply(list, index.sites.filter(function (x) {
        return !s || (x.name + " " + x.region + " " + x.municipality + " " + x.id).toLowerCase().indexOf(s) >= 0;
      }).map(function (x) {
        return h("li", null, h("a", { class: "site-row", href: "#/sted/" + x.id },
          h("span", { class: "site-row__name" }, h("strong", null, x.name), h("small", null, [x.municipality, x.region].filter(Boolean).join(" · "))),
          h("span", { class: "badge badge--" + x.status }, x.status === "reviewed" ? "gjennomgått" : "kladd"),
          h("span", { class: "site-row__go", "aria-hidden": "true" }, "›")));
      }));
    };
    q.addEventListener("input", draw);
    draw();
    var open = h("div", null, h("p", { class: "hint" }, "Henter åpne forslag …"));
    show(h("h1", null, "Flysteder"),
      h("section", { class: "card" }, h("h2", null, "Åpne forslag"), open),
      h("section", { class: "card" }, h("h2", null, "Alle steder (" + index.sites.length + ")"),
        h("p", { class: "hint" }, "Listen er fra siste publisering av appen. Et sted hentes alltid fra main når du åpner det."), q, list));
    api("GET", "/api/proposals").then(function (d) {
      if (!d.okay) { open.replaceChildren(h("p", { class: "hint" }, d.error || "Kunne ikke hente forslagene.")); return; }
      open.replaceChildren(d.proposals.length ? h("ul", null, d.proposals.map(function (p) {
        return h("li", null, h("a", { href: p.url, target: "_blank", rel: "noopener" }, "#" + p.number + " " + p.title));
      })) : h("p", { class: "hint" }, "Ingen åpne forslag."));
    });
  }

  // --- Ett sted ---

  var LISTS = {
    landings: { title: "Landinger", one: "Landing", en: ["name"], point: "landing" },
    parking: { title: "Parkering", one: "Parkering", en: ["name"], point: "parking" },
    launches: { title: "Starter", one: "Start", en: ["text"] },
    hazards: { title: "Farer", one: "Fare", en: ["title", "text"] },
    links: { title: "Lenker", one: "Lenke", en: ["title", "text"] },
  };

  function slug(name) {
    return name.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  }

  // Skjemaet er delt i deler, og bare én vises om gangen (menyen til venstre, eller øverst på mobil). Hver del har id, så
  // endringene kan merkes i menyen.
  var SECTIONS = [["om", "Om stedet"], ["vind", "Vind og starter"], ["kart", "Kart og landing"], ["farer", "Farer"],
    ["adkomst", "Adkomst og lenker"], ["tekst", "Tekst"], ["send", "Send"]];
  function section(sid, title, intro) {
    var kids = Array.prototype.slice.call(arguments, 3);
    return h("section", { class: "panel", id: sid, "data-section": sid, hidden: true, "aria-labelledby": sid + "-h" },
      h("header", { class: "panel__head" }, h("h2", { id: sid + "-h" }, title, h("span", { class: "changed-tag", hidden: true }, "Endret")),
        intro ? h("p", { class: "hint" }, intro) : null),
      kids);
  }

  // Endringer som ikke er sendt, lagres i nettleseren mens man skriver, så de ikke går tapt om man går fra stedet, lukker
  // fanen eller mister nettet. De hentes fram neste gang stedet åpnes, så lenge stedet ikke er endret på main i mellomtiden.
  var store = {
    key: function (id) { return "editor-draft:" + (id || "nytt"); },
    get: function (id) { try { return JSON.parse(window.localStorage.getItem(store.key(id)) || "null"); } catch (e) { return null; } },
    set: function (id, v) { try { window.localStorage.setItem(store.key(id), JSON.stringify(v)); return true; } catch (e) { return false; } },
    drop: function (id) { try { window.localStorage.removeItem(store.key(id)); } catch (e) { /* privat modus */ } },
  };
  function withDraft(id, site) {
    var d = store.get(id);
    if (!d) return site;
    if (JSON.stringify(d.base) !== JSON.stringify(site.base)) { site.staleDraft = d; return site; }
    site.draft = d;
    return site;
  }

  function editSite(id) {
    if (!id) return form(null, withDraft(null, { nb: { data: { name: "", id: "", status: "draft", region: me.regions[0] || "", municipality: "", categories: ["PG"],
      wind_directions: { primary: [], possible: [] }, launch: { lat: 68.8, lon: 16.5, source: "manual" }, landings: [], parking: [], hazards: [], launches: [] },
      body: "Kort om stedet.\n\n## Start\n\n## Landing\n" }, en: { data: {}, body: "" }, base: { nb: null, en: null } }));
    show(h("p", null, "Henter stedet fra main …"));
    api("GET", "/api/site?id=" + encodeURIComponent(id)).then(function (d) {
      if (!d.okay) { show(h("h1", null, "Kunne ikke åpne stedet"), h("p", null, d.error || "")); return; }
      form(id, withDraft(id, d));
    });
  }

  // Tomme lister og sett med nøkler som skjemaet la til, men som ikke stod i filen, fjernes igjen, så filen ikke endres
  // bare fordi den ble åpnet.
  function isEmpty(v) {
    if (Array.isArray(v)) return !v.length;
    if (v && typeof v === "object") return Object.keys(v).every(function (k) { return isEmpty(v[k]); });
    return v === "" || v === null || v === undefined;
  }
  function prune(obj, keep) {
    Object.keys(obj).forEach(function (k) { if (keep.indexOf(k) < 0 && isEmpty(obj[k])) delete obj[k]; });
  }

  function form(id, site) {
    var isNew = !id;
    var fileData = site.nb.data, fileEn = site.en.data, fileBody = [site.nb.body, site.en.body];
    var original = isNew ? ["name", "id", "status", "region", "municipality", "launch"] : Object.keys(fileData);
    var originalSub = {};
    ["access", "elevation", "wind_limits", "wind_directions"].forEach(function (k) { originalSub[k] = fileData[k] ? Object.keys(fileData[k]) : []; });
    var draft = site.draft;
    var data = draft ? draft.nb.data : fileData, en = draft ? draft.en.data : fileEn;
    if (draft) { site.nb.body = draft.nb.body; site.en.body = draft.en.body; }
    function normalize(d, t) {
      d.access = d.access || {};
      t.access = t.access || {};
      Object.keys(LISTS).forEach(function (k) {
        d[k] = d[k] || [];
        t[k] = t[k] || [];
        while (t[k].length < d[k].length) t[k].push({});
      });
      d.wind_directions = d.wind_directions || { primary: [], possible: [] };
      d.wind_limits = d.wind_limits || {};
      d.elevation = d.elevation || {};
    }
    normalize(data, en);
    if (draft) normalize(fileData, fileEn);
    var regionList = h("datalist", { id: "regions" }, index.regions.map(function (r) { return h("option", { value: r }); }));

    // Kartet: start, landinger og parkering som punkter man kan dra.
    var mapEl = h("div", { class: "map", role: "application", "aria-label": "Kart med start, landinger og parkering. Dra punktene for å flytte dem." });
    var redrawLists = {};
    function drawMap() {
      if (!window.L) return;
      if (!map) {
        // Uten Leaflets eget prefiks i attribusjonen: det har en SVG som Trusted Types-policyen (tt.js) ikke slipper gjennom.
        map = L.map(mapEl, { scrollWheelZoom: false, attributionControl: false }).setView([data.launch.lat || 68.8, data.launch.lon || 16.5], isNew ? 9 : 14);
        L.control.attribution({ prefix: false }).addTo(map);
        L.tileLayer("https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png", {
          maxZoom: 18, attribution: "<a href=\"https://www.kartverket.no/\">Kartverket</a>" }).addTo(map);
        map.markers = L.layerGroup().addTo(map);
      }
      map.markers.clearLayers();
      var pin = function (kind, obj, title, after) {
        if (obj.lat == null || obj.lon == null) return;
        var m = L.marker([obj.lat, obj.lon], { draggable: true, title: title, alt: title, keyboard: true,
          icon: L.divIcon({ className: "", html: "", iconSize: [18, 18] }) }).addTo(map.markers);
        m.on("add", function () { m.getElement().classList.add("pin", "pin--" + kind); });
        if (m.getElement()) m.getElement().classList.add("pin", "pin--" + kind);
        m.on("dragend", function () {
          var p = m.getLatLng();
          obj.lat = round(p.lat); obj.lon = round(p.lng);
          if ("source" in obj || kind !== "parking") obj.source = "manual";
          after(); changed();
        });
      };
      pin("launch", data.launch, "Start", function () { launchFields(); });
      data.landings.forEach(function (l, i) { pin("landing", l, l.name || "Landing " + (i + 1), function () { redrawLists.landings(); }); });
      data.parking.forEach(function (p, i) { pin("parking", p, p.name || "Parkering " + (i + 1), function () { redrawLists.parking(); }); });
    }

    var launchBox = h("div", { class: "grid" });
    function launchFields() {
      launchBox.replaceChildren(
        field("Start, breddegrad", data.launch, "lat", { type: "number", step: "0.00001", keepEmpty: true, onchange: function () { data.launch.source = "manual"; drawMap(); } }),
        field("Start, lengdegrad", data.launch, "lon", { type: "number", step: "0.00001", keepEmpty: true, onchange: function () { data.launch.source = "manual"; drawMap(); } }),
        h("div", { class: "field" }, h("span", null, "Kartverket"), h("div", { class: "actions" },
          h("button", { type: "button", onclick: lookupHeight }, "Hent høyde og kommune"))),
      );
    }
    var elevBox = h("div", { class: "grid" });
    function elevFields() {
      elevBox.replaceChildren(
        field("Høyde start (moh.)", data.elevation, "launch_masl", { type: "number", step: "1" }),
        field("Høyde landing (moh.)", data.elevation, "landing_masl", { type: "number", step: "1" }),
        field("Kilde for høydene", data.elevation, "source", { type: "select", options: [["", "–"]].concat(codes.SOURCES.map(function (s) { return [s, s]; })) }),
      );
    }
    var municipalityInput;
    function lookupHeight() {
      var lat = data.launch.lat, lon = data.launch.lon;
      var landing = data.landings.filter(function (l) { return l.primary; })[0] || data.landings[0];
      var pts = [[lat, lon]].concat(landing ? [[landing.lat, landing.lon]] : []);
      Promise.all(pts.map(function (p) {
        return fetch("https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=4258&nord=" + p[0] + "&ost=" + p[1]).then(function (r) { return r.json(); })
          .then(function (d) { return Math.round(d.punkter[0].z); });
      })).then(function (z) {
        data.elevation.launch_masl = z[0];
        if (z[1] !== undefined) data.elevation.landing_masl = z[1];
        data.elevation.source = "kartverket";
        elevFields(); changed();
      }).catch(function () { window.alert("Fikk ikke høyden fra Kartverket."); });
      fetch("https://ws.geonorge.no/kommuneinfo/v1/punkt?koordsys=4258&nord=" + lat + "&ost=" + lon).then(function (r) { return r.json(); })
        .then(function (d) { if (d.kommunenavn) { data.municipality = d.kommunenavn; municipalityInput.value = d.kommunenavn; changed(); } }).catch(function () {});
    }

    // Startenes retninger mot vindrosen: forsiden vurderer bare retningene i vindrosen, så en start som passer for en
    // retning rosen ikke har, blir aldri vurdert som flybar fra den retningen.
    var launchWarn = h("div", { class: "status status--info", role: "status", hidden: true });
    var redrawRose = function () {};
    function launchCheck() {
      var wd = data.wind_directions, inRose = (wd.primary || []).concat(wd.possible || []);
      var missing = codes.DIRECTIONS.filter(function (d) {
        return inRose.indexOf(d) < 0 && data.launches.some(function (l) { return (l.directions || []).indexOf(d) >= 0; });
      });
      if (!missing.length) { launchWarn.hidden = true; return; }
      launchWarn.replaceChildren(
        h("span", null, "Startene passer for " + missing.map(function (d) { return DIR_NAMES[d]; }).join(", ") +
          ", men vindrosen har ikke " + (missing.length === 1 ? "den retningen" : "de retningene") + ", så forsiden vurderer dem ikke. "),
        h("button", { type: "button", onclick: function () {
          wd.possible = codes.DIRECTIONS.filter(function (d) { return (wd.possible || []).indexOf(d) >= 0 || missing.indexOf(d) >= 0; });
          redrawRose(); launchCheck(); changed();
        } }, "Legg til som mulig i vindrosen"));
      launchWarn.className = "status status--info";
      launchWarn.hidden = false;
    }

    // Vindrosen: klikk en retning for å veksle mellom ingen, hovedretning og mulig retning.
    function rose() {
      var NS = "http://www.w3.org/2000/svg";
      var svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "-110 -110 220 220");
      svg.setAttribute("role", "group");
      svg.setAttribute("aria-label", "Vindretninger");
      var wd = data.wind_directions;
      wd.primary = wd.primary || []; wd.possible = wd.possible || [];
      var draw = function () {
        svg.replaceChildren();
        codes.DIRECTIONS.forEach(function (d, i) {
          var a0 = (i * 45 - 22.5 - 90) * Math.PI / 180, a1 = (i * 45 + 22.5 - 90) * Math.PI / 180, r = 100, r0 = 28;
          var p = document.createElementNS(NS, "path");
          p.setAttribute("d", "M" + r0 * Math.cos(a0) + " " + r0 * Math.sin(a0) + " L" + r * Math.cos(a0) + " " + r * Math.sin(a0) +
            " A" + r + " " + r + " 0 0 1 " + r * Math.cos(a1) + " " + r * Math.sin(a1) + " L" + r0 * Math.cos(a1) + " " + r0 * Math.sin(a1) +
            " A" + r0 + " " + r0 + " 0 0 0 " + r0 * Math.cos(a0) + " " + r0 * Math.sin(a0) + "Z");
          var type = wd.primary.indexOf(d) >= 0 ? "primary" : wd.possible.indexOf(d) >= 0 ? "possible" : "none";
          p.setAttribute("fill", type === "primary" ? "var(--primary)" : type === "possible" ? "var(--possible)" : "var(--rose-none)");
          p.setAttribute("tabindex", "0");
          p.setAttribute("role", "button");
          p.setAttribute("aria-label", "Vind fra " + DIR_NAMES[d] + ": " + (type === "primary" ? "hovedretning" : type === "possible" ? "mulig" : "passer ikke"));
          var cycle = function () {
            wd.primary = wd.primary.filter(function (x) { return x !== d; });
            wd.possible = wd.possible.filter(function (x) { return x !== d; });
            if (type === "none") wd.primary.push(d); else if (type === "primary") wd.possible.push(d);
            var order = function (a, b) { return codes.DIRECTIONS.indexOf(a) - codes.DIRECTIONS.indexOf(b); };
            wd.primary.sort(order); wd.possible.sort(order);
            draw(); launchCheck();
            svg.querySelectorAll("path")[i].focus();
          };
          p.addEventListener("click", cycle);
          p.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cycle(); } });
          svg.append(p);
          var t = document.createElementNS(NS, "text");
          var am = (i * 45 - 90) * Math.PI / 180;
          t.setAttribute("x", 66 * Math.cos(am)); t.setAttribute("y", 66 * Math.sin(am));
          t.textContent = DIR_NAMES[d];
          svg.append(t);
        });
      };
      draw();
      redrawRose = draw;
      return h("div", { class: "rose" }, svg, h("div", { class: "rose__help" },
        h("p", null, "Klikk eller trykk Enter på en retning for å bytte: uten farge passer ikke, så hovedretning, så mulig."),
        h("ul", { class: "rose__key" },
          h("li", null, h("span", { class: "swatch swatch--primary" }), "Hovedretning"),
          h("li", null, h("span", { class: "swatch swatch--possible" }), "Mulig"),
          h("li", null, h("span", { class: "swatch swatch--none" }), "Passer ikke")),
        h("p", { class: "hint" }, "Retningen er der vinden kommer fra. Det er denne rosen forsiden og «Når kan det passe?» bruker, så vær nøyaktig. Hvilke retninger hver start passer for, setter du under «Starter».")));
    }

    // En liste med punkter (landinger, parkering) eller tekster (starter, farer, lenker), med engelsk ved siden av.
    var LIST_IDS = { landings: "kart", parking: "kart", launches: "vind", hazards: "farer", links: "adkomst" };
    // Oppføringene er lukket (én linje med navn og et sammendrag) til man åpner dem. Nye oppføringer er åpne.
    var expanded = typeof WeakSet === "function" ? new WeakSet() : { has: function () { return true; }, add: function () {}, delete: function () {} };
    function summaryOf(key, item, tr) {
      if (key === "launches") return (item.directions || []).map(function (d) { return DIR_NAMES[d]; }).join(" ") || "ingen retninger";
      if (key === "landings" || key === "parking") return (item.lat != null ? item.lat + ", " + item.lon : "uten posisjon") + (item.primary ? " · hovedlanding" : "");
      if (key === "links") { try { return new URL(item.url).host; } catch (e) { return item.url || ""; } }
      var t = item.text || ""; return t.length > 70 ? t.slice(0, 70) + " …" : t;
    }
    function listSection(key, opt) {
      var cfg = LISTS[key];
      var box = h("div");
      var draw = function () {
        box.replaceChildren.apply(box, data[key].map(function (item, i) {
          var tr = en[key][i] = en[key][i] || {};
          var move = function (to) {
            if (to < 0 || to >= data[key].length) return;
            data[key].splice(to, 0, data[key].splice(i, 1)[0]);
            en[key].splice(to, 0, en[key].splice(i, 1)[0]);
            draw(); drawMap();
          };
          var fields = [];
          if (key === "landings" || key === "parking") {
            fields.push(h("div", { class: "pair" }, field("Navn", item, "name"), field("Navn på engelsk", tr, "name")),
              h("div", { class: "grid" },
                field("Breddegrad", item, "lat", { type: "number", step: "0.00001", keepEmpty: true, onchange: drawMap }),
                field("Lengdegrad", item, "lon", { type: "number", step: "0.00001", keepEmpty: true, onchange: drawMap }),
                key === "landings" ? field("Hovedlanding", item, "primary", { type: "checkbox", falseValue: false }) : null));
          } else if (key === "launches") {
            item.directions = item.directions || [];
            var chips = h("div", { class: "chips", role: "group", "aria-label": "Retninger fra " + cfg.one.toLowerCase() + " " + (i + 1) });
            var drawChips = function () {
              chips.replaceChildren.apply(chips, codes.DIRECTIONS.map(function (d) {
                var on = item.directions.indexOf(d) >= 0;
                return h("button", { type: "button", class: "chip", "aria-pressed": on ? "true" : "false", onclick: function () {
                  // Rekkefølgen i filen beholdes (en ny retning legges sist), så av og på igjen ikke endrer filen.
                  item.directions = on ? item.directions.filter(function (x) { return x !== d; }) : item.directions.concat([d]);
                  drawChips(); launchCheck();
                } }, DIR_NAMES[d]);
              }));
            };
            drawChips();
            fields.push(h("div", { class: "field" }, h("span", null, "Retninger denne starten passer for"), chips),
              h("div", { class: "pair" }, field("Beskrivelse", item, "text", { type: "textarea" }), field("Beskrivelse på engelsk", tr, "text", { type: "textarea" })));
          } else if (key === "hazards") {
            fields.push(h("div", { class: "pair" }, field("Tittel", item, "title"), field("Tittel på engelsk", tr, "title")),
              h("div", { class: "pair" }, field("Tekst", item, "text", { type: "textarea" }), field("Tekst på engelsk", tr, "text", { type: "textarea" })));
          } else if (key === "links") {
            fields.push(field("Adresse (https://…)", item, "url"),
              h("div", { class: "pair" }, field("Tittel", item, "title"), field("Tittel på engelsk", tr, "title")),
              h("div", { class: "pair" }, field("Tekst", item, "text"), field("Tekst på engelsk", tr, "text")));
          }
          var label = item.name || item.title || "";
          var open = expanded.has(item);
          var missingEn = cfg.en.some(function (f) { return item[f] && !tr[f]; });
          var bodyId = key + "-" + i;
          return h("div", { class: "item" + (open ? " item--open" : "") }, h("div", { class: "item__head" },
            h("button", { type: "button", class: "item__toggle", "aria-expanded": open ? "true" : "false", "aria-controls": bodyId, onclick: function () {
              if (open) expanded.delete(item); else expanded.add(item);
              draw();
            } },
              h("span", { class: "item__num" + (cfg.point ? " item__num--" + cfg.point : key === "hazards" ? " item__num--hazard" : key === "launches" ? " item__num--launch" : "") }, String(i + 1)),
              h("span", { class: "item__label" }, h("strong", null, label || cfg.one + " " + (i + 1)), h("small", null, summaryOf(key, item, tr))),
              missingEn ? h("span", { class: "badge badge--en", title: "Mangler engelsk tekst" }, "EN mangler") : null,
              h("span", { class: "item__chev", "aria-hidden": "true" }, "⌄")),
            h("span", { class: "item__tools" },
              h("button", { type: "button", class: "ghost", disabled: i === 0, onclick: function () { move(i - 1); }, "aria-label": "Flytt " + cfg.one.toLowerCase() + " " + (i + 1) + " opp", title: "Flytt opp" }, "↑"),
              h("button", { type: "button", class: "ghost", disabled: i === data[key].length - 1, onclick: function () { move(i + 1); }, "aria-label": "Flytt " + cfg.one.toLowerCase() + " " + (i + 1) + " ned", title: "Flytt ned" }, "↓"),
              h("button", { type: "button", class: "ghost ghost--danger", onclick: function () { data[key].splice(i, 1); en[key].splice(i, 1); draw(); drawMap(); }, "aria-label": "Fjern " + cfg.one.toLowerCase() + " " + (i + 1) }, "Fjern"))),
          h("div", { class: "item__body", id: bodyId, hidden: !open }, fields));
        }));
      };
      redrawLists[key] = draw;
      draw();
      opt = opt || {};
      var parts = [opt.inline ? h("h3", { class: "subhead" }, cfg.title) : null, opt.intro ? h("p", { class: "hint" }, opt.intro) : null,
        key === "launches" ? launchWarn : null, box, h("div", { class: "actions" },
        h("button", { type: "button", class: "add", onclick: function () {
          var c = map ? map.getCenter() : { lat: data.launch.lat, lng: data.launch.lon };
          var item = key === "landings" ? { name: "", lat: round(c.lat), lon: round(c.lng), primary: !data.landings.length, source: "manual" }
            : key === "parking" ? { name: "", lat: round(c.lat), lon: round(c.lng), source: "manual" }
            : key === "launches" ? { directions: [], text: "" } : key === "links" ? { title: "", url: "https://" } : { title: "", text: "" };
          data[key].push(item); en[key].push({});
          expanded.add(item);
          draw(); drawMap();
        } }, "+ Legg til " + cfg.one.toLowerCase())),
        cfg.point ? h("p", { class: "hint" }, "Et nytt punkt legges midt i kartet. Dra det på plass.") : null];
      return opt.inline ? h("div", { class: "subsection", id: "liste-" + key }, parts) : section(LIST_IDS[key], cfg.title, opt.lead || null, parts);
    }

    // Sende forslaget.
    var sendStatus = h("div", { class: "status", role: "status", hidden: true });
    var proposal = { summary: (draft && draft.summary) || "", source: (draft && draft.source) || "" };
    // «Gjennomgått» endres bare når godkjenneren endrer status, navnet eller datoen, ikke bare fordi stedet er åpnet.
    var review = { by: (data.reviewed && data.reviewed.by) || me.name || "", date: today(), touched: false };
    var touch = function () { review.touched = true; };
    function payload(from) {
      from = from || { data: data, en: en, body: [site.nb.body, site.en.body] };
      var d = JSON.parse(JSON.stringify(from.data));
      var t = JSON.parse(JSON.stringify(from.en));
      if (d.elevation.launch_masl != null && d.elevation.landing_masl != null) d.elevation.difference_m = d.elevation.launch_masl - d.elevation.landing_masl;
      ["landings", "parking", "hazards", "launches", "links"].forEach(function (k) {
        d[k].forEach(function (item) { Object.keys(item).forEach(function (f) { if (item[f] === "") delete item[f]; }); });
      });
      Object.keys(originalSub).forEach(function (k) { if (d[k]) prune(d[k], originalSub[k]); });
      prune(d, original);
      if (isNew && from.data === data) d.id = idInput.value.trim();
      if (isApprover() && review.touched) {
        if (d.status === "reviewed") d.reviewed = { by: review.by, date: review.date };
        else delete d.reviewed;
      }
      if (!Object.keys(t.access).length) delete t.access;
      return { action: isNew ? "new" : "edit", id: d.id, base: site.base, nb: { data: d, body: from.body[0] }, en: { data: t, body: from.body[1] },
        summary: proposal.summary, source: proposal.source };
    }
    function send(body, button) {
      button.disabled = true;
      status(sendStatus, "info", "Sender …");
      api("POST", "/api/proposal", body).then(function (d) {
        button.disabled = false;
        if (d.okay) {
          if (body.action !== "remove") baseline = snapshot();
          store.drop(id);
          changed();
          sendStatus.replaceChildren("Forslaget er sendt: ", h("a", { href: d.url, target: "_blank", rel: "noopener" }, "pull request #" + d.number),
            ". Det publiseres når noen har lest det og sjekkene er grønne.");
          sendStatus.className = "status status--ok";
        } else status(sendStatus, "error", d.error || "Forslaget kunne ikke sendes.", d.errors);
      }).catch(function () { button.disabled = false; status(sendStatus, "error", "Fikk ikke kontakt. Prøv igjen."); });
    }

    var idInput = h("input", { type: "text", value: data.id, pattern: "[a-z0-9-]+", "aria-describedby": "id-hint" });
    var sendButton = h("button", { type: "button", class: "primary", onclick: function () { send(payload(), sendButton); } }, "Send til gjennomgang");

    var removeReason = { text: "" };
    var removeButton = h("button", { type: "button", class: "danger", onclick: function () {
      if (!window.confirm("Foreslå å fjerne " + data.name + " med alle bildene og filene?")) return;
      send({ action: "remove", id: id, base: site.base, summary: removeReason.text }, removeButton);
    } }, "Foreslå å fjerne stedet");

    launchFields(); elevFields();

    // Endringene: hva som er endret siden stedet ble åpnet, per kort, i en linje nederst med «Se over og send».
    var KEY_SECTION = { name: "om", id: "om", region: "om", municipality: "om", level: "om", season: "om", categories: "om",
      training_site: "om", wind_directions: "vind", wind_limits: "vind", launch: "kart", elevation: "kart", no_fixed_landing: "kart",
      landings: "kart", parking: "kart", launches: "vind", hazards: "farer", access: "adkomst", links: "adkomst",
      status: "om", reviewed: "om" };
    function snapshot(from) {
      var p = payload(from);
      return { nb: p.nb.data, en: p.en.data, body: [p.nb.body, p.en.body] };
    }
    var baseline = null;
    var titleOf = {};
    SECTIONS.forEach(function (x) { titleOf[x[0]] = x[1]; });
    var barText = h("span", { class: "sendbar__text", role: "status" }, "Ingen endringer ennå.");
    var barSaved = h("small", { class: "sendbar__saved", hidden: true }, "Lagret i nettleseren til du sender");
    var barButton = h("button", { type: "button", class: "primary", disabled: true, onclick: function () {
      go("send", false);
      var first = document.getElementById("send").querySelector("textarea");
      if (first) { first.focus({ preventScroll: true }); first.setSelectionRange(first.value.length, first.value.length); }
    } }, "Se over og send");
    var sendbar = h("div", { class: "sendbar" }, h("div", { class: "sendbar__inner" }, h("span", { class: "sendbar__info" }, barText, barSaved), barButton));
    var changedSections = [];
    var reviewList = h("div", { class: "review-box", "aria-label": "Det du har endret" });
    var pending = false;
    function changed() {
      if (pending || !baseline) return;
      pending = true;
      window.requestAnimationFrame(function () {
        pending = false;
        var now = snapshot(), set = {};
        ["nb", "en"].forEach(function (lang) {
          var keys = Object.keys(now[lang]).concat(Object.keys(baseline[lang]));
          keys.forEach(function (k) {
            if (JSON.stringify(now[lang][k]) !== JSON.stringify(baseline[lang][k])) set[KEY_SECTION[k] || "om"] = true;
          });
        });
        if (now.body[0] !== baseline.body[0] || now.body[1] !== baseline.body[1]) set.tekst = true;
        changedSections = SECTIONS.map(function (x) { return x[0]; }).filter(function (x) { return set[x]; });
        main.querySelectorAll("[data-section]").forEach(function (el) {
          var on = changedSections.indexOf(el.getAttribute("data-section")) >= 0;
          el.classList.toggle("card--changed", on);
          var tag = el.querySelector(".changed-tag");
          if (tag) tag.hidden = !on;
        });
        jump.querySelectorAll("button").forEach(function (a) { a.classList.toggle("is-changed", changedSections.indexOf(a.getAttribute("data-to")) >= 0); });
        var n = changedSections.length;
        reviewList.replaceChildren(n ? h("strong", null, "Du har endret") : "", n ? h("ul", { class: "review" }, changedSections.map(function (x) {
          return h("li", null, h("button", { type: "button", class: "linkish", onclick: function () { go(x); } }, titleOf[x]));
        })) : h("p", { class: "hint" }, isNew ? "Fyll inn stedet, og send det når det er klart." : "Ingenting er endret ennå."));
        barText.textContent = n ? "Endret: " + changedSections.map(function (x) { return titleOf[x]; }).join(", ") : "Ingen endringer ennå.";
        barButton.disabled = !n && !isNew;
        sendbar.classList.toggle("sendbar--dirty", n > 0);
        // Kladden i nettleseren: lagres mens det er endringer, og fjernes når alt er som i filen igjen.
        if (n) {
          var p = payload();
          saved = store.set(id, { at: Date.now(), base: site.base, nb: p.nb, en: p.en, summary: proposal.summary, source: proposal.source });
          keepStale = false;
        } else { if (!keepStale) store.drop(id); saved = false; }
        barSaved.hidden = !(n && saved);
      });
    }
    var saved = false, keepStale = !!site.staleDraft;
    // Spør bare før man går fra endringer som ikke kunne lagres i nettleseren (privat modus o.l.).
    dirty = function () { return !!changedSections.length && !saved; };

    // Menyen: én del om gangen. Til venstre på PC, øverst på mobil. «Forrige» og «Neste» nederst i hver del.
    var parts = SECTIONS;
    var sidenav = h("nav", { class: "sidenav", "aria-label": "Deler av skjemaet" }, h("ol", null, parts.map(function (x, n) {
      return h("li", null, h("button", { type: "button", "data-to": x[0], onclick: function () { go(x[0]); } },
        h("span", { class: "sidenav__n", "aria-hidden": "true" }, String(n + 1)), h("span", null, x[1]), h("span", { class: "sidenav__dot", "aria-hidden": "true" })));
    })));
    var jump = sidenav;
    var summaryInput = null;
    function go(sid, focus) {

      main.querySelectorAll(".panel").forEach(function (el) { el.hidden = el.id !== sid; });
      sidenav.querySelectorAll("button").forEach(function (b) {
        var on = b.getAttribute("data-to") === sid;
        if (on) { b.setAttribute("aria-current", "step"); b.scrollIntoView({ block: "nearest", inline: "nearest" }); } else b.removeAttribute("aria-current");
      });
      if (sid === "kart" && map) setTimeout(function () { map.invalidateSize(); }, 0);
      // Et forslag til hva som er endret, så man bare trenger å skrive hvorfor.
      if (sid === "send" && !proposal.summary && changedSections.length && summaryInput) {
        proposal.summary = summaryInput.value = "Endret " + changedSections.map(function (x) { return titleOf[x].toLowerCase(); }).join(", ") + ": ";
      }
      var top = editor.getBoundingClientRect().top + window.scrollY - 8;
      if (window.scrollY > top) window.scrollTo(0, top);
      if (focus !== false) { var hd = document.getElementById(sid + "-h"); if (hd) { hd.setAttribute("tabindex", "-1"); hd.focus({ preventScroll: true }); } }
    }
    function stepper(sid) {
      var n = parts.map(function (x) { return x[0]; }).indexOf(sid);
      var prev = parts[n - 1], next = parts[n + 1];
      return h("div", { class: "stepper" },
        prev ? h("button", { type: "button", class: "ghost", onclick: function () { go(prev[0]); } }, "‹ " + prev[1]) : h("span"),
        next ? h("button", { type: "button", onclick: function () { go(next[0]); } }, next[1] + " ›") : null);
    }
    // Engelsk: skjult til man slår det på. Valget huskes i nettleseren.
    var showEn = false;
    try { showEn = window.localStorage.getItem("editor-show-en") === "1"; } catch (e) { /* privat modus */ }
    var enToggle = h("input", { type: "checkbox", checked: showEn, onchange: function () {
      editor.classList.toggle("hide-en", !enToggle.checked);
      try { window.localStorage.setItem("editor-show-en", enToggle.checked ? "1" : "0"); } catch (e) { /* privat modus */ }
    } });
    var withStep = function (el) { el.append(stepper(el.id)); return el; };
    var editor;
    data.categories = data.categories || [];
    var catBox = h("div", { class: "chips", role: "group", "aria-label": "Kategorier" });
    (function drawCats() {
      catBox.replaceChildren.apply(catBox, codes.CATEGORIES.map(function (c) {
        var on = data.categories.indexOf(c) >= 0;
        return h("button", { type: "button", class: "chip", "aria-pressed": on ? "true" : "false", onclick: function () {
          data.categories = codes.CATEGORIES.filter(function (x) { return x === c ? !on : data.categories.indexOf(x) >= 0; });
          drawCats();
        } }, c);
      }));
    })();
    var categoriesField = h("div", { class: "field field--spaced" }, h("span", null, "Kategorier"), catBox);

    show(
      h("p", { class: "crumb" }, h("a", { href: "#/" }, "← Alle steder")),
      h("div", { class: "page-head" },
        h("div", null,
          h("h1", null, isNew ? "Nytt flysted" : data.name),
          isNew ? h("p", { class: "hint" }, "Et nytt sted lagres som kladd og vises med «kladd» på siden til en godkjenner har gått gjennom det.") : h("p", { class: "page-meta" },
            h("span", { class: "badge badge--" + data.status }, data.status === "reviewed" ? "gjennomgått" : "kladd"),
            h("span", null, [data.municipality, data.region].filter(Boolean).join(" · ")),
            h("a", { href: "https://flysteder.hpgt.com/flysteder/" + id + "/", target: "_blank", rel: "noopener" }, "Se på nettstedet ↗"))),
        h("label", { class: "switch" }, enToggle, h("span", { class: "switch__track", "aria-hidden": "true" }), h("span", null, "Vis engelsk"))),
      regionList,
      draft ? h("div", { class: "status status--info draft-note", role: "status" },
        "Endringene du ikke sendte (" + new Date(draft.at).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" }) + "), er hentet fram. ",
        h("button", { type: "button", class: "ghost", onclick: function () {
          if (!window.confirm("Forkaste endringene og starte på nytt fra filen?")) return;
          store.drop(id); dirty = function () { return false; }; editSite(id);
        } }, "Forkast dem")) : null,
      site.staleDraft ? h("div", { class: "status status--info draft-note", role: "status" },
        "Du har endringer som ikke ble sendt, men stedet er endret på main etterpå, så de er ikke hentet fram. ",
        h("button", { type: "button", class: "ghost", onclick: function (e) { store.drop(id); e.target.closest(".draft-note").remove(); } }, "Slett dem")) : null,
      editor = h("div", { class: "editor" + (showEn ? "" : " hide-en") }, sidenav, h("div", { class: "editor__panels" },
      withStep(section("om", "Om stedet", null, h("div", { class: "grid" },
        field("Navn", data, "name", { onchange: function (v) { if (isNew) idInput.value = slug(v || ""); } }),
        isNew ? h("label", { class: "field" }, h("span", null, "Id (mappenavn og adresse)"), idInput, h("small", { class: "hint", id: "id-hint" }, "Små bokstaver, tall og bindestrek. Kan ikke endres senere.")) : null,
        field("Region", data, "region", { list: "regions", hint: me.regions.length ? "Du kan endre steder i: " + me.regions.join(", ") : null }),
        field("Kommune", data, "municipality", { ref: function (el) { municipalityInput = el; } }),
        field("Nivå", data, "level", { type: "select", options: [["", "–"]].concat(codes.LEVELS.map(function (l) { return [l, l]; })) }),
        field("Sesong", data, "season"),
        field("Sesong på engelsk", en, "season")),
        categoriesField,
        field("Treningsplass (egnet for elever)", data, "training_site", { type: "checkbox", falseValue: false }),
        isApprover() && !isNew ? h("div", { class: "subsection" }, h("h3", { class: "subhead" }, "Gjennomgang"),
          h("p", { class: "hint" }, "Sett «gjennomgått» når du har sjekket retninger, farer, landinger og posisjoner mot det klubben vet."),
          h("div", { class: "grid" },
            field("Status", data, "status", { type: "select", options: [["draft", "Kladd"], ["reviewed", "Gjennomgått"]], onchange: touch }),
            field("Gjennomgått av", review, "by", { keepEmpty: true, onchange: touch }),
            field("Dato", review, "date", { type: "date", keepEmpty: true, onchange: touch }))) : null)),
      withStep(section("vind", "Vind og starter", "Vindrosen er det forsiden og «Når kan det passe?» vurderer etter. Startene under viser hvilke retninger hver start passer for på stedssiden.",
        rose(), h("div", { class: "grid" },
          field("Kilde for retningene", data.wind_directions, "source", { type: "select", options: [["", "–"]].concat(codes.SOURCES.map(function (s) { return [s, s]; })) }),
          field("Egen vindgrense (m/s)", data.wind_limits, "max_wind", { type: "number", step: "0.5", min: "0", max: "20", hint: "Tom: den felles grensen (7 m/s)." }),
          field("Vind for å holde seg oppe (m/s)", data.wind_limits, "soar_min_wind", { type: "number", step: "0.5", min: "0", max: "20", hint: "Bare en merknad, aldri en grense." })),
        listSection("launches", { inline: true, intro: "Hver start eller gruppe av starter, med retningene den passer for og en kort beskrivelse." }))),
      withStep(section("kart", "Kart og landing", "Start, landinger og parkering. Dra punktene på plass, eller skriv inn koordinatene. En posisjon du flytter, får kilden «manual».", mapEl,
        h("p", { class: "legend" }, h("span", null, h("span", { class: "dot dot--launch" }), "Start"), h("span", null, h("span", { class: "dot dot--landing" }), "Landing"),
          h("span", null, h("span", { class: "dot dot--parking" }), "Parkering")),
        launchBox, elevBox,
        field("Ingen fast landing (man lander der det passer)", data, "no_fixed_landing", { type: "checkbox" }),
        listSection("landings", { inline: true }), listSection("parking", { inline: true }))),
      withStep(listSection("hazards", { lead: "Farer for hele stedet. De vises i «Før du starter» på stedssiden." })),
      withStep(section("adkomst", "Adkomst", null,
        h("div", { class: "pair" }, field("Parkering", data.access, "parking_text", { type: "textarea" }), field("Parkering på engelsk", en.access, "parking_text", { type: "textarea" })),
        h("div", { class: "pair" }, field("Veien opp", data.access, "route_text", { type: "textarea" }), field("Veien opp på engelsk", en.access, "route_text", { type: "textarea" })),
        field("Gåtid (minutter)", data.access, "walk_time_min", { type: "number", step: "1", min: "0" }),
        (data.access.routes || []).length ? h("p", { class: "readonly" }, "Gangrutene (GPX) endres i repoet sammen med filene, ikke her.") : null,
        listSection("links", { inline: true }))),
      withStep(section("tekst", "Teksten på siden", "Markdown. Innledningen først, så avsnittene med ## Start, ## Landing og så videre, som de andre stedene.",
        h("div", { class: "pair" }, field("Norsk", site.nb, "body", { type: "md", keepEmpty: true }), field("Engelsk", site.en, "body", { type: "md", keepEmpty: true, en: true })),
        (data.airspace || []).length ? h("p", { class: "readonly" }, "Luftrommet oppdateres av arbeidsflyten for luftrom og kan ikke endres her.") : null)),
      withStep(section("send", "Send forslaget", null, reviewList,
        field("Hva endrer du, og hvorfor?", proposal, "summary", { type: "textarea", keepEmpty: true, ref: function (el) { summaryInput = el; }, hint: "Vises i pull requesten. Ikke skriv telefonnummer eller annet som ikke skal være offentlig." }),
        field("Kilde (valgfritt)", proposal, "source", { keepEmpty: true, hint: "For eksempel «befaring 12.6.2027» eller en lenke." }),
        h("div", { class: "actions" }, sendButton), sendStatus,
        isApprover() && !isNew ? h("details", { class: "danger-zone" }, h("summary", null, "Fjern stedet"),
          h("p", { class: "hint" }, "Lager et forslag om å fjerne stedet med alle filene. Det fjernes først når forslaget er lest og flettet."),
          field("Hvorfor skal stedet fjernes?", removeReason, "text", { type: "textarea", keepEmpty: true }),
          h("div", { class: "actions" }, removeButton)) : null)))),
      sendbar,
    );
    go("om", false);
    baseline = draft ? snapshot({ data: fileData, en: fileEn, body: fileBody }) : snapshot();
    launchCheck();
    changed();
    onMainChange = function () { launchCheck(); changed(); };
    drawMap();
  }

  // --- Personer og logg (eiere) ---

  function people() {
    var box = h("div", null, "Henter …");
    var person = { email: "", name: "", role: "editor", regions: "" };
    var st = h("div", { class: "status", role: "status", hidden: true });
    var load = function () {
      api("GET", "/api/people").then(function (d) {
        if (!d.okay) { box.replaceChildren(d.error || "Kunne ikke hente listen."); return; }
        box.replaceChildren(h("table", null, h("thead", null, h("tr", null, h("th", null, "Navn"), h("th", null, "E-post"), h("th", null, "Rolle"), h("th", null, "Regioner"), h("th", null, ""))),
          h("tbody", null,
            d.owners.map(function (e) { return h("tr", null, h("td", null, "–"), h("td", null, e), h("td", null, "eier"), h("td", null, "alle"), h("td", null, "")); }),
            d.people.map(function (p) {
              return h("tr", null, h("td", null, p.name), h("td", null, p.email), h("td", null, ROLE[p.role]), h("td", null, p.regions.join(", ") || "alle"),
                h("td", null, h("button", { type: "button", class: "danger", onclick: function () {
                  if (!window.confirm("Fjerne tilgangen til " + p.email + "?")) return;
                  api("DELETE", "/api/people?email=" + encodeURIComponent(p.email)).then(function (r) { if (r.okay) load(); else status(st, "error", r.error); });
                } }, "Fjern")));
            }))));
      });
    };
    load();
    show(h("h1", null, "Personer"),
      h("p", { class: "hint" }, "Eierne står i hemmeligheten EDITOR_OWNERS og kan bare endres i Cloudflare. Personen logger inn med en engangskode på e-post og kommer bare inn når adressen står her."),
      h("section", { class: "card" }, box),
      h("section", { class: "card" }, h("h2", null, "Legg til eller endre"), h("div", { class: "grid" },
        field("E-post", person, "email", { type: "email", keepEmpty: true }),
        field("Navn (vises i pull requestene)", person, "name", { keepEmpty: true }),
        field("Rolle", person, "role", { type: "select", options: [["editor", "Redaktør: foreslå endringer og nye steder"], ["approver", "Godkjenner: også gjennomgå og fjerne steder"]] }),
        field("Regioner (kommaseparert, tom for alle)", person, "regions", { keepEmpty: true, list: "regions" })),
        h("datalist", { id: "regions" }, index.regions.map(function (r) { return h("option", { value: r }); })),
        h("div", { class: "actions" }, h("button", { type: "button", class: "primary", onclick: function () {
          api("POST", "/api/people", person).then(function (r) { if (r.okay) { status(st, "ok", "Lagret."); load(); } else status(st, "error", r.error); });
        } }, "Lagre")), st));
  }

  function log() {
    var box = h("div", null, "Henter …");
    show(h("h1", null, "Logg"), h("section", { class: "card" }, box));
    api("GET", "/api/log").then(function (d) {
      if (!d.okay) { box.replaceChildren(d.error || ""); return; }
      box.replaceChildren(h("table", null, h("thead", null, h("tr", null, h("th", null, "Når"), h("th", null, "Hvem"), h("th", null, "Hva"), h("th", null, "Detaljer"))),
        h("tbody", null, d.log.map(function (r) {
          var link = /^https:\/\/github\.com\//.test(r.details || "") ? h("a", { href: r.details, target: "_blank", rel: "noopener" }, r.details) : r.details;
          return h("tr", null, h("td", null, r.at.slice(0, 16).replace("T", " ")), h("td", null, r.actor), h("td", null, r.action + (r.subject ? " · " + r.subject : "")), h("td", null, link));
        }))));
    });
  }
})();
