// Kortet (PC) og linjen på kartet (mobil) for det valgte stedet.
import { FS, RATINGS, W, state } from "./state.js";
import { directionBadges, tags } from "./badges.js";
import { whenLabel, windText } from "./forecast.js";
import { writeHash } from "./hash.js";
import { update } from "./update.js";

// --- Kort for det valgte stedet ---
var cardEl = document.getElementById("selected");
// Den tomme tilstanden bygges med DOM-metoder (ikke innerHTML fra siden selv), så ingen tekst tolkes som HTML.
var EMPTY_CARD_TEXT = FS.t("home.emptyCard");
export function resetCard() {
  var p = document.createElement("p");
  p.className = "muted selected__empty";
  p.textContent = EMPTY_CARD_TEXT;
  cardEl.replaceChildren(p);
  cardEl.classList.remove("selected--active");
  if (noteEl) { noteEl.hidden = true; noteEl.replaceChildren(); }
}
export function showCard(site, assessment, windOn) {
  var h = FS.h, p = function (cls, text) { return h("p", { class: cls }, text); };
  var parts = [
    h("button", { type: "button", class: "selected__close", "data-close-card": true, "aria-label": FS.t("home.closeCard", { name: site.name }) }, "×"),
    h("div", { class: "selected__top" },
      FS.roseSvg(site, 84, true, assessment ? { code: W.directionCode(assessment.wind.dir), rating: assessment.rating } : null),
      h("div", { class: "selected__info" },
        h("h2", { class: "selected__name" }, site.name),
        site.elevation != null ? p("selected__elev", FS.t("home.launchMasl", { m: site.elevation })) : null,
        h("div", { class: "directions" }, directionBadges(site)),
        h("div", { class: "tags" }, tags(site)))),
  ];
  if (assessment) {
    parts.push(h("p", { class: "selected__wind" }, h("span", { class: "wind-dot wind-dot--" + assessment.rating }),
      FS.t("home.windAt", { when: whenLabel(state.windIndex) }) + windText(assessment.wind) + ". ", h("strong", null, RATINGS[assessment.rating].label)));
    if (assessment.reasons.length) parts.push(p("selected__reasons", assessment.reasons.join(". ") + "."));
    if (assessment.note) parts.push(p("selected__reasons", assessment.note));
    if (site.maxWind != null && assessment.codes.indexOf("overSiteLimit") === -1) parts.push(p("selected__reasons", FS.t("home.siteLimit", { limit: site.maxWind })));
  } else if (windOn) {
    parts.push(p("selected__wind muted", FS.t("home.noForecastNow")));
  }
  if (site.text) parts.push(p("selected__text", site.text));
  parts.push(h("a", { class: "btn btn--primary btn--wide", href: site.url }, FS.t("home.seeSite")));
  if (site.flightlogId) {
    parts.push(h("a", { class: "btn btn--wide", href: "https://flightlog.org/fl.html?l=1&a=22&country_id=160&start_id=" + encodeURIComponent(site.flightlogId),
      target: "_blank", rel: "noopener" }, FS.t("home.seeFlightlog"), FS.externalMark()));
  }
  cardEl.replaceChildren(FS.frag(parts));
  cardEl.classList.add("selected--active");
  showNote(site, assessment);
}
// Mobil: én linje på kartet om det valgte stedet, med en lenke til stedssiden. Kortet er for PC (CSS).
var noteEl = document.getElementById("map-note");
function showNote(site, assessment) {
  if (!noteEl) return;
  noteEl.replaceChildren(
    FS.h("span", null, FS.h("strong", null, site.name), assessment ? " · " + windText(assessment.wind) + " · " + RATINGS[assessment.rating].label : null),
    FS.h("a", { href: site.url, "aria-label": FS.t("home.seeName", { name: site.name }) }, FS.t("home.see")));
  noteEl.hidden = false;
}

// Lukk kortet for det valgte stedet (på PC ligger det oppå kartet).
cardEl.addEventListener("click", function (ev) {
  if (!ev.target.closest("[data-close-card]")) return;
  state.selectedId = null;
  resetCard();
  update();
  writeHash();
});
