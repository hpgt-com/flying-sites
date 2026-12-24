// Oppsummeringen av vinden og pillen på kartet.
import { FS, H, MOBILE, sites } from "./state.js";
import { ICONS } from "./badges.js";
import { noneReason } from "./forecast.js";

// --- Oppsummering ---
// Vinden i området (vanligste retning, median middelvind, høyeste kast) og hvor mange steder som får
// hver vurdering, med den vanligste grunnen. Forklarer hvorfor ingen steder passer en dag med mye vind.
var summaryEl = document.getElementById("wind-summary");
// ids: stedene oppsummeringen dekker (de som treffer filtrene).
// Vurderingene av stedene i ids summert (home-logic.js summarize), eller null uten noen.
export function summarize(assessments, ids) { return H.summarize(assessments, ids, sites.length); }
function places(n) { return FS.tn("summary.places", n); }
function maybeLabel(n) { return FS.tn("summary.maybe", n); }
export function renderSummary(sum) {
  if (!summaryEl) return;
  summaryEl.hidden = !sum;
  if (!sum) { summaryEl.replaceChildren(); return; }
  var c = sum.counts, parts = [];
  if (c.ok) parts.push(c.ok + " " + FS.t("summary.ok"));
  if (c.maybe) parts.push(c.maybe + " " + maybeLabel(c.maybe));
  if (c.high) {
    var why = [];
    if (sum.highByGust) why.push(FS.t("summary.highByGust", { n: sum.highByGust }));
    if (sum.highByLocal) why.push(FS.t("summary.highByLocal", { n: sum.highByLocal }));
    parts.push(c.high + " " + FS.t("summary.high") + (why.length ? " (" + why.join(", ") + ")" : ""));
  }
  if (c.no - sum.noByRain) parts.push((c.no - sum.noByRain) + " " + FS.t("summary.wrongDirection"));
  if (sum.noByRain) parts.push(sum.noByRain + " " + FS.t("summary.rain"));
  if (c.dark) parts.push(c.dark + " " + FS.t("summary.dark"));
  var wind = FS.t("summary.wind", {
    dir: FS.DIRECTION_LABELS[sum.dir],
    speed: Math.round(sum.minSpeed) === Math.round(sum.maxSpeed) ? Math.round(sum.speed) : Math.round(sum.minSpeed) + "–" + Math.round(sum.maxSpeed),
    gust: sum.gust != null ? FS.t("summary.gustUpTo", { g: Math.round(sum.gust) }) : "",
  });
  // Som i prototypen: vindlinje, fargestolpe med fordelingen og antall per vurdering med fargede prikker.
  // Detaljene (kast, stedets egen grense, manglende prognose) står i verktøytipset til linjen.
  var detail = places(sum.total) + (sum.filtered ? FS.t("summary.matchingFilters") : "") + ": " + parts.join(", ") + "." +
    (sum.missing ? " " + FS.t("summary.missingNotAssessed", { places: places(sum.missing) }) : "");
  // [rating, count, text]. «Passer ikke» deles i feil retning og regn, så grunnen vises.
  var order = [["ok", c.ok, FS.t("summary.ok")], ["maybe", c.maybe, maybeLabel(c.maybe)], ["high", c.high, FS.t("summary.high")],
    ["no", c.no - sum.noByRain, FS.t("summary.wrongDirection")], ["no", sum.noByRain, FS.t("summary.rain")], ["dark", c.dark, FS.t("summary.dark")]];
  var bar = order.map(function (o) {
    return o[1] ? FS.h("span", { class: "wind-bar__part wind-dot--" + o[0], "data-grow": o[1] }) : null;
  });
  var chips = order.map(function (o) {
    return o[1] ? FS.h("span", null, FS.h("span", { class: "wind-dot wind-dot--" + o[0] }), o[1] + " " + o[2]) : null;
  });
  var p = function (cls, text) { return FS.h("p", { class: cls }, text); };
  summaryEl.replaceChildren(FS.frag(
    p("wind-summary__wind", wind),
    FS.h("div", { class: "wind-bar", role: "img", "aria-label": detail, title: detail }, bar),
    sum.filtered ? p("wind-summary__scope", FS.t("summary.scope", { places: places(sum.total + sum.missing) })) : null,
    FS.h("p", { class: "wind-summary__counts" }, chips),
    sum.missing ? p("wind-summary__missing", FS.t("summary.missing", { places: places(sum.missing) })) : null,
    c.ok + c.maybe === 0 ? p("wind-summary__none", FS.t("summary.noneCanWork") + " " + noneReason(sum) + (sum.next ? " " + sum.next : "")) : null));
  // Bredden på delene settes på elementene, ikke som innebygde stiler: siden tillater ingen (CSP style-src 'self').
  summaryEl.querySelectorAll(".wind-bar__part").forEach(function (el) { el.style.flexGrow = el.getAttribute("data-grow"); });
}
// Pillen på kartet: hvor mange steder som kan passe på det valgte tidspunktet, med den beste vurderingen, og den
// vanligste retningen («✓ 3 kan passe · mest NV»). Detaljene åpnes under. Uten vind: hvor mange steder som vises.
var statusEl = document.getElementById("map-status");
var statusTextEl = document.getElementById("map-count");
var statusSubEl = document.getElementById("map-status-sub");
var statusIconEl = statusEl && statusEl.querySelector(".map-status__icon");
export var RATING_KEYS = { ok: "ok", maybe: "maybe", high: "high", no: "no", dark: "dark" };
export var DIRECTION_KEYS = { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SW", W: "W", NW: "NW" };
// Når det er mørkt, sier pillen når det neste gang kan passe i stedet for vinden (next, home-logic.js nextWindow).
export function renderStatus(sum, shownText, next) {
  if (!statusEl) return;
  var rating = null, text = shownText;
  if (sum) {
    var c = sum.counts;
    rating = H.mostlyDark(sum) ? "dark" : c.ok ? "ok" : c.maybe ? "maybe" : c.high ? "high" : c.no ? "no" : "dark";
    text = c.ok ? c.ok + " " + FS.t("summary.ok") : c.maybe ? c.maybe + " " + maybeLabel(c.maybe) : rating === "dark" ? FS.t("home.statusDark") : FS.t("home.statusNone");
  }
  statusEl.className = "map-status__pill" + (rating ? " map-status__pill--" + rating : "");
  statusIconEl.textContent = rating ? ICONS[rating] : "";
  statusIconEl.hidden = !rating;
  statusTextEl.textContent = text;
  // Kort på mobil («mest NV»), med vinden også på PC («Mest V 2–8 m/s, kast 14»).
  statusSubEl.textContent = !sum ? "" : rating === "dark" ? " · " + H.nextWindowShort(next, Date.now()) : MOBILE.matches ? " · " + FS.t("home.statusMostly", { dir: FS.DIRECTION_LABELS[sum.dir] })
    : FS.t("home.statusWind", {
      dir: FS.DIRECTION_LABELS[sum.dir],
      speed: Math.round(sum.minSpeed) === Math.round(sum.maxSpeed) ? Math.round(sum.speed) : Math.round(sum.minSpeed) + "–" + Math.round(sum.maxSpeed),
      gust: sum.gust != null ? FS.t("home.statusGust", { g: Math.round(sum.gust) }) : "",
    });
}
var infoEl = document.getElementById("map-info");
function setInfoOpen(open) {
  if (!statusEl || !infoEl) return;
  statusEl.setAttribute("aria-expanded", String(open));
  infoEl.hidden = !open;
}
if (statusEl) {
  statusEl.addEventListener("click", function () {
    var open = statusEl.getAttribute("aria-expanded") !== "true";
    if (open) FS.track("map/status");
    setInfoOpen(open);
  });
  document.addEventListener("click", function (ev) { if (!ev.target.closest(".map-status")) setInfoOpen(false); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !infoEl.hidden) { setInfoOpen(false); statusEl.focus(); } });
}
