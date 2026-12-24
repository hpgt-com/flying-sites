// Radene i listen over flysteder.
import { FS, filter, state } from "./state.js";
import { update } from "./update.js";

// --- Filtre og liste ---
export var listEl = document.getElementById("results-list");
export var titleEl = document.getElementById("results-title");
export var noResultsEl = document.getElementById("no-results");
export var windLegendEl = document.getElementById("wind-legend");
export var moreEl = document.getElementById("results-more");
export var LIST_LIMIT = 5;
state.listExpanded = false;
if (moreEl) moreEl.addEventListener("click", function () {
  state.listExpanded = true;
  FS.track("list/show-all");
  update();
  // Fokus på det første stedet som var skjult, så tastatur- og skjermleserbrukere fortsetter der.
  var next = listEl.querySelectorAll("li[data-id]:not([hidden]) button")[LIST_LIMIT];
  if (next) next.focus();
});
// Radene i listen. Bygget skriver bare radene for hjemmeregionen (index.njk), så forsiden ikke vokser med antall
// steder. De andre lages her først når de skal vises, og bare radene som vises, ligger i DOM-en (beslutning 0008).
// Raden er den samme som fra bygget; rosen, retningene og vurderingen fylles inn av update().
export var rows = {};
Array.prototype.forEach.call(listEl.querySelectorAll("li[data-id]"), function (li) { rows[li.getAttribute("data-id")] = li; });
export function rowFor(site) {
  if (rows[site.id]) return rows[site.id];
  var head = FS.h("span", { class: "results__head" }, FS.h("span", { class: "results__name" }, site.name),
    site.elevation ? FS.h("span", { class: "results__elev" }, site.elevation + " " + listEl.getAttribute("data-masl")) : null);
  rows[site.id] = FS.h("li", { "data-id": site.id },
    FS.h("button", { type: "button", class: "results__item", "data-select": site.id },
      FS.h("span", { class: "results__rose", "aria-hidden": "true" }),
      FS.h("span", { class: "results__body" }, head, FS.h("span", { class: "results__place" }, site.municipality || ""),
        FS.h("span", { class: "directions" }))),
    FS.h("a", { class: "results__open", href: site.url, tabindex: "-1" }, listEl.getAttribute("data-tap-again")));
  return rows[site.id];
}

// Overskrifter i listen for steder uten prognose (forslag på) og uten nivå (nivåfilter på).
export var headingEls = {};
["nowind", "unknown"].forEach(function (g) {
  var el = document.createElement("li");
  el.className = "results__group";
  el.hidden = true;
  headingEls[g] = el;
});
export function heading(g, n) {
  var nowind = g === "nowind";
  return FS.frag(
    FS.h("h3", { class: "results__group-title" }, nowind ? FS.t("home.groupNoWind", { n: n }) : FS.t("home.groupNoLevel", { n: n })),
    FS.h("p", { class: "muted" }, nowind ? FS.t("home.groupNoWindText") : FS.t("home.groupNoLevelText", { level: filter.level })));
}
