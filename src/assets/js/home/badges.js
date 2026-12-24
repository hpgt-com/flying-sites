// Småting listen, kortet og dagsplanen deler: merkelapper, symboler, farger og elementer.
import { FS, filter } from "./state.js";

// Startretningene til stedet som merker (en liste med elementer).
export function directionBadges(site) {
  return FS.DIRECTIONS.filter(function (code) { return FS.directionType(site, code) !== "none"; })
    .map(function (code) {
      var active = filter.directions.indexOf(code) !== -1 ? " direction--active" : "";
      return FS.h("span", { class: "direction direction--" + FS.directionType(site, code) + active }, FS.DIRECTION_LABELS[code]);
    });
}

// Nivå, kategorier og status for gjennomgang som merkelapper (en liste med elementer).
export function tags(site) {
  var tag = function (cls, text) { return FS.h("span", { class: cls }, text); };
  var list = [site.level ? tag("tag", site.level) : tag("tag tag--missing", FS.t("home.levelNotSet"))];
  if (site.trainingSite) list.push(tag("tag", FS.t("home.trainingSite")));
  site.categories.forEach(function (c) { list.push(tag("tag", FS.t("categories." + c))); });
  if (!site.reviewed) list.push(tag("tag tag--warning", FS.t("home.notReviewed")));
  return list;
}
export var ICONS = { ok: "✓", maybe: "?", high: "!", no: "×", dark: "☾" };
export function domEl(tag, className, text) {
  var n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = String(text);
  return n;
}
export var BAR_COLORS = { ok: "var(--wind-ok)", maybe: "var(--wind-maybe)", high: "var(--wind-high)", no: "var(--wind-no)", dark: "var(--wind-dark)" };
