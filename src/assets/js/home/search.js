// Søkefeltet og treffene.
import { FS, filter, sites, state } from "./state.js";
import { map } from "./map.js";
import { select } from "./select.js";
import { writeHash } from "./hash.js";
import { update } from "./update.js";

// Hvilken gruppe hvert sted havnet i ved siste update() (match, unknown, nowind eller no).
state.lastMatch = {};

// Søkefeltet filtrerer mens du skriver, sammen med de andre filtrene. Kartet zoomer til treffene
// (litt forsinket, så det ikke hopper for hver bokstav). Enter med ett treff velger stedet, Esc tømmer.
export var searchEl = document.getElementById("site-search");
var searchHitsEl = document.getElementById("search-hits");
var searchTimer = null;
var missTimer = null;
var MAX_HITS = 6;
// Opptil MAX_HITS treff som knapper under feltet. Flere treff: bare antallet, de er i listen.
export function renderSearchHits() {
  if (!searchHitsEl) return;
  var hits = filter.q.trim() ? visibleMatches() : [];
  searchHitsEl.hidden = !filter.q.trim();
  if (!hits.length) { searchHitsEl.replaceChildren(FS.frag(filter.q.trim() ? FS.h("p", { class: "muted" }, FS.t("home.noHits")) : null)); return; }
  searchHitsEl.replaceChildren(FS.frag(hits.length > MAX_HITS
    ? FS.h("p", { class: "muted" }, FS.t("home.manyHits", { n: hits.length }))
    : hits.map(function (s) { return FS.h("button", { type: "button", class: "pill", "data-select": s.id }, s.name); })));
}
function visibleMatches() {
  return sites.filter(function (s) { return state.lastMatch[s.id] && state.lastMatch[s.id] !== "no"; });
}
function fitToMatches() {
  var hits = visibleMatches();
  if (!filter.q || !hits.length) return;
  if (hits.length === 1) map.setView([hits[0].lat, hits[0].lon], Math.max(map.getZoom(), 12));
  else map.fitBounds(hits.map(function (s) { return [s.lat, s.lon]; }), { padding: [40, 40], maxZoom: 12 });
}
export function setSearch(value) {
  filter.q = value || "";
  if (searchEl && searchEl.value !== filter.q) searchEl.value = filter.q;
}
if (searchEl) {
  searchEl.addEventListener("input", function () {
    setSearch(searchEl.value);
    update();
    writeHash();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fitToMatches, 350);
    // Søk uten treff telles når du slutter å skrive, men bare som et tall: søketeksten sendes aldri.
    // Folk skriver alt mulig i et søkefelt (navn, adresser), og en teller uten informasjonskapsler er fortsatt
    // en tredjepart.
    clearTimeout(missTimer);
    missTimer = setTimeout(function () {
      if (filter.q.trim().length >= 3 && !visibleMatches().length) FS.track("search/no-hits");
    }, 2000);
  });
  searchEl.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && searchEl.value) {
      ev.preventDefault();
      setSearch("");
      update();
      writeHash();
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      var hits = visibleMatches();
      if (hits.length === 1) { clearTimeout(searchTimer); select(hits[0].id, "pick"); }
    }
  });
}
if (searchHitsEl) {
  searchHitsEl.addEventListener("click", function (ev) {
    var button = ev.target.closest("button[data-select]");
    if (button) { clearTimeout(searchTimer); select(button.getAttribute("data-select"), "pick"); }
  });
}
