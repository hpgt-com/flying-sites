// Grafen over vinden de siste timene, med varselet for de neste.
import { W, isNum, make, svgEl, text } from "./base.js";
import { value, windText } from "./data.js";

// Rader fra historikken med middelvind: [time ms, dir, speed, gust, min, temperature], eldste først.
export function chartRows(item) {
  return item.history.filter(function (r) { return isNum(r[2]); })
    .map(function (r) { return [Date.parse(r[0]), r[1], r[2], isNum(r[3]) ? r[3] : null, isNum(r[4]) ? r[4] : null, isNum(r[5]) ? r[5] : null]; });
}

// Skalaen på grafen: 0 opp til et rundt tall over det høyeste kastet, med 2, 5 eller 10 m/s mellom linjene.
export function scale(max) {
  var step = max <= 8 ? 2 : max <= 20 ? 5 : 10;
  return { top: Math.max(4, Math.ceil(max / step) * step), step: step };
}

// Én måling i ord, for verktøytipset og for skjermlesere: «kl. 14.05: SV 225°, 4,4 m/s, kast 7,2, min 2».
function rowText(r) {
  var wind = windText({ wind: { dir: r[1], speed: r[2], gust: r[3] } });
  return text("stations.at", { time: W().formatClock(r[0]) }) + ": " + wind + (isNum(r[4]) ? text("stations.min", { min: value(r[4]) }) : "") +
    (isNum(r[5]) ? ", " + value(r[5]) + " °C" : "");
}

// De siste timene som en graf: spennet fra den laveste vinden til kastene som et lyst bånd, middelvinden som en
// linje på det, hvor vinden kom fra som piler langs toppen, og timene langs bunnen. Peker og piltaster viser hver
// måling med tallene. Hull på mer enn 20 minutter uten målinger står åpne.
// fc (valgfri, «Målt mot varslet» på værsiden): prognosen, [{ time, speed, gust }], tegnet stiplet, med en linje
// ved den siste målingen; timene før den er det prognosen sa da. Prognosen er per time og gjelder fra sin tid.
export function chart(item, periodMinutes, fc) {
  var rows = chartRows(item);
  if (rows.length < 2) return null;
  fc = (fc || []).filter(function (p) { return p && isNum(p.speed); });
  var Wd = 320, H = 150, left = 26, right = 8, top = 22, bottom = 20;
  var tLast = rows[rows.length - 1][0];
  var t0 = Math.min(rows[0][0], tLast - 3600000);
  var t1 = fc.length ? Math.max(tLast, fc[fc.length - 1].time + 3600000) : tLast;
  var high = Math.max.apply(null, rows.map(function (r) { return isNum(r[3]) ? r[3] : r[2]; })
    .concat(fc.map(function (p) { return isNum(p.gust) ? p.gust : p.speed; })));
  var sc = scale(high);
  var x = function (t) { return left + (t - t0) / Math.max(1, t1 - t0) * (Wd - left - right); };
  var y = function (v) { return H - bottom - v / sc.top * (H - top - bottom); };
  var f = function (n) { return n.toFixed(1); };

  // Temperaturen, når stasjonen sender den, i en egen stripe under på den samme tidslinjen (egen skala i °C, så
  // grafen aldri har to skalaer ved siden av hverandre).
  var temps = rows.filter(function (r) { return isNum(r[5]); });
  var tTop = H + 14, tH = 44, Ht = temps.length >= 2 ? tTop + tH + 6 : H;
  var svg = svgEl("svg", { class: "station-graph__svg", viewBox: "0 0 " + Wd + " " + Ht, tabindex: "0", role: "img" });
  // Perioden endringen regnes over (værsiden), som et lyst område til høyre.
  if (periodMinutes) {
    var p0 = Math.max(t0, tLast - periodMinutes * 60000);
    svgEl("rect", { class: "station-graph__period", x: f(x(p0)), y: top, width: f(x(tLast) - x(p0)), height: H - top - bottom }, svg);
  }
  // Linjene i skalaen, med m/s til venstre.
  for (var v = 0; v <= sc.top; v += sc.step) {
    svgEl("line", { class: v ? "station-graph__grid" : "station-graph__base", x1: left, x2: Wd - right, y1: f(y(v)), y2: f(y(v)) }, svg);
    svgEl("text", { class: "station-graph__ylabel", x: left - 5, y: f(y(v) + 4) }, svg).textContent = String(v);
  }
  // Hele timer langs bunnen (timen i Oslo; hele timer er de samme i UTC).
  for (var h = Math.ceil(t0 / 3600000) * 3600000; h <= t1; h += 3600000) {
    if (x(h) - left < 8) continue;
    svgEl("line", { class: "station-graph__tick", x1: f(x(h)), x2: f(x(h)), y1: H - bottom, y2: H - bottom + 4 }, svg);
    var hour = W().osloParts(h).hour;
    svgEl("text", { class: "station-graph__xlabel", x: f(x(h)), y: H - 4 }, svg).textContent = (hour < 10 ? "0" : "") + hour;
  }
  // Serier av målinger uten lange hull.
  var runs = [[rows[0]]];
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] - rows[i - 1][0] > 20 * 60000) runs.push([]);
    runs[runs.length - 1].push(rows[i]);
  }
  runs.forEach(function (run) {
    var upper = run.map(function (r) { return f(x(r[0])) + "," + f(y(isNum(r[3]) ? r[3] : r[2])); });
    var lower = run.slice().reverse().map(function (r) { return f(x(r[0])) + "," + f(y(isNum(r[4]) ? r[4] : r[2])); });
    if (run.length > 1) svgEl("polygon", { class: "station-graph__band", points: upper.concat(lower).join(" ") }, svg);
    svgEl(run.length > 1 ? "polyline" : "circle", run.length > 1
      ? { class: "station-graph__mean", points: run.map(function (r) { return f(x(r[0])) + "," + f(y(r[2])); }).join(" ") }
      : { class: "station-graph__dot", cx: f(x(run[0][0])), cy: f(y(run[0][2])), r: 2 }, svg);
  });
  if (temps.length >= 2) {
    var tv = temps.map(function (r) { return r[5]; });
    var lo = Math.floor(Math.min.apply(null, tv)), hi = Math.ceil(Math.max.apply(null, tv));
    if (hi - lo < 2) { lo -= 1; hi += 1; }
    var ty = function (v) { return tTop + tH - (v - lo) / (hi - lo) * tH; };
    svgEl("text", { class: "station-graph__ttitle", x: left, y: tTop - 4 }, svg).textContent = text("stations.tempTitle");
    [lo, hi].forEach(function (v) {
      svgEl("line", { class: "station-graph__grid", x1: left, x2: Wd - right, y1: f(ty(v)), y2: f(ty(v)) }, svg);
      svgEl("text", { class: "station-graph__ylabel", x: left - 5, y: f(ty(v) + 4) }, svg).textContent = value(v) + "°";
    });
    var truns = [[temps[0]]];
    for (var k = 1; k < temps.length; k++) {
      if (temps[k][0] - temps[k - 1][0] > 20 * 60000) truns.push([]);
      truns[truns.length - 1].push(temps[k]);
    }
    truns.forEach(function (run) {
      if (run.length > 1) svgEl("polyline", { class: "station-graph__temp", points: run.map(function (r) { return f(x(r[0])) + "," + f(ty(r[5])); }).join(" ") }, svg);
    });
  }
  // Prognosen som trapper (hver time gjelder for timen), stiplet: middelvinden og, lysere, kastene. Timene før
  // den siste målingen (det prognosen sa da) ligger over målingene, til sammenligning.
  if (fc.length) {
    var steps = function (key) {
      return fc.filter(function (p) { return isNum(p[key]); }).map(function (p) {
        var a = Math.max(p.time, t0), b = p.time + 3600000;
        return b <= a ? "" : f(x(a)) + "," + f(y(p[key])) + " " + f(x(b)) + "," + f(y(p[key]));
      }).filter(Boolean).join(" ");
    };
    svgEl("polyline", { class: "station-graph__fc-gust", points: steps("gust") }, svg);
    svgEl("polyline", { class: "station-graph__fc", points: steps("speed") }, svg);
    svgEl("line", { class: "station-graph__now", x1: f(x(tLast)), x2: f(x(tLast)), y1: top - 4, y2: H - bottom }, svg);
  }
  // Hvor vinden kom fra, én pil per halvtime (målingen nærmest midten av den).
  for (var a = t0; a < t1; a += 1800000) {
    var mid = Math.min(a + 900000, t1), best = null;
    rows.forEach(function (r) { if (isNum(r[1]) && r[0] >= a && r[0] < a + 1800000 && (!best || Math.abs(r[0] - mid) < Math.abs(best[0] - mid))) best = r; });
    if (best) svgEl("path", { class: "station-graph__arrow", d: "M0 -6l4 9-4-2.5-4 2.5z",
      transform: "translate(" + f(x(best[0])) + " 10) rotate(" + Math.round(best[1] + 180) + ")" }, svg);
  }
  // Målingen som vises med peker eller taster.
  var cross = svgEl("line", { class: "station-graph__cross", y1: top - 4, y2: Ht > H ? Ht - 6 : H - bottom, visibility: "hidden" }, svg);
  var dot = svgEl("circle", { class: "station-graph__focus", r: 4, visibility: "hidden" }, svg);

  var means = rows.map(function (r) { return r[2]; });
  var hours = Math.max(1, Math.round((tLast - t0) / 3600000));
  svg.setAttribute("aria-label", text("stations.chartLabel", { hours: hours, lo: value(Math.min.apply(null, means)),
    hi: value(Math.max.apply(null, means)), gust: value(high) }) + " " + text("stations.chartKeys"));

  var wrap = make("figure", "station-graph");
  var tip = make("p", "station-graph__tip");
  tip.setAttribute("aria-live", "polite");
  tip.hidden = true;
  var legend = make("figcaption", "station-graph__legend");
  legend.append(make("span", "station-graph__key station-graph__key--mean", text("stations.legendMean")),
    make("span", "station-graph__key station-graph__key--band", text("stations.legendBand")));
  if (temps.length >= 2) legend.appendChild(make("span", "station-graph__key station-graph__key--temp", text("stations.tempTitle")));
  wrap.append(svg, tip, legend);

  var index = -1;
  function show(n) {
    index = Math.max(0, Math.min(rows.length - 1, n));
    var r = rows[index], cx = f(x(r[0]));
    cross.setAttribute("x1", cx); cross.setAttribute("x2", cx);
    dot.setAttribute("cx", cx); dot.setAttribute("cy", f(y(r[2])));
    cross.setAttribute("visibility", "visible"); dot.setAttribute("visibility", "visible");
    tip.textContent = rowText(r);
    tip.hidden = false;
    var share = x(r[0]) / Wd;
    tip.style.left = (share * 100).toFixed(1) + "%";
    tip.style.transform = "translateX(-" + Math.round(Math.min(100, Math.max(0, (share - 0.15) / 0.7 * 100))) + "%)";
  }
  function hide() {
    index = -1;
    cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden");
    tip.hidden = true;
  }
  function nearest(clientX) {
    var box = svg.getBoundingClientRect(), t = t0 + ((clientX - box.left) / box.width * Wd - left) / (Wd - left - right) * (t1 - t0), best = 0;
    rows.forEach(function (r, n) { if (Math.abs(r[0] - t) < Math.abs(rows[best][0] - t)) best = n; });
    return best;
  }
  svg.addEventListener("pointermove", function (e) { show(nearest(e.clientX)); });
  svg.addEventListener("pointerdown", function (e) { show(nearest(e.clientX)); });
  svg.addEventListener("pointerleave", function () { if (document.activeElement !== svg) hide(); });
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
    if (e.key === "Home") show(0);
    else if (e.key === "End") show(rows.length - 1);
    else if (e.key === "Escape") hide();
    else if (step) show(index < 0 ? rows.length - 1 : index + step);
    else return;
    e.preventDefault();
  });
  return wrap;
}
