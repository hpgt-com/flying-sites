// Når et sted kan passe: stripen i raden, og boksen om det neste vinduet når det er mørkt.
import { FS, H, W, rules, sites, state } from "./state.js";
import { BAR_COLORS, domEl } from "./badges.js";
import { whenLabel } from "./forecast.js";
import { homeRegion } from "./map.js";
import { rangeEl, setTime } from "./timeline.js";

// --- Flyvinduer per sted ---
// dayWindows (wind.js) per sted, for stripen i listen og «neste vindu». Lagres per prognoseobjekt, siden
// update() kjører ved hver flytting på tidslinjen og vinduene bare endres med prognosen.
var windowsCache = { forecast: null, bySite: {} };
export function siteWindows(site) {
  if (windowsCache.forecast !== state.forecast) windowsCache = { forecast: state.forecast, bySite: {} };
  var w = windowsCache.bySite[site.id];
  if (!w) w = windowsCache.bySite[site.id] = W.dayWindows(state.forecast, site, rules, site.lat, site.lon);
  return w;
}
// En stripe under vurderingen i raden til et sted: dagens 24 timer, farget der stedet kan passe (grønt) eller er
// usikkert (gult) i dagslys, med et merke ved timen valgt på tidslinjen når det er den dagen. Slik viser listen
// når et sted passer, ikke bare om det passer på det valgte tidspunktet. Bygget med DOM-metoder; fargene settes på
// elementet (ingen innebygde stiler i HTML-en).
export function renderWindowStrip(li, site, windOn) {
  var el = li.querySelector(".results__windows");
  if (!windOn || !state.forecast.sites[site.id]) { if (el) el.remove(); return; }
  var now = Date.now(), date = H.stripDate(now, site), today = W.osloParts(now).date;
  var windows = siteWindows(site)[date] || [];
  // Vinduene som ikke er forbi. Uten noen: når det neste er, også forbi dagen stripen viser.
  var left = windows.filter(function (w) { return w.end > now; });
  var next = left.length ? null : H.nextWindow([site], now, siteWindows);
  if (!el) {
    el = domEl("span", "results__windows");
    el.appendChild(domEl("span", "results__windows-text"));
    var bar = el.appendChild(domEl("span", "results__windows-bar"));
    bar.setAttribute("aria-hidden", "true");
    // Merker ved 06, 12 og 18 med klokkeslettet under, så timene kan leses av stolpen.
    var hours = domEl("span", "results__windows-hours");
    hours.setAttribute("aria-hidden", "true");
    [6, 12, 18].forEach(function (h) {
      var tick = bar.appendChild(domEl("span", "results__windows-tick")), label = hours.appendChild(domEl("span", "", (h < 10 ? "0" : "") + h));
      tick.style.left = label.style.left = (h / 24 * 100) + "%";
    });
    bar.appendChild(domEl("span", "results__windows-at"));
    el.appendChild(hours);
    li.querySelector(".results__body").appendChild(el);
  }
  var hourOf = function (ms) { var p = W.osloParts(ms); return p.date === date ? p.hour + p.minute / 60 : p.date < date ? 0 : 24; };
  var stops = ["transparent 0%"];
  windows.forEach(function (w) {
    var a = (hourOf(w.start) / 24 * 100).toFixed(1) + "%", b = (hourOf(w.end) / 24 * 100).toFixed(1) + "%";
    stops.push("transparent " + a, BAR_COLORS[w.rating] + " " + a, BAR_COLORS[w.rating] + " " + b, "transparent " + b);
  });
  stops.push("transparent 100%");
  var barEl2 = el.querySelector(".results__windows-bar");
  barEl2.style.backgroundImage = "linear-gradient(90deg, " + stops.join(", ") + ")";
  // Den valgte timen, når tidslinjen står på denne dagen.
  var at = el.querySelector(".results__windows-at");
  var chosen = state.windIndex >= 0 ? W.osloParts(Date.parse(state.forecast.times[state.windIndex])) : null;
  at.hidden = !(chosen && chosen.date === date);
  if (!at.hidden) at.style.left = (chosen.hour / 24 * 100).toFixed(1) + "%";
  // «I morgen: 08–13 kan passe, 16–17 usikkert», det samme for skjermleseren og musen.
  var dayWord = date === today ? FS.t("home.windowsToday") : FS.t("home.windowsTomorrow");
  var text = left.length ? FS.t("home.windows", { day: dayWord, list: left.map(H.windowText).join(", ") })
    : FS.t(windows.length ? "home.noMoreWindows" : "home.noWindows", { day: dayWord }) + (next ? ". " + FS.t("home.nextWindow", { window: H.nextWindowDay(next) }) : "");
  el.querySelector(".results__windows-text").textContent = text;
  el.title = text;
}
// Det neste vinduet blant stedene etter det valgte tidspunktet (home-logic.js nextWindow), eller null. Ved likhet
// vinner et sted i hjemmeregionen.
export function nextWindowAmong(ids, at) {
  var list = sites.filter(function (s) { return ids.indexOf(s.id) !== -1 && state.forecast.sites[s.id]; });
  list.sort(function (a, b) { return (a.region === homeRegion ? 0 : 1) - (b.region === homeRegion ? 0 : 1); });
  return H.nextWindow(list, at, siteWindows);
}
// Boksen over listen når det er mørkt på det valgte tidspunktet: når det neste gang kan passe etter varselet, og en
// knapp som flytter tidslinjen dit. Den sier hva varselet gir, aldri at det er trygt å fly.
var nextEl = document.getElementById("next-window");
var nextTextEl = document.getElementById("next-window-text");
var nextButton = document.getElementById("next-window-show");
export function renderNextWindow(dark, next) {
  if (!nextEl) return;
  nextEl.hidden = !dark;
  if (!dark) return;
  var now = Date.now();
  nextTextEl.replaceChildren(FS.h("strong", null, FS.t("home.darkAt", { when: whenLabel(state.windIndex) })), " " + H.nextWindowText(next, now));
  // Timen i varselet vinduet begynner i.
  var ahead = next ? W.hoursAhead(state.forecast.times, now).filter(function (a) { return Date.parse(state.forecast.times[a.index]) <= next.start; }).pop() : null;
  nextButton.hidden = !ahead;
  if (!ahead) return;
  nextButton.setAttribute("data-hours", String(ahead.hours));
  nextButton.textContent = FS.t("home.showWhen", { when: H.whenLabel(state.forecast, ahead.index, now) });
}
if (nextButton) {
  nextButton.addEventListener("click", function () {
    setTime(nextButton.getAttribute("data-hours"), true);
    // Boksen er borte når tidspunktet ikke er mørkt: fokuset følger med til tidslinjen.
    if (nextEl.hidden) rangeEl.focus({ preventScroll: true });
  });
}
