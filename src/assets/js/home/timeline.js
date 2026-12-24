// Tidslinjen på kartet.
import { FS, H, W, rules, sites, state } from "./state.js";
import { BAR_COLORS } from "./badges.js";
import { dayShort, whenLabel } from "./forecast.js";
import { setSuggest } from "./filters.js";
import { writeHash } from "./hash.js";
import { update } from "./update.js";

// Tidspunktet som timer fra nå. Gamle lenker kan ha «tomorrow» (12:00 i morgen) eller «off», som gir nærmeste gyldige.
// Lenger fram har prognosen et tidspunkt hver 6. time, så timene rundes til nærmeste tidspunkt den har (from:
// timene valgt nå, så å gå én time om gangen flytter videre til det neste).
export function setWind(value, from) {
  if (!state.forecast || state.stale) return;
  var now = Date.now(), ahead = W.hoursAhead(state.forecast.times, now);
  var tomorrow = value === "tomorrow" ? W.slotIndex(state.forecast.times, "tomorrow", now) : -1;
  var hours = tomorrow >= 0 ? ahead.filter(function (a) { return a.index === tomorrow; }).map(function (a) { return a.hours; })[0] : parseInt(value, 10);
  state.windSlot = String(Number.isFinite(hours) && hours > 0 ? W.nearestHours(ahead, hours, from) : 0);
}

// --- Tidslinje: tidspunktet for vindvurderingen ---
// «Nå» og en glidebryter over timene i prognosen. Sporet er farget time for time med den beste vurderingen blant
// stedene som treffer filtrene, så du ser når det kan passe, med ukedagen ved hver midnatt.
export var timelineEl = document.getElementById("timeline");
export var rangeEl = document.getElementById("timeline-range");
var timeEl = document.getElementById("timeline-time");
var nowButton = document.getElementById("timeline-now");
var barEl = document.getElementById("timeline-bar");
var daysEl = document.getElementById("timeline-days");
export function renderTimeline(ids) {
  if (!timelineEl) return;
  var now = Date.now(), ahead = state.forecast && !state.stale ? W.hoursAhead(state.forecast.times, now) : [];
  timelineEl.hidden = !ahead.length;
  if (!ahead.length) return;
  // Glidebryteren og sporet i timer, så 6-timerssteget lenger fram tar den plassen tiden deres gjør.
  var max = ahead[ahead.length - 1].hours;
  rangeEl.max = String(max);
  rangeEl.value = state.windSlot;
  var index = W.slotIndex(state.forecast.times, state.windSlot, now);
  // «kl. 13.00» også for nå (knappen sier «Nå»), med dagen når det ikke er i dag.
  var label = state.windSlot === "0" ? FS.t("home.whenToday", { time: W.formatClock(Date.parse(state.forecast.times[index])) }) : whenLabel(index);
  timeEl.textContent = label;
  rangeEl.setAttribute("aria-valuetext", label);
  nowButton.setAttribute("aria-pressed", String(state.windSlot === "0"));
  var track = H.timeline(state.forecast, ahead, sites.filter(function (s) { return ids.indexOf(s.id) !== -1; }), rules);
  var pct = function (h) { return (h / track.total * 100).toFixed(2) + "%"; };
  var stops = [];
  track.steps.forEach(function (s) {
    var color = s.rating ? BAR_COLORS[s.rating] : "var(--line)";
    stops.push(color + " " + pct(s.from), color + " " + pct(s.to));
  });
  // Ukedagen ved hver midnatt.
  var days = track.midnights.map(function (m) {
    var day = document.createElement("span");
    day.style.left = pct(m.hours);
    day.textContent = dayShort.format(m.ms).replace(/\.$/, "");
    return day;
  });
  barEl.style.background = "linear-gradient(90deg, " + stops.join(", ") + ")";
  // Fra der prognosen bare har et tidspunkt hver 6. time (ingen kast): stripet, med sin egen tekst for musen.
  var coarseEl = null;
  if (track.coarse !== null) {
    coarseEl = document.createElement("span");
    coarseEl.className = "timeline__coarse";
    coarseEl.style.left = pct(track.coarse);
    coarseEl.title = FS.t("home.coarse");
  }
  barEl.replaceChildren.apply(barEl, coarseEl ? [coarseEl] : []);
  daysEl.replaceChildren.apply(daysEl, days);
}
export function setTime(value, track, from) {
  setWind(String(value), from);
  setSuggest(state.suggest);
  update();
  writeHash();
  if (track) FS.track("filter/wind/" + state.windSlot);
}
if (rangeEl) {
  rangeEl.addEventListener("input", function () { setTime(rangeEl.value, false, Number(state.windSlot)); });
  rangeEl.addEventListener("change", function () { FS.track("filter/wind/" + state.windSlot); });
  nowButton.addEventListener("click", function () { setTime(0, true); });
}
