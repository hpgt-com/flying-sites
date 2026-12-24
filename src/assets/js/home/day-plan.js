// Dagsplanen i Vær-fanen.
import { FS, H, RATINGS, W, matches, rules, sites, state } from "./state.js";
import { domEl } from "./badges.js";
import { select } from "./select.js";

// --- Dagsplan («Når kan det passe?») ---
// For i dag og de neste dagene i prognosen: stedene som treffer filtrene (retning, nivå, kategori, søk), med
// periodene i dagslys der vurderingen er «Kan passe» eller «Usikkert» (dayWindows i wind.js). Steder med
// flest timer som passer, kommer først. Bygget med DOM-metoder, så ingenting fra dataene tolkes som HTML.
var dayPlanEl = document.getElementById("day-plan");
var dayPlanDaysEl = document.getElementById("day-plan-days");
var DAY_PLAN_DAYS = 3, DAY_PLAN_SHOWN = 6;
var dayFormat = new Intl.DateTimeFormat(FS.lang === "nb" ? "nb-NO" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Oslo" });
var hourLabel = H.hourLabel;
function windowChip(w) {
  // «10–18 SV 3–5 (7)»: perioden, vanligste retning, middelvind fra–til og høyeste kast.
  var chip = domEl("span", "day-plan__time day-plan__time--" + w.rating);
  chip.appendChild(domEl("strong", "", H.windowHours(w)));
  var speed = w.min === w.max ? String(w.min) : w.min + "–" + w.max;
  chip.appendChild(domEl("span", "day-plan__wind", FS.DIRECTION_LABELS[w.dir] + " " + speed + (w.gust != null ? " (" + w.gust + ")" : "")));
  chip.title = RATINGS[w.rating].label + ": " + FS.t("dayPlan.windTitle", { dir: FS.DIRECTION_LABELS[w.dir], speed: speed, gust: w.gust != null ? w.gust : "?" });
  return chip;
}
function siteRow(entry) {
  var li = domEl("li", "day-plan__site");
  var button = li.appendChild(domEl("button", "day-plan__name", entry.site.name));
  button.type = "button";
  button.setAttribute("data-select", entry.site.id);
  var times = li.appendChild(domEl("span", "day-plan__times"));
  entry.windows.forEach(function (w) { times.appendChild(windowChip(w)); });
  return li;
}
export function renderDayPlan() {
  if (!dayPlanEl) return;
  if (!state.forecast || state.stale) { dayPlanEl.hidden = true; return; }
  var now = Date.now();
  var today = W.osloParts(now).date;
  var tomorrow = W.osloParts(now + 86400000).date;
  var perSite = sites.filter(function (s) { return matches(s, null, false, true) !== "no"; }).map(function (s) {
    return { site: s, days: W.dayWindows(state.forecast, s, rules, s.lat, s.lon) };
  });
  var dates = [];
  state.forecast.times.forEach(function (t) { var d = W.osloParts(Date.parse(t)).date; if (d >= today && dates.indexOf(d) === -1) dates.push(d); });
  dayPlanDaysEl.replaceChildren();
  dates.slice(0, DAY_PLAN_DAYS).forEach(function (date) {
    var plan = H.dayPlan(perSite, date, now), good = plan.good, unsure = plan.unsure;
    var day = dayPlanDaysEl.appendChild(domEl("div", "day-plan__day"));
    var label = date === today ? FS.t("dayPlan.today") : date === tomorrow ? FS.t("dayPlan.tomorrow") : dayFormat.format(Date.parse(date + "T12:00:00Z"));
    day.appendChild(domEl("h3", "day-plan__date", label.charAt(0).toUpperCase() + label.slice(1)));
    // Prognosen slutter midt på dagen: si det, så «07–10» ikke ser ut som om det bare passer til 10.
    var lastTime = Date.parse(state.forecast.times[state.forecast.times.length - 1]) + W.stepAt(state.forecast.times, state.forecast.times.length - 1);
    if (W.osloParts(lastTime - 1).date === date && W.osloParts(lastTime).hour < 20) {
      day.appendChild(domEl("p", "muted day-plan__partial", FS.t("dayPlan.partial", { time: hourLabel(lastTime) })));
    }
    if (!good.length) day.appendChild(domEl("p", "muted", FS.t("dayPlan.none")));
    var list = day.appendChild(domEl("ul", "day-plan__list"));
    good.slice(0, DAY_PLAN_SHOWN).forEach(function (e) { list.appendChild(siteRow(e)); });
    if (good.length > DAY_PLAN_SHOWN) {
      var more = day.appendChild(domEl("details", "day-plan__more"));
      more.appendChild(domEl("summary", "", FS.t("dayPlan.more", { n: good.length - DAY_PLAN_SHOWN })));
      var rest = more.appendChild(domEl("ul", "day-plan__list"));
      good.slice(DAY_PLAN_SHOWN).forEach(function (e) { rest.appendChild(siteRow(e)); });
    }
    if (unsure.length) {
      var maybe = day.appendChild(domEl("details", "day-plan__more"));
      maybe.appendChild(domEl("summary", "", FS.t("dayPlan.maybeOnly", { n: unsure.length })));
      var mlist = maybe.appendChild(domEl("ul", "day-plan__list"));
      unsure.forEach(function (e) { mlist.appendChild(siteRow(e)); });
    }
  });
  dayPlanEl.hidden = !dates.length;
}
if (dayPlanDaysEl) {
  dayPlanDaysEl.addEventListener("click", function (ev) {
    var button = ev.target.closest("button[data-select]");
    if (!button) return;
    FS.track("day-plan/select/" + button.getAttribute("data-select"));
    select(button.getAttribute("data-select"), "pick");
  });
}
