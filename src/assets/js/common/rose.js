// Retningene og vindrosen.
import { I18N } from "./text.js";
import { append, svg } from "./dom.js";

export var DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export var DIRECTION_LABELS = I18N.directions.labels;

// Samme stier som rose-makroen i src/_includes/macros.njk.
export var ROSE_PATHS = [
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
export function directionType(site, code) {
  if (site.primary.indexOf(code) !== -1) return "primary";
  if (site.possible.indexOf(code) !== -1) return "possible";
  return "none";
}

// wind (valgfri): { code, rating, edge } fra vindvurderingen. Sektoren vinden kommer fra, fylles med fargen for
// vurderingen, så du ser om vinden treffer en startretning uten en egen pil. Med edge (markørene på forsiden)
// går den fra midten ut til ringen rundt rosen; ellers (kortet) er den «løftet» litt ut.
var LIFT = 8;
// Gir <svg>-elementet.
export function roseSvg(site, size, labels, wind) {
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
