// Startstedene og retningsbuene på stedssiden.
import { t } from "./text.js";
import { DIRECTIONS, DIRECTION_LABELS } from "./rose.js";

// --- Startsteder på stedssiden og i 3D-visningen ---
// Startsteder med egen posisjon (launches[].lat/lon) får hver sin rose med sine retninger. Hovedstartstedet
// (launch) viser retningene til startsteder uten egen posisjon, eller alle retninger når ingen har det.
// Bare retninger stedet passer for (primary eller possible) tas med, så linjer som «ikke egnet,
// men mulig i svak vind» ikke får farge. Et startsted uten slike retninger tegnes ikke.
// data: { launch, launches, wind_directions }. Gir [{ lat, lon, directions, label, texts }].
export function launchPoints(data) {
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
export function offset(from, bearing, meters) {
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
export function directionArcs(data, options) {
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
export function arrowHead(tip, bearing, size) {
  var base = offset(tip, bearing + 180, size);
  return [tip, offset(base, bearing + 90, size * 0.6), offset(base, bearing - 90, size * 0.6), tip];
}
