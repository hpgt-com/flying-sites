// Tegner hele forsiden på nytt etter filtrene, tidspunktet og varselet.
import { FS, H, RATINGS, W, applyCategory, filter, markers, matches, sites, state } from "./state.js";
import { ICONS, directionBadges } from "./badges.js";
import { assessAll, forecastTime, noneReason, windText } from "./forecast.js";
import { DIRECTION_KEYS, RATING_KEYS, renderStatus, renderSummary, summarize } from "./summary.js";
import { cluster, forecastLayers, homeRegion, markerIcon, markerState } from "./map.js";
import { showCard } from "./card.js";
import { LIST_LIMIT, heading, headingEls, listEl, moreEl, noResultsEl, rowFor, rows, titleEl, windLegendEl } from "./list.js";
import { nextWindowAmong, renderNextWindow, renderWindowStrip, siteWindows } from "./windows.js";
import { updateFiltersToggle } from "./filters.js";
import { renderSearchHits } from "./search.js";
import { renderDayPlan } from "./day-plan.js";
import { renderTimeline } from "./timeline.js";

export function update() {
  applyCategory();
  var assessments = assessAll();
  if (forecastLayers) forecastLayers.setTime(forecastTime());
  var windOn = !!(state.forecast && !state.stale && state.windSlot !== "off");
  var counts = { match: 0, unknown: 0, nowind: 0, no: 0 };
  var matchById = {};
  sites.forEach(function (site) {
    var assessment = assessments && assessments[site.id];
    var match = matches(site, assessment, !!assessments);
    matchById[site.id] = match;
    counts[match]++;
    var marker = markers[site.id];
    if (marker) {
      marker.setIcon(markerIcon(site, assessment, match, site.id === state.selectedId));
      markerState[site.id] = { match: match, rating: assessment ? assessment.rating : null, selected: site.id === state.selectedId };
      var order = assessment ? 3 - RATINGS[assessment.rating].order : 0;
      var base = { match: 500, unknown: 250, nowind: 250, no: 0 }[match];
      marker.setZIndexOffset(site.id === state.selectedId ? 1000 : base + order * 10);
    }
    if (site.id === state.selectedId) showCard(site, assessment, windOn);
  });
  state.lastMatch = matchById;

  cluster.refreshClusters();

  // Rekkefølgen i listen (home-logic.js sortSites).
  var at = assessments ? Date.parse(state.forecast.times[state.windIndex]) : 0, nextById = {};
  var nextFor = function (s) { return s.id in nextById ? nextById[s.id] : (nextById[s.id] = H.nextWindow([s], at, siteWindows)); };
  var visible = H.sortSites(sites, { matchById: matchById, assessments: assessments, homeRegion: homeRegion, nextFor: nextFor });
  // Uten filtre eller søk vises de første LIST_LIMIT stedene (de best vurderte først), og «Vis alle 32» viser
  // resten, så listen ikke skyver alt annet langt ned. Resten er alltid i kartet.
  var filtered = filter.directions.length || filter.level || filter.category || filter.q || (state.suggest && assessments);
  var limited = !filtered && !state.listExpanded;
  var rendered = limited ? visible.slice(0, LIST_LIMIT) : visible;
  rendered.forEach(function (site) {
    var assessment = assessments && assessments[site.id];
    var li = rowFor(site);
    li.hidden = false;
    var button = li.querySelector("button");
    button.classList.toggle("results__item--selected", site.id === state.selectedId);
    li.querySelector(".directions").replaceChildren(FS.frag(directionBadges(site)));
    // Den samme rosen som i kartet: vindsektoren i vurderingsfargen, og ringen. Vurderingen slås opp i en
    // fast liste, så bare kjente klassenavn havner i class-attributtet.
    var ringRating = assessment ? RATING_KEYS[assessment.rating] : null;
    var windCode = assessment ? DIRECTION_KEYS[W.directionCode(assessment.wind.dir)] : null;
    li.querySelector(".results__rose").replaceChildren(FS.h("span", { class: "results__ring" + (ringRating ? " results__ring--" + ringRating : "") },
      FS.roseSvg(site, 34, false, ringRating && windCode ? { code: windCode, rating: ringRating, edge: true } : null)));
    var windEl = button.querySelector(".results__wind");
    if (!windEl) {
      windEl = document.createElement("span");
      windEl.className = "results__wind";
      button.querySelector(".results__body").insertBefore(windEl, button.querySelector(".results__open"));
    }
    windEl.hidden = !assessment && !(assessments && windOn);
    // Vurderingen som en brikke med et symbol, så den ikke hviler på farge alene, og så vinden.
    if (assessment) {
      windEl.replaceChildren(FS.h("span", { class: "rating-chip rating-chip--" + assessment.rating },
        FS.h("span", { "aria-hidden": "true" }, ICONS[assessment.rating]), RATINGS[assessment.rating].label), windText(assessment.wind));
    } else windEl.replaceChildren(FS.t("home.noForecast"));
    renderWindowStrip(li, site, windOn && !!assessments);
  });
  Object.keys(headingEls).forEach(function (g) {
    var el = headingEls[g];
    el.hidden = !counts[g];
    el.replaceChildren(counts[g] ? heading(g, counts[g]) : FS.frag());
  });
  // Listen bygges på nytt med overskriftene og radene som vises. Rader som ikke vises, tas ut av DOM-en (de
  // beholdes i rows, så de ikke lages på nytt).
  var items = [];
  var placed = {};
  rendered.forEach(function (site) {
    var g = matchById[site.id];
    if (headingEls[g] && !placed[g]) { items.push(headingEls[g]); placed[g] = true; }
    items.push(rows[site.id]);
  });
  listEl.replaceChildren.apply(listEl, items);
  if (moreEl) {
    moreEl.hidden = !limited || visible.length <= LIST_LIMIT;
    moreEl.textContent = FS.t("home.showAll", { n: visible.length });
  }
  if (windLegendEl) windLegendEl.hidden = !assessments;

  var title = filtered
    ? FS.tn("home.matchFilters", counts.match)
    : FS.t("home.sites", { n: counts.match });
  if (counts.nowind) title += FS.t("home.withoutForecast", { n: counts.nowind });
  if (counts.unknown) title += FS.t("home.withoutLevel", { n: counts.unknown });
  titleEl.textContent = title;
  var shown = counts.match + counts.unknown + counts.nowind;
  var shownText = shown === sites.length
    ? FS.t("home.showingAll", { n: sites.length })
    : FS.t("home.showingSome", { shown: shown, n: sites.length });
  noResultsEl.hidden = counts.match + counts.unknown + counts.nowind !== 0;
  // Oppsummeringen følger retning, nivå, kategori og søk, men ikke «Bare steder som kan passe», som ellers
  // ville skjult det oppsummeringen forklarer.
  var scope = assessments ? sites.filter(function (s) { return matches(s, assessments[s.id], true, true) !== "no"; })
    .map(function (s) { return s.id; }) : [];
  var sum = assessments ? summarize(assessments, scope) : null;
  // Når ingen passer på det valgte tidspunktet: når det neste vinduet er, så svaret er «når», ikke bare «ikke nå».
  var next = null;
  if (sum && sum.counts.ok + sum.counts.maybe === 0) {
    next = nextWindowAmong(scope, at);
    sum.next = H.nextWindowText(next, Date.now());
  }
  renderSummary(sum);
  renderStatus(sum, shownText, next);
  renderNextWindow(!!sum && H.mostlyDark(sum), next);
  renderTimeline(scope.length ? scope : sites.filter(function (s) { return matches(s, null, false, true) !== "no"; }).map(function (s) { return s.id; }));
  // Tomt resultat med forslag på: si hvorfor, ikke bare at ingen passer.
  noResultsEl.textContent = state.suggest && sum && sum.counts.ok + sum.counts.maybe === 0
    ? FS.t("home.noneSuggest", { reason: noneReason(sum) + (sum.next ? " " + sum.next : "") })
    : filter.q && !sites.some(function (s) { return H.nameMatches(s, filter.q); })
      ? FS.t("home.noName", { q: filter.q.trim() })
      : FS.t("home.noResults");
  renderSearchHits();
  renderDayPlan();
  updateFiltersToggle(shown);
}
