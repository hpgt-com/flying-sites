// Forsiden: filtre, kart med vindroser, vindvurdering fra prognosen for tidspunktet valgt på tidslinjen, det
// valgte stedet og listen. På mobil blir kartet stående øverst på skjermen og krymper mens listen ruller.
import { W, fc, state } from "./home/state.js";
import { checkStale } from "./home/forecast.js";
import { select } from "./home/select.js";
import { listEl } from "./home/list.js";
import { setSuggest } from "./home/filters.js";
import { readHash, writeHash } from "./home/hash.js";
import { update } from "./home/update.js";
import "./home/badges.js";
import "./home/summary.js";
import "./home/stations.js";
import "./home/map.js";
import "./home/card.js";
import "./home/windows.js";
import "./home/search.js";
import "./home/day-plan.js";
import "./home/timeline.js";
import "./home/tabs.js";
import { watchNames } from "./home/names.js";
import "./home/scroll.js";

listEl.addEventListener("click", function (ev) {
  var button = ev.target.closest("button[data-select]");
  if (button) select(button.getAttribute("data-select"), "list");
});

// Når du kommer tilbake til en fane som har stått åpen, og hvert minutt: tegn på nytt når prognosen har
// blitt for gammel, eller når det valgte tidspunktet peker på en annen time i prognosen (timeskifte for
// «nå», «om 3 t» og «om 6 t», midnatt for «i morgen»).
function recheck() {
  if (checkStale()) { update(); writeHash(); return; }
  if (state.forecast && !state.stale && state.windSlot !== "off" && W.slotIndex(state.forecast.times, state.windSlot, Date.now()) !== state.windIndex) update();
}
document.addEventListener("visibilitychange", function () { if (!document.hidden) recheck(); });
setInterval(recheck, 60 * 1000);

readHash();
watchNames();

// En nyere prognose fra datatjenesten (workers/data), med en gang, hvert tiende minutt mens siden er synlig, og når
// den blir synlig igjen eller kommer på nett (wind.js watchForecast). Den gir vurderingen tilbake når prognosen i
// siden har blitt for gammel, og gir en til en side bygget uten prognose (delene som viser den, er i siden så lenge
// det finnes en datatjeneste, index.njk).
W.watchForecast(fc.live, function () { return state.forecast; }, function (newer) {
  var first = !state.forecast || state.stale;
  state.forecast = newer;
  if (first) { state.stale = false; state.windSlot = "0"; setSuggest(false); }
  update();
});
