// «Vind over starten» på stedssiden: vinden i høydene over starten time for time, med radene under for
// vinden ved starten, kastene nær bakken, termikken, skyene og regnet, fra Open-Meteo. Rutenettet
// regnes ut ved bygging (lib/windgram.js) og lagres i #windgram-data. Datatjenesten har det samme rutenettet
// (workers/data/src/sources/windgram.js) hver halvtime, og det erstatter det bygde når det er nyere.
// Tegnet som SVG: høydene i målestokk i meter fra like under bakken, hver celle farget etter stedets vindregler
// (under minimum blek, passende grønn, nær grensen gul, over rød) med en pil for hvor vinden blåser og
// farten. Til venstre i hver time står en smal søyle for grenselaget, omtrent hvor høyt termikken går: sterk opp til
// skybasen (det en pilot kan bruke), blek over (i sky), og skybasen som en liten sky. De har sin egen plass, så de
// aldri dekker tallene. Et bånd over timene er gult i lyset og blått om natta (wind.js isNight, som ellers på siden),
// og rutene er blekere om natta. Terrenget opp til starten er tegnet ved høydeaksen.
// Høydeaksen og radnavnene blir stående til venstre mens timene ruller sidelengs, på mobil og på bred skjerm
// likt. Bygges bare med DOM-metoder, ingenting fra dataene tolkes som HTML. Seksjonen er skjult til det finnes
// et rutenett. Eksponert som window.FlyingSitesWindgram (de rene hjelperne). Testet i test/windgram.test.js.
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  // GUTTER: plassen til søylen for grenselaget og skybasen til venstre i hver time.
  var CW = 44, GUTTER = 11, TOP = 14, BOT = 290, MTOP = 2600, AXIS_W = 66;
  // Det eldste rutenettet som tegnes (datatjenesten fornyer det omtrent hver halvtime, byggets kan være eldre).
  var MAX_AGE_MS = 12 * 3600000;
  // Radene under rutenettet (y i tegningen).
  var Y = { light: BOT + 5, hour: BOT + 24, day: BOT + 39, launch: BOT + 48, gust: BOT + 88, thermal: BOT + 118, clouds: BOT + 148, rain: BOT + 192, end: BOT + 230 };
  var CLOUD = "M-8,3 C-11,3 -11,-3 -7,-3 C-6,-7 0,-8 2,-4 C6,-6 10,-2 7,1 C9,3 7,4 6,3 Z";
  var ARROW = "M0,-5.5 L4,3.5 L0,1.3 L-4,3.5 Z";

  // Klassen for en fart etter stedets regler: calm, ok, maybe, high eller storm.
  function speedClass(speed, rules) {
    if (speed < rules.minWind) return "calm";
    if (speed <= rules.maxWind - 2) return "ok";
    if (speed <= rules.maxWind) return "maybe";
    if (speed <= rules.maxGust) return "high";
    return "storm";
  }
  // Kastene nær bakken: vanlig, nær grensen (over stedets maks vind) eller over maks kast.
  function gustClass(gust, rules) { return gust > rules.maxGust ? "high" : gust > rules.maxWind ? "maybe" : "calm"; }
  // Hvor høyt termikken går som en pilot kan bruke: til grenselaget, eller til skybasen når den er lavere. { top
  // (moh.), masl (toppen avrundet til 50, som vist), over (m over starten, avrundet til 50), capped (skyene er
  // taket) }, eller null uten topp. Raden viser toppen i meter over havet, som høydeaksen og andre
  // verktøy (RASP, Windy, sonderinger) gjør. Mindre enn 100 m over starten vises som «–».
  function usableThermal(blh, cloudBase, launch) {
    if (blh == null) return null;
    var capped = cloudBase != null && cloudBase < blh;
    var top = capped ? cloudBase : blh;
    return { top: top, masl: Math.round(top / 50) * 50, over: launch == null ? null : Math.round((top - launch) / 50) * 50, capped: capped };
  }

  function svg(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs[k] != null) n.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(n);
    return n;
  }
  function text(parent, x, y, value, cls, anchor) {
    var t = svg("text", { x: x, y: y, class: cls, "text-anchor": anchor || null }, parent);
    t.textContent = String(value);
    return t;
  }
  function node(tag, className, value) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (value != null) n.textContent = String(value);
    return n;
  }

  function init() {
    var FS = window.FlyingSites, W = window.FlyingSitesWind;
    var el = document.getElementById("windgram-grid");
    var box = document.getElementById("windgram");
    var page = FS && W && el ? FS.readJson("windgram-data") : null;
    if (!page) return;
    var rules = page.rules;
    var t = function (key, vars) { return FS.t("windgram." + key, vars); };
    var num = function (v, d) { return FS.formatNumber(v, d || 0); };
    // En time er natt når hele timen er det, som i vurderingen.
    function isNight(ms) { return W.isNight(ms, 3600000, page.lat, page.lon); }
    var dayName = new Intl.DateTimeFormat(FS.lang === "nb" ? "nb-NO" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Oslo" });

    // Tegner rutenettet og radene. false når det ikke er noen timer igjen.
    // fetched: når rutenettet ble hentet. Et rutenett eldre enn MAX_AGE_MS, eller hentet fram i tid, tegnes ikke, og
    // seksjonen skjules igjen (varselet det viser, ville vært for gammelt å gå etter).
    function render(data, fetched) {
      if (!data || !data.times || !data.times.length) return false;
      var now = Date.now(), at = Date.parse(fetched);
      if (Number.isFinite(at) && (now - at > MAX_AGE_MS || at > now + 15 * 60000)) { if (box) box.hidden = true; return false; }
      // Bare timer fra nå av (bygget eller datatjenesten kan være noen timer gammelt).
      var first = 0;
      while (first < data.times.length - 1 && data.times[first + 1] <= now) first++;
      if (data.times[first] + 3600000 <= now) return false;
      var cols = [];
      for (var i = first; i < data.times.length; i++) cols.push(i);
      var launch = data.launch, ground = Math.min(data.elevation == null ? launch : data.elevation, launch == null ? Infinity : launch);
      // Høydeaksen starter like under bakken, så høydene som betyr noe, får plassen.
      var base = Math.max(0, Math.floor((ground - 80) / 50) * 50), top = launch != null && launch > 1500 ? 3000 : MTOP;
      var y = function (m) { return Math.round((BOT - ((m - base) / (top - base)) * (BOT - TOP)) * 10) / 10; };
      var rows = [];
      data.heights.forEach(function (h, k) { if (h >= (launch == null ? ground : launch) && h <= top - 100) rows.push({ h: h, k: k }); });
      var launchK = data.heights.indexOf(launch);
      var width = cols.length * CW + 4;

      // Aksen til venstre: høyder, starten og navnene på radene.
      var axis = svg("svg", { class: "windgram__axis", width: AXIS_W, height: Y.end, viewBox: "0 0 " + AXIS_W + " " + Y.end, "aria-hidden": "true" });
      // Terrenget: en rygg opp til starten, som går over i bakken i tegningen.
      if (launch != null) svg("path", { d: "M0," + BOT + " L" + [[0, 0.25], [14, 0.4], [24, 0.35], [40, 0.7], [50, 0.75], [AXIS_W, 1]].map(function (p) {
        return p[0] + "," + (BOT - (BOT - y(launch)) * p[1]).toFixed(1);
      }).join(" L") + " V" + BOT + " Z", class: "windgram__ground" }, axis);
      text(axis, AXIS_W - 4, 10, t("masl"), "windgram__muted", "end");
      for (var m = Math.ceil((ground + 50) / 500) * 500; m <= top - 100; m += 500) text(axis, AXIS_W - 4, y(m) + 4, m, "windgram__muted", "end");
      if (launch != null) text(axis, AXIS_W - 4, y(launch) - 4, t("launchShort"), "windgram__strong", "end");
      [["atLaunch", Y.launch + 20, "windgram__strong"], ["gust", Y.gust + 15], ["thermal", Y.thermal + 15], ["cloudsHigh", Y.clouds + 9, "windgram__small"],
        ["cloudsMid", Y.clouds + 21, "windgram__small"], ["cloudsLow", Y.clouds + 33, "windgram__small"], ["rain", Y.rain + 19]].forEach(function (r) {
        text(axis, AXIS_W - 4, r[1], t(r[0]), r[2] || "windgram__label", "end");
      });

      var chart = svg("svg", { class: "windgram__svg", width: width, height: Y.end, viewBox: "0 0 " + width + " " + Y.end, role: "img", "aria-label": t("chartLabel") });
      for (m = Math.ceil((ground + 50) / 500) * 500; m <= top - 100; m += 500) svg("line", { x1: 0, x2: width, y1: y(m), y2: y(m), class: "windgram__grid" }, chart);
      cols.forEach(function (i, j) {
        var x = 2 + j * CW, cx = x + GUTTER, cw = CW - GUTTER - 1, mid = cx + cw / 2, night = isNight(data.times[i]);
        var g = svg("g", {}, chart);
        // Hver celle i rutenettet.
        rows.forEach(function (row, n) {
          var c = data.cells[i][row.k];
          if (!c) return;
          var lo = n === 0 ? ground : (rows[n - 1].h + row.h) / 2, up = n + 1 < rows.length ? (row.h + rows[n + 1].h) / 2 : top;
          var yt = y(up), yb = y(lo), cls = speedClass(c[1], rules);
          svg("rect", { x: cx, y: yt + 1, width: cw, height: Math.max(1, yb - yt - 2), rx: 3, class: "windgram__cell windgram--" + cls + (night ? " windgram__cell--night" : "") }, g);
          if (yb - yt >= 24 && n > 0) {
            var yc = (yt + yb) / 2;
            svg("path", { d: ARROW, transform: "translate(" + mid + "," + (yc - 4) + ") rotate(" + ((Number(c[0]) + 180) % 360) + ")", class: "windgram__arrow" }, g);
            text(g, mid, yc + 10, Math.round(c[1]), "windgram__value", "middle");
          }
        });
        svg("rect", { x: x, y: Y.light, width: CW, height: 4, class: night ? "windgram__dark" : "windgram__light" }, g);
        // Termikken: en søyle fra bakken gjennom grenselaget, sterk så langt en pilot kan bruke den.
        var th = usableThermal(data.blh[i], data.cloudBase[i], launch);
        var column = function (from, to, cls) {
          var yt = y(Math.min(to, top)), h = y(from) - yt;
          if (h > 0) svg("rect", { x: x + 3, y: yt, width: 5, height: h, rx: Math.min(2, h / 2), class: cls }, g);
        };
        if (th) {
          if (th.capped) column(Math.max(th.top, ground), data.blh[i], "windgram__incloud");
          column(ground, th.top, "windgram__thermal");
        }
        var cb = data.cloudBase[i];
        if (cb != null && cb > base && cb < top) svg("path", { d: CLOUD, transform: "translate(" + (x + 5.5) + "," + y(cb) + ") scale(0.55)", class: "windgram__cloudbase" }, g);
        // Timen, og dagen ved første time og ved midnatt.
        var parts = W.osloParts(data.times[i]);
        text(g, mid, Y.hour, (parts.hour < 10 ? "0" : "") + parts.hour, night ? "windgram__muted" : "windgram__strong", "middle");
        if (j === 0 || parts.hour === 0) {
          text(g, j ? x + 5 : cx, Y.day, parts.date === W.osloParts(now).date ? t("today") : dayName.format(data.times[i]), "windgram__strong");
          if (j > 0) svg("line", { x1: x, x2: x, y1: TOP, y2: Y.end - 4, class: "windgram__midnight" }, g);
        }
        // Ved starten: farge, pil og fart.
        var lw = launchK >= 0 ? data.cells[i][launchK] : null;
        if (lw) {
          svg("rect", { x: cx, y: Y.launch, width: cw, height: 32, rx: 6, class: "windgram__cell windgram--" + speedClass(lw[1], rules) + (night ? " windgram__cell--night" : "") }, g);
          svg("path", { d: ARROW, transform: "translate(" + mid + "," + (Y.launch + 10) + ") rotate(" + ((Number(lw[0]) + 180) % 360) + ")", class: "windgram__arrow" }, g);
          text(g, mid, Y.launch + 27, Math.round(lw[1]), "windgram__value windgram__strong", "middle");
        }
        // Kastene nær bakken.
        var gust = data.gust && data.gust[i];
        if (gust != null) {
          svg("rect", { x: cx, y: Y.gust, width: cw, height: 22, rx: 6, class: "windgram__pill windgram__pill--" + gustClass(gust, rules) }, g);
          text(g, mid, Y.gust + 15, Math.round(gust), "windgram__value windgram__strong", "middle");
        }
        // Termikken over starten, på gult like sterkt som sola.
        svg("rect", { x: cx, y: Y.thermal, width: cw, height: 22, rx: 6, class: "windgram__pill" }, g);
        var sw = data.sun && data.sun[i];
        if (sw) svg("rect", { x: cx, y: Y.thermal, width: cw, height: 22, rx: 6, class: "windgram__sun", "fill-opacity": Math.min(1, sw / 250).toFixed(2) }, g);
        var over = th && th.over != null && th.over >= 100;
        text(g, mid, Y.thermal + 15, over ? th.masl : "–", "windgram__small windgram__strong", "middle");
        if (over && th.capped) svg("path", { d: CLOUD, transform: "translate(" + (cx + cw - 6) + "," + (Y.thermal + 3) + ") scale(0.4)", class: "windgram__cloudbase" }, g);
        // Skyene i tre lag, mørkere for mer.
        var cl = (data.clouds && data.clouds[i]) || [];
        [2, 1, 0].forEach(function (layer, n) {
          svg("rect", { x: cx, y: Y.clouds + n * 12, width: cw, height: 10, rx: 2, class: "windgram__cloudcover", "fill-opacity": ((cl[layer] || 0) / 100 * 0.85).toFixed(2) }, g);
        });
        // Regnet, mm i timen.
        var mm = data.rain && data.rain[i];
        svg("rect", { x: cx, y: Y.rain, width: cw, height: 30, rx: 4, class: "windgram__pill" }, g);
        if (mm > 0) {
          var bh = Math.max(3, Math.min(mm, 3) / 3 * 30);
          svg("rect", { x: cx, y: Y.rain + 30 - bh, width: cw, height: bh, rx: 3, class: "windgram__rainbar" }, g);
        }
        text(g, mid, Y.rain + 25, mm > 0 ? num(mm, 1) : "·", mm > 1 ? "windgram__small windgram__onbar" : "windgram__small", "middle");
        // Hele timen i ord, ved hover.
        var hit = svg("rect", { x: x, y: 0, width: CW, height: Y.end, class: "windgram__hit" }, g);
        svg("title", {}, hit).textContent = t("hourTitle", {
          hour: (parts.hour < 10 ? "0" : "") + parts.hour,
          launch: lw ? FS.DIRECTION_LABELS[W.directionCode(Number(lw[0]))] + " " + Math.round(lw[1]) : "–",
          gust: gust == null ? "–" : Math.round(gust),
          thermal: over ? th.masl + (th.capped ? " " + t("toCloudBase") : "") : "–",
          rain: mm == null ? "–" : num(mm, 1),
        });
      });
      // Bakken og starten over cellene.
      svg("rect", { x: 0, y: y(ground), width: width, height: BOT - y(ground), class: "windgram__ground" }, chart);
      if (launch != null) svg("line", { x1: 0, x2: width, y1: y(launch) - 1, y2: y(launch) - 1, class: "windgram__launch" }, chart);

      var scroll = node("div", "windgram__scroll");
      scroll.tabIndex = 0;
      scroll.setAttribute("role", "region");
      scroll.setAttribute("aria-label", t("region"));
      scroll.appendChild(chart);
      el.replaceChildren(axis, scroll);
      el.hidden = false;
      legend();
      if (box) box.hidden = false;
      return true;
    }

    // Hva fargene, søylene og radene betyr, under tegningen (én gang): fargeskalaen vises alltid, resten og
    // merknadene om radene er foldet under «Slik leser du dette», så de er der for dem som lurer.
    function legend() {
      if (!box || box.querySelector(".windgram__legend")) return;
      var r = rules, wrap = node("div", "windgram__legend");
      var scale = node("ul", "windgram__scale");
      [["calm", t("scaleCalm", { min: r.minWind })], ["ok", t("scaleOk", { min: r.minWind, ok: r.maxWind - 2 })], ["maybe", t("scaleMaybe", { ok: r.maxWind - 2, max: r.maxWind })],
        ["high", t("scaleHigh", { max: r.maxWind, gust: r.maxGust })], ["storm", t("scaleStorm", { gust: r.maxGust })]].forEach(function (s) {
        scale.appendChild(node("li", "windgram__swatch windgram--" + s[0], s[1]));
      });
      wrap.appendChild(scale);
      var keys = node("ul", "windgram__keys");
      [["thermal", "legendThermal"], ["incloud", "legendInCloud"], ["cloud", "legendCloudBase"], ["launch", "legendLaunch"], ["light", "legendLight"], ["dark", "legendDark"], ["arrow", "legendArrow"]].forEach(function (k) {
        var li = keys.appendChild(node("li"));
        li.appendChild(node("span", "windgram__key windgram__key--" + k[0])).setAttribute("aria-hidden", "true");
        li.appendChild(document.createTextNode(t(k[1])));
      });
      var help = wrap.appendChild(node("details", "help-fold"));
      help.appendChild(node("summary", null, FS.t("help.howToRead")));
      help.appendChild(keys);
      help.appendChild(node("p", "windgram__notes", t("notes", { gust: r.maxGust, max: r.maxWind })));
      el.insertAdjacentElement("afterend", wrap);
    }

    var shown = { grid: page, fetched: page.fetched };
    // Rutenettet fra datatjenesten, når det er nyere enn det som vises (eller siden ikke har noe): med en gang, hvert
    // tiende minutt mens siden er synlig, og når den blir synlig igjen. Det som vises, tegnes på nytt hver gang, så
    // timene flytter seg og et rutenett som har blitt for gammelt, fjernes.
    function refresh() {
      if (document.hidden) return;
      render(shown.grid, shown.fetched);
      if (!page.live || typeof fetch !== "function") return;
      fetch(page.live, { credentials: "omit" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          var grid = d && d.sites && d.sites[page.site];
          if (!grid || (shown.fetched && !(Date.parse(d.fetched) > Date.parse(shown.fetched)))) return;
          shown = { grid: grid, fetched: d.fetched };
          render(grid, d.fetched);
        })
        .catch(function () {});
    }
    refresh();
    setInterval(refresh, 10 * 60000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
  }

  globalThis.FlyingSitesWindgram = { speedClass: speedClass, gustClass: gustClass, usableThermal: usableThermal };
  if (typeof document !== "undefined" && document.getElementById) init();
})();
