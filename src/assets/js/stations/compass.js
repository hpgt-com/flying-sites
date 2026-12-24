// Vinden mot startretningene på stedet: kompasset og teksten.
import { W, isNum, svgEl, text } from "./base.js";

// Flystedet til en stasjon, fra siden: startretningene (primary, possible) og posisjonen til startstedet
// (lat, lon), og navnet og adressen der siden har dem. Stedssiden har sitt eget sted (site-data), forsiden
// og værsiden alle steder (sites-data). Null for en stasjon
// som ikke står på et flysted, eller et sted siden ikke kjenner.
var sites = null;
export function siteInfo(siteId) {
  var FS = globalThis.FlyingSites;
  if (!siteId || !FS || !FS.readJson) return null;
  if (!sites) {
    sites = {};
    (FS.readJson("sites-data") || []).forEach(function (s) { sites[s.id] = { primary: s.primary, possible: s.possible, lat: s.lat, lon: s.lon, name: s.name, url: s.url, maxWind: s.maxWind == null ? null : s.maxWind, soarMinWind: s.soarMinWind == null ? null : s.soarMinWind }; });
    var one = FS.readJson("site-data"), page = document.getElementById("station-now");
    if (one && page) {
      var dirs = one.wind_directions || {}, launch = one.launch || {};
      sites[page.getAttribute("data-site")] = { primary: dirs.primary, possible: dirs.possible, lat: launch.lat, lon: launch.lon };
    }
  }
  return sites[siteId] || null;
}
export var launchDirs = siteInfo;

// Hvor en stasjon skal vises på et kart: sin egen posisjon fra kilden, ellers startstedet til flystedet (stasjonen
// står ved startstedet), ellers ingen steder ([lat, lon] eller null).
export function position(item) {
  if (isNum(item.lat) && isNum(item.lon)) return [item.lat, item.lon];
  var site = siteInfo(item.site);
  return site && isNum(site.lat) && isNum(site.lon) ? [site.lat, site.lon] : null;
}

// «startretning», «mulig retning» eller «utenfor startretningene»: hvor den målte vinden er på vindrosen til stedet.
export function launchText(dir, dirs) {
  if (!isNum(dir) || !dirs) return "";
  return text("stations.launch_" + globalThis.FlyingSites.directionType({ primary: dirs.primary || [], possible: dirs.possible || [] }, W().directionCode(dir)));
}

// Vindrosen, som på stedssiden: startretningene til stedet i sektorene (alle blanke for en stasjon som ikke
// står på et flysted), med den målte vinden som en pil tvers over i retningen vinden blåser.
export function compass(dir, dirs) {
  var FS = globalThis.FlyingSites, L = FS.DIRECTION_LABELS;
  var svg = svgEl("svg", { class: "rose station-compass", viewBox: "-14 -14 188 188", "aria-hidden": "true" });
  FS.DIRECTIONS.forEach(function (code, i) {
    var type = dirs ? FS.directionType({ primary: dirs.primary || [], possible: dirs.possible || [] }, code) : "none";
    svgEl("path", { d: FS.ROSE_PATHS[i], class: "sector sector--" + type }, svg);
  });
  [["N", 80, 0], ["E", 166, 80], ["S", 80, 160], ["W", -6, 80]].forEach(function (p) {
    svgEl("text", { class: "station-compass__label", x: p[1], y: p[2] }, svg).textContent = L[p[0]];
  });
  if (isNum(dir)) {
    var g = svgEl("g", { transform: "rotate(" + Math.round(dir) + " 80 80)" }, svg);
    // Pilen to ganger: bred i kortfargen under, så den skiller seg ut på både blanke og fylte sektorer.
    ["station-compass__halo", "station-compass__arrow"].forEach(function (cls) {
      var a = svgEl("g", { class: cls }, g);
      svgEl("line", { x1: 80, y1: 36, x2: 80, y2: 108 }, a);
      svgEl("path", { d: "M80 130l-11-23h22z" }, a);
    });
  } else {
    svgEl("circle", { cx: 80, cy: 80, r: 9, class: "rose__center" }, svg);
  }
  return svg;
}
