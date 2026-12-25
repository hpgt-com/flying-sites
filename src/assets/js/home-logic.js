// Logikken på forsiden uten DOM: søk, filtrene, oppsummeringen av vurderingene, tekstene for tider og
// vinduer, og tilstanden i URL-hashen. Brukes av home.js. Ren, så den kan testes (test/home-logic.test.js).
// Lastes som et vanlig skript etter wind.js og eksponeres som window.FlyingSitesHome.
(function () {
  "use strict";

  var W = globalThis.FlyingSitesWind;
  var DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  var LEVELS = ["PP2", "PP3", "PP4", "PP5"];
  var HOUR = 3600000, DAY = 24 * HOUR;

  // Tekster fra ordboka for sidens språk (FlyingSites.t i common.js). Testene setter dem med useText.
  var text = function (key, vars) {
    var FS = globalThis.FlyingSites;
    return FS && FS.t ? FS.t(key, vars) : key;
  };
  function useText(fn) { text = fn; }
  function lang() {
    var FS = globalThis.FlyingSites;
    return (FS && FS.lang) || "nb";
  }
  var formatters = {};
  function dayFormat(style) {
    var key = lang() + style;
    return formatters[key] || (formatters[key] = new Intl.DateTimeFormat(lang() === "nb" ? "nb-NO" : "en-GB", { weekday: style, timeZone: "Europe/Oslo" }));
  }

  // --- Søk på navn og sted ---
  // Små bokstaver og uten aksenter. Æ, ø og å kan skrives på alle vanlige måter uten norsk tastatur:
  // «kvaefjord» og «kvafjord» finner Kvæfjord, «hoegfjellet» og «hogfjellet» Høgfjellet, «blaahatten» og
  // «blahatten» Blåhatten. Navn og søk normaliseres likt (æ, ae → a; ø, oe → o; å, aa → a),
  // så det kan gi et ekstra treff, men aldri miste ett. Mellomrom og bindestreker teller ikke. Treffer hvor som helst
  // i navnet («solli» → Sollifjellet), eller i kommunen eller regionen («kvæfjord», «lofoten»). Navn
  // og steder sjekkes hver for seg, så et søk ikke kan treffe over skjøten mellom dem.
  function searchKey(s) {
    return String(s || "").toLowerCase()
      .replace(/æ/g, "a").replace(/ø/g, "o").replace(/å/g, "a")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[\s\-–]+/g, "")
      .replace(/ae/g, "a").replace(/oe/g, "o").replace(/aa/g, "a");
  }
  // Nøklene et sted finnes på: navnet og stedene (kommune, region).
  function searchKeys(site) {
    return [site.name].concat(site.places || []).map(searchKey);
  }
  function nameMatches(site, q) {
    var key = searchKey(q);
    return !key || site.searchKeys.some(function (k) { return k.indexOf(key) !== -1; });
  }

  // "match", "unknown", "nowind" eller "no" for et sted mot filtrene ({ directions, level, category, q }). Nivåfilteret
  // viser steder for valgt nivå og lavere (en PP3-pilot kan fly PP2-steder). Steder uten registrert nivå
  // skjules ikke, men får "unknown" og vises for seg, siden de fleste steder ikke har nivå ennå og et tomt
  // resultat ellers ville sett ut som «ingen steder». Med forslag fra varselet på (o.suggest, «Vis bare steder
  // som kan passe») dempes steder vurdert til «Passer ikke» eller «For mye vind» (o.assessment), som når man velger
  // retning. «Kan passe» og «Usikkert» blir stående. Steder uten varsel (o.windAssessed, men ingen vurdering)
  // forsvinner ikke, men får "nowind" og vises for seg under «Mangler varsel – ikke vurdert». o.ignoreSuggest
  // ser bort fra forslagsbryteren (til tellingen av hva de andre filtrene gir).
  function matchSite(site, filter, o) {
    o = o || {};
    if (!nameMatches(site, filter.q)) return "no";
    var suggesting = o.suggest && !o.ignoreSuggest;
    if (suggesting && o.assessment && (o.assessment.rating === "no" || o.assessment.rating === "high" || o.assessment.rating === "dark")) return "no";
    if (filter.directions.length && !filter.directions.some(function (d) { return site.primary.indexOf(d) !== -1 || site.possible.indexOf(d) !== -1; })) return "no";
    if (filter.category && site.categories.indexOf(filter.category) === -1) return "no";
    if (filter.level && site.level && LEVELS.indexOf(site.level) > LEVELS.indexOf(filter.level)) return "no";
    if (suggesting && o.windAssessed && !o.assessment) return "nowind";
    if (filter.level && !site.level) return "unknown";
    return "match";
  }

  // --- Oppsummeringen av vurderingene ---
  // Vurderingene av stedene i ids ({ id: assessment }) summert: hvor mange som fikk hver vurdering, hvorfor de som
  // ikke passet, ikke gjorde det, den vanligste vindretningen, og median, laveste og høyeste vind. total: hvor mange
  // steder det er i alt, så oppsummeringen vet at lista er filtrert. null uten noen vurdering.
  function summarize(assessments, ids, total) {
    var list = ids.filter(function (id) { return assessments[id]; }).map(function (id) { return assessments[id]; });
    if (!list.length) return null;
    var dirs = {}, speeds = [], maxGust = null;
    var counts = { ok: 0, maybe: 0, high: 0, no: 0, dark: 0 }, highByGust = 0, highByLocal = 0, noByRain = 0;
    list.forEach(function (a) {
      var code = W.directionCode(a.wind.dir);
      dirs[code] = (dirs[code] || 0) + 1;
      speeds.push(a.wind.speed);
      if (a.wind.gust != null && (maxGust == null || a.wind.gust > maxGust)) maxGust = a.wind.gust;
      counts[a.rating]++;
      // Årsak fra koden (wind.js), ikke teksten, så det virker på alle språk.
      if (a.rating === "high") {
        if (a.codes[0] === "gust") highByGust++;
        else if (a.codes[0] === "overSiteLimit") highByLocal++;
      }
      if (a.rating === "no" && a.codes[0] === "rain") noByRain++;
    });
    speeds.sort(function (x, y) { return x - y; });
    var mainDir = Object.keys(dirs).sort(function (x, y) { return dirs[y] - dirs[x]; })[0];
    return { counts: counts, total: list.length, missing: ids.length - list.length, filtered: ids.length < total, highByGust: highByGust, highByLocal: highByLocal, noByRain: noByRain,
      dir: mainDir, speed: speeds[Math.floor(speeds.length / 2)], minSpeed: speeds[0], maxSpeed: speeds[speeds.length - 1], gust: maxGust };
  }
  // true når ingen steder passer, og mørket er hovedgrunnen: da er svaret når det neste gang kan passe.
  function mostlyDark(sum) {
    var c = sum.counts;
    return c.ok + c.maybe === 0 && c.dark > 0 && c.dark >= c.high + c.no;
  }
  // Hvorfor ingen steder passer: regn, kast, vind eller retningen, det som stoppet flest av dem.
  function noneReason(sum, rules) {
    var c = sum.counts;
    if (mostlyDark(sum)) return text("summary.reasonDark");
    if (sum.noByRain >= c.high && sum.noByRain >= c.no - sum.noByRain) return text("summary.reasonRain");
    if (c.high >= c.no) {
      return sum.highByGust > c.high / 2
        ? text("summary.reasonGust", { limit: rules.maxGust })
        : text("summary.reasonWind", { limit: rules.maxWind });
    }
    return text("summary.reasonDirection");
  }

  // «SV 5 m/s, kast 9, regn 1,2 mm (målt)». labels: retningsnavnene etter kode (FlyingSites.DIRECTION_LABELS).
  function windText(wind, rules, labels) {
    return labels[W.directionCode(wind.dir)] + " " + Math.round(wind.speed) + " m/s, " +
      (wind.gust != null ? text("wind.gust", { g: Math.round(wind.gust) }) : text("wind.gustUnknown")) +
      (wind.rain != null && wind.rain >= rules.rainMaybe ? ", " + text("wind.rain", { rain: W.formatRain(wind.rain) }) : "") +
      (wind.measured ? " (" + text("home.measured") + ")" : "");
  }

  // --- Tider ---
  // «i dag kl. 08:47», eller «16.10 kl. 23:47» for en annen dag.
  function whenText(iso, now) {
    var ms = Date.parse(iso);
    var today = W.osloParts(now).date, day = W.osloParts(ms).date;
    return (day === today ? text("wind.today") : day.slice(8, 10) + "." + day.slice(5, 7)) + " " + text("wind.at", { time: W.formatClock(ms) });
  }
  // «kl. 17.00», «i morgen kl. 09.00» eller «søn. kl. 13.00» for varseltimen ved index (home.js sier «nå» selv).
  function whenLabel(forecast, index, now) {
    var ms = Date.parse(forecast.times[index]);
    var day = W.osloParts(ms).date, today = W.osloParts(now).date, time = W.formatClock(ms);
    if (day === today) return text("home.whenToday", { time: time });
    if (day === W.osloParts(now + DAY).date) return text("home.whenTomorrow", { time: time });
    return text("home.whenDay", { day: dayFormat("short").format(ms).replace(/\.$/, "") + ".", time: time });
  }
  // Dagen vindusstripen til et sted viser: i dag, eller i morgen fra kl. 20 norsk tid eller når resten av dagen er natt
  // der (isNight i wind.js), som fra midt på ettermiddagen i mørketida.
  function stripDate(now, site) {
    var p = W.osloParts(now);
    var rest = (24 - p.hour) * HOUR - now % HOUR;
    var over = p.hour >= 20 || (site && site.lat != null && W.isNight(now, rest, site.lat, site.lon));
    return over ? W.osloParts(now + DAY).date : p.date;
  }
  function hourLabel(ms) { var h = W.osloParts(ms).hour; return (h < 10 ? "0" : "") + h; }
  // «08–13» for et vindu ({ start, end }), eller «08.40–13.00» når det ikke er hele timer (vinduene klippes der natta
  // slutter og begynner). Et vindu til midnatt slutter på «24».
  function windowHours(w) {
    var label = w.start % HOUR || w.end % HOUR ? W.formatClock : hourLabel;
    return label(w.start) + "–" + label(w.end).replace(/^00(?=$|\D00$)/, "24");
  }
  // «08–13 kan passe» for et vindu ({ start, end, rating }).
  function windowText(w) { return windowHours(w) + " " + W.RATINGS[w.rating].label.toLowerCase(); }
  // Rekkefølgen på to vinduer: den første dagen først, og samme dag «Kan passe» før «Usikkert», så den tidligste starten.
  // null (ingen vindu) kommer sist.
  function compareWindows(a, b) {
    if (!a || !b) return (a ? 0 : 1) - (b ? 0 : 1);
    var dayA = W.osloParts(a.start).date, dayB = W.osloParts(b.start).date;
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    return W.RATINGS[a.rating].order - W.RATINGS[b.rating].order || a.start - b.start;
  }
  // Neste vindu blant stedene etter at (compareWindows), som { site, start, end, rating }, eller null. Ved likhet vinner
  // stedet som står først. windowsFor(site) gir vinduene til stedet per dag (wind.js dayWindows).
  function nextWindow(sites, at, windowsFor) {
    var best = null;
    sites.forEach(function (site) {
      var days = windowsFor(site);
      if (!days) return;
      Object.keys(days).forEach(function (date) {
        days[date].forEach(function (w) {
          if (w.start <= at) return;
          var next = { site: site, start: w.start, end: w.end, rating: w.rating };
          if (compareWindows(next, best) < 0) best = next;
        });
      });
    });
    return best;
  }
  // «Neste mulige vindu: Dale lørdag kl. 08–13, kan passe.», eller at varselet ikke har noe.
  function nextWindowText(best, now) {
    if (!best) return text("summary.noNextWindow");
    var p = W.osloParts(best.start);
    var day = p.date === W.osloParts(now).date ? text("home.windowsToday").toLowerCase()
      : p.date === W.osloParts(now + DAY).date ? text("home.windowsTomorrow").toLowerCase() : dayFormat("long").format(best.start);
    return text("summary.nextWindow", { site: best.site.name, day: day, hours: windowHours(best), rating: W.RATINGS[best.rating].label.toLowerCase() });
  }
  // Det samme kort, til pillen på kartet: «kan passe i morgen 08.40», «usikkert lør. 09.00», eller «ingen vindu i varselet».
  function nextWindowShort(best, now) {
    if (!best) return text("home.nextNone");
    var date = W.osloParts(best.start).date;
    var vars = { rating: W.RATINGS[best.rating].label.toLowerCase(), time: W.formatClock(best.start), day: dayFormat("short").format(best.start).replace(/\.$/, "") };
    return text(date === W.osloParts(now).date ? "home.nextToday" : date === W.osloParts(now + DAY).date ? "home.nextTomorrow" : "home.nextDay", vars);
  }
  // «lør. 09–13 kan passe» for det neste vinduet til ett sted, etter stripen i listen.
  function nextWindowDay(w) { return dayFormat("short").format(w.start).replace(/\.$/, "") + ". " + windowText(w); }

  // --- Tilstanden i URL-hashen ---
  // «direction=W,NW&level=PP3&wind=3&forslag=1&q=solli&site=sollifjellet» for tilstanden: filter { directions, level,
  // category, q }, windSlot («0» nå, timer fram, eller «off»), windOn (et varsel som ikke er for gammelt), suggest og
  // valgt sted. Tiden utelates når den er nå, forslaget når vinden er av, så en vanlig visning gir en
  // tom hash.
  function hashFor(state) {
    var params = new URLSearchParams();
    var filter = state.filter;
    if (filter.directions.length) params.set("direction", filter.directions.join(","));
    ["level", "category"].forEach(function (type) { if (filter[type]) params.set(type, filter[type]); });
    if (state.windOn && state.windSlot !== "0") params.set("wind", state.windSlot);
    if (state.suggest && state.windSlot !== "off") params.set("forslag", "1");
    if (filter.q.trim()) params.set("q", filter.q.trim());
    if (state.site) params.set("site", state.site);
    return params.toString();
  }
  // --- Listen, tidslinjen og dagsplanen ---
  // Stedene som vises, i rekkefølgen i listen. Steder uten prognose og uten nivå kommer sist. Med vind på sorteres hver
  // gruppe etter vurdering, ellers som fra bygget (alfabetisk). Ved lik vurdering kommer hjemmeregionen først, det
  // området kartet åpner over, og steder i mørket sorteres etter når de neste gang kan passe (nextFor).
  var GROUP_ORDER = { match: 0, nowind: 1, unknown: 2 };
  function sortSites(sites, o) {
    var order = {};
    sites.forEach(function (s, i) { order[s.id] = i; });
    var group = function (s) { return GROUP_ORDER[o.matchById[s.id]] || 0; };
    return sites.filter(function (s) { return o.matchById[s.id] !== "no"; }).sort(function (a, b) {
      var ra = o.assessments && o.assessments[a.id], rb = o.assessments && o.assessments[b.id];
      return group(a) - group(b) ||
        (ra ? W.RATINGS[ra.rating].order : 9) - (rb ? W.RATINGS[rb.rating].order : 9) ||
        (a.region === o.homeRegion ? 0 : 1) - (b.region === o.homeRegion ? 0 : 1) ||
        (ra && rb && ra.rating === "dark" && rb.rating === "dark" ? compareWindows(o.nextFor(a), o.nextFor(b)) : 0) ||
        order[a.id] - order[b.id];
    });
  }

  // Sporet på tidslinjen, i timer fra nå: { total, steps: [{ from, to, rating }], coarse, midnights: [{ hours, ms }] }.
  // rating er den beste vurderingen blant stedene (null uten varsel), coarse der varselet går over til et tidspunkt hver
  // 6. time (null når det ikke gjør det), og midnights hver midnatt i Norge, uansett hvor den faller mellom tidspunktene.
  function timeline(forecast, ahead, sites, rules) {
    var stepHours = function (a) { return W.stepAt(forecast.times, a.index) / HOUR; };
    var last = ahead[ahead.length - 1], coarse = null, midnights = [];
    var steps = ahead.map(function (a) {
      var best = null, ms = Date.parse(forecast.times[a.index]), step = stepHours(a);
      sites.forEach(function (site) {
        var wind = W.windAt(forecast, site.id, a.index);
        if (!wind) return;
        var r = W.rateAt(site, wind, rules, ms, step * HOUR).rating;
        if (!best || W.RATINGS[r].order < W.RATINGS[best].order) best = r;
      });
      if (step > 1 && coarse === null) coarse = a.hours;
      return { from: a.hours, to: a.hours + step, rating: best };
    });
    var start = Date.parse(forecast.times[ahead[0].index]);
    for (var h = 1; h <= last.hours; h++) {
      if (W.osloParts(start + h * HOUR).hour === 0) midnights.push({ hours: h, ms: start + h * HOUR });
    }
    return { total: last.hours + stepHours(last), steps: steps, coarse: coarse, midnights: midnights };
  }

  // Stedene med et vindu igjen på en dag, de med flest timer som passer først: good har minst ett vindu som kan passe,
  // unsure bare usikre. perSite: [{ site, days: { dato: vinduer } }].
  function dayPlan(perSite, date, now) {
    var entries = perSite.map(function (e) {
      var windows = (e.days[date] || []).filter(function (w) { return w.end > now; });
      var hours = function (rating) { return windows.reduce(function (n, w) { return n + (w.rating === rating ? (w.end - w.start) / HOUR : 0); }, 0); };
      return { site: e.site, windows: windows, ok: hours("ok"), maybe: hours("maybe") };
    }).filter(function (e) { return e.windows.length; });
    entries.sort(function (a, b) { return b.ok - a.ok || b.maybe - a.maybe || a.site.name.localeCompare(b.site.name); });
    return { good: entries.filter(function (e) { return e.ok; }), unsure: entries.filter(function (e) { return !e.ok; }) };
  }

  // Hashen lest tilbake: { directions (bare kjente koder), level, category, wind, suggest, q, site }. Ukjente nivåer,
  // kategorier og steder må kalleren sjekke mot siden.
  function parseHash(hash) {
    var params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    return {
      directions: (params.get("direction") || "").split(",").filter(function (d) { return DIRECTIONS.indexOf(d) !== -1; }),
      level: params.get("level") || "", category: params.get("category") || "",
      wind: params.get("wind") || "0", suggest: params.get("forslag") === "1",
      q: params.get("q") || "", site: params.get("site") || null,
    };
  }

  // --- Navnene på kartet (home/names.js) ---
  function overlaps(a, b) { return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }

  // Hvor hvert navn får stå. labels: [{ ring, name }] som rektangler, viktigst først. obstacles: det navnene ikke skal
  // dekke, ringene medregnet. Gir "below", "above" eller "hidden" for hvert navn.
  function placeNames(labels, obstacles) {
    var taken = obstacles.slice();
    return labels.map(function (l) {
      var height = l.name.bottom - l.name.top, gap = l.name.top - l.ring.bottom;
      var above = { left: l.name.left, right: l.name.right, top: l.ring.top - gap - height, bottom: l.ring.top - gap };
      var spots = [["below", l.name], ["above", above]];
      for (var i = 0; i < spots.length; i++) {
        var box = spots[i][1];
        if (!taken.some(function (t) { return t !== l.ring && overlaps(box, t); })) { taken.push(box); return spots[i][0]; }
      }
      return "hidden";
    });
  }

  globalThis.FlyingSitesHome = {
    searchKey: searchKey, searchKeys: searchKeys, nameMatches: nameMatches, matchSite: matchSite, LEVELS: LEVELS,
    summarize: summarize, noneReason: noneReason, windText: windText,
    whenText: whenText, whenLabel: whenLabel, stripDate: stripDate, hourLabel: hourLabel, windowHours: windowHours, windowText: windowText,
    mostlyDark: mostlyDark, compareWindows: compareWindows, nextWindow: nextWindow, nextWindowText: nextWindowText,
    nextWindowShort: nextWindowShort, nextWindowDay: nextWindowDay, sortSites: sortSites, timeline: timeline, dayPlan: dayPlan, hashFor: hashFor, parseHash: parseHash, placeNames: placeNames, useText: useText,
  };
})();
