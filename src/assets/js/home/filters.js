// Filtrene og panelet deres.
import { FS, W, filter, state } from "./state.js";
import { whenLabel } from "./forecast.js";
import { searchEl } from "./search.js";
import { writeHash } from "./hash.js";
import { update } from "./update.js";

// «Filter»-knappen: hvor mange filtre som er valgt, som et antall. Den åpner retning, nivå, kategori og «Bare steder
// som kan passe» som et panel fra bunnen av skjermen (mobil) eller brettet ut under (PC). «Vis 12 flysteder»,
// bakgrunnen og Esc lukker det igjen.
var filtersToggle = document.getElementById("filters-toggle");
var filtersMore = document.getElementById("filters-more");
var filtersDone = document.getElementById("filters-done");
var filtersBackdrop = document.getElementById("filters-backdrop");
var filtersClose = document.getElementById("filters-close");
var filtersReset = document.getElementById("filters-reset");
var chipsEl = document.getElementById("filter-chips");
var directionChosenEl = document.getElementById("direction-chosen");
var DESKTOP = window.matchMedia("(min-width: 1100px)");
export function updateFiltersToggle(shown) {
  if (!filtersToggle) return;
  var n = (filter.directions.length ? 1 : 0) + (filter.level ? 1 : 0) + (filter.category ? 1 : 0) + (state.suggest ? 1 : 0);
  var count = filtersToggle.querySelector(".filters-toggle__count");
  count.textContent = n ? String(n) : "";
  count.hidden = !n;
  if (filtersReset) filtersReset.hidden = !n;
  renderChips();
  if (filtersDone) filtersDone.textContent = FS.tn("home.showSites", shown);
  if (directionChosenEl) {
    directionChosenEl.textContent = filter.directions.length
      ? filter.directions.map(function (d) { return FS.DIRECTION_LABELS[d]; }).join(", ")
      : FS.t("home.allDirections");
  }
}
// De valgte filtrene som brikker under søket: én per retning, nivå, kategori og «Kan passe», hver fjernes med ✕.
// Bygget med DOM-kall, så ingen tekst leses som markup.
var SVG_NS = "http://www.w3.org/2000/svg";
function chip(label, remove) {
  var button = document.createElement("button");
  button.type = "button";
  button.className = "filter-chip";
  button.setAttribute("aria-label", FS.t("home.removeFilter", { name: label }));
  button.appendChild(document.createTextNode(label));
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "14"); svg.setAttribute("height", "14"); svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  var path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M6 6l12 12M18 6L6 18");
  svg.appendChild(path);
  button.appendChild(svg);
  button.addEventListener("click", function () {
    var index = Array.prototype.indexOf.call(chipsEl.children, button);
    remove();
    update();
    writeHash();
    // Brikkene tegnes på nytt: fokus går til den på samme plass, eller tilbake til søket når ingen er igjen.
    var left = chipsEl.children;
    (left.length ? left[Math.min(index, left.length - 1)] : searchEl).focus();
  });
  return button;
}
function renderChips() {
  if (!chipsEl) return;
  var chips = filter.directions.map(function (d) {
    return chip(FS.DIRECTION_LABELS[d], function () { FS.track("filter/chip/direction"); setFilter("direction", d); });
  });
  ["level", "category"].forEach(function (type) {
    if (filter[type]) chips.push(chip(type === "category" ? FS.t("categories." + filter[type]) : filter[type], function () { FS.track("filter/chip/" + type); setFilter(type, ""); }));
  });
  if (state.suggest) chips.push(chip(FS.t("home.suggestChip"), function () { FS.track("filter/chip/suggest"); setSuggest(false); }));
  chipsEl.replaceChildren.apply(chipsEl, chips);
  chipsEl.hidden = !chips.length;
}
function resetFilters() {
  setDirections([]);
  setFilter("level", "");
  setFilter("category", "");
  setSuggest(false);
  update();
  writeHash();
}

// På mobil er panelet en modal dialog: role og aria-modal mens det er åpent, og Tab flytter bare mellom knappene.
// På PC brettes det ut under søkefeltet, og siden kan fortsatt brukes.
function isSheet() { return !DESKTOP.matches; }
function setFiltersOpen(open) {
  filtersToggle.setAttribute("aria-expanded", String(open));
  filtersMore.classList.toggle("is-open", open);
  if (open && isSheet()) { filtersMore.setAttribute("role", "dialog"); filtersMore.setAttribute("aria-modal", "true"); }
  else { filtersMore.setAttribute("role", "group"); filtersMore.removeAttribute("aria-modal"); }
  if (filtersBackdrop) filtersBackdrop.hidden = !open;
  document.body.classList.toggle("sheet-open", open);
  if (open) (isSheet() && filtersDone ? filtersDone : filtersClose || filtersToggle).focus();
  else filtersToggle.focus();
}
function trapFocus(e) {
  var items = Array.prototype.filter.call(filtersMore.querySelectorAll("button, a[href], input"), function (el) {
    return !el.disabled && el.offsetParent !== null;
  });
  if (!items.length) return;
  var first = items[0], last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || !filtersMore.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || !filtersMore.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
}
if (filtersToggle) {
  filtersToggle.addEventListener("click", function () { setFiltersOpen(filtersToggle.getAttribute("aria-expanded") !== "true"); });
  if (filtersDone) filtersDone.addEventListener("click", function () { setFiltersOpen(false); });
  if (filtersClose) filtersClose.addEventListener("click", function () { setFiltersOpen(false); });
  if (filtersReset) filtersReset.addEventListener("click", function () { FS.track("filter/reset"); resetFilters(); (isSheet() ? filtersDone : filtersClose).focus(); });
  if (filtersBackdrop) filtersBackdrop.addEventListener("click", function () { setFiltersOpen(false); });
  document.addEventListener("keydown", function (e) {
    if (filtersToggle.getAttribute("aria-expanded") !== "true") return;
    if (e.key === "Escape") setFiltersOpen(false);
    else if (e.key === "Tab" && isSheet()) trapFocus(e);
  });
}

// Setter et filter og markerer riktig knapp. Ukjente verdier (f.eks. fra en gammel lenke) gir «Alle». Retning veksler:
// en sektor slår den retningen av eller på, og «Alle» tømmer dem. Flere retninger kan være på samtidig.
export function setFilter(type, value) {
  var buttons = document.querySelectorAll('button[data-filter="' + type + '"]');
  var known = function (v) { return Array.prototype.some.call(buttons, function (b) { return b.getAttribute("data-value") === v; }); };
  if (type === "direction") {
    var list = filter.directions.filter(function (d) { return d !== value; });
    if (value && known(value) && list.length === filter.directions.length) list.push(value);
    setDirections(value ? list : []);
    return;
  }
  value = known(value) ? value : "";
  filter[type] = value;
  buttons.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-value") === value ? "true" : "false"); });
}
export function setDirections(list) {
  filter.directions = FS.DIRECTIONS.filter(function (d) { return list.indexOf(d) !== -1; });
  document.querySelectorAll('button[data-filter="direction"]').forEach(function (b) {
    var v = b.getAttribute("data-value");
    b.setAttribute("aria-pressed", String(v ? filter.directions.indexOf(v) !== -1 : !filter.directions.length));
  });
}

// Forslagsbryteren virker bare med en prognose. Teksten følger det valgte tidspunktet («nå», «kl. 17.00» …).
export var suggestButton = document.querySelector("button[data-suggest]");
export function setSuggest(on) {
  state.suggest = !!(on && suggestButton && state.forecast && !state.stale);
  if (!suggestButton) return;
  var windOn = state.windSlot !== "off";
  suggestButton.hidden = !state.forecast || state.stale;
  suggestButton.setAttribute("aria-pressed", String(state.suggest && windOn));
  var index = windOn ? W.slotIndex(state.forecast.times, state.windSlot, Date.now()) : -1;
  suggestButton.textContent = FS.t("home.suggest") + (index >= 0 ? " " + whenLabel(index) : "");
}

var FILTER_NAMES = { direction: "direction", level: "level", category: "category" };
filtersMore.addEventListener("click", function (ev) {
  var button = ev.target.closest("button[data-filter], button[data-suggest]");
  if (!button) return;
  // Hendelsesnavnene er like på alle språk, så tallene i GoatCounter kan summeres.
  if (button.hasAttribute("data-suggest")) FS.track("filter/suggest/" + (state.suggest ? "off" : "on"));
  else FS.track("filter/" + FILTER_NAMES[button.getAttribute("data-filter")] + "/" + (button.getAttribute("data-value") || "all"));
  if (button.hasAttribute("data-suggest")) setSuggest(!state.suggest);
  else setFilter(button.getAttribute("data-filter"), button.getAttribute("data-value"));
  update();
  writeHash();
});
