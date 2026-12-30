// Navnene under rosene når kartet er zoomet tett inn: ingen navn oppå en annen markør eller et annet navn. Er det
// opptatt under rosen, står navnet over den, og er det opptatt der også, skjules det til kartet zoomes videre inn (placeNames i home-logic.js).
import { map, mapEl } from "./map.js";
import { H } from "./state.js";

function rect(el) { return el.getBoundingClientRect(); }
function place() {
  if (!mapEl.classList.contains("map--names")) return;
  var pane = map.getPane("markerPane");
  var names = Array.prototype.slice.call(pane.querySelectorAll(".rose-marker__name"));
  names.forEach(function (n) { n.classList.remove("rose-marker__name--above", "rose-marker__name--hidden"); });
  // De viktigste øverst, i samme rekkefølge som markørene ligger oppå hverandre (update.js): valgt sted, så de beste.
  var z = function (n) { return Number(n.closest(".rose-marker").style.zIndex) || 0; };
  names.sort(function (a, b) { return z(b) - z(a); });
  var labels = names.map(function (n) { return { ring: rect(n.previousElementSibling), name: rect(n) }; });
  var others = Array.prototype.map.call(pane.querySelectorAll(".site-cluster__ring, .station-marker__dial, .station-marker__label"), rect)
    .filter(function (r) { return r.width; });
  H.placeNames(labels, labels.map(function (l) { return l.ring; }).concat(others)).forEach(function (spot, i) {
    if (spot !== "below") names[i].classList.add("rose-marker__name--" + spot);
  });
}

// Etter at markørene er byttet eller kartet er zoomet, og klyngenes glidning (0,3 s) er ferdig.
var timer = null;
function placeSoon() { clearTimeout(timer); timer = setTimeout(place, 350); }
export function watchNames() {
  new MutationObserver(placeSoon).observe(map.getPane("markerPane"), { childList: true, subtree: true });
  map.on("zoomend", placeSoon);
  placeSoon();
}
