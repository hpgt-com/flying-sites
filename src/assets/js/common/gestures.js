// Fingre og musehjul på kartet, så siden kan rulles forbi det.
import { t } from "./text.js";

// Berøringsskjermer: én finger ruller siden, to fingre flytter og zoomer kartet, så du ikke blir fanget i kartet
// når du ruller nedover siden. Uten Leaflets dragging gir leaflet.css kartet touch-action: pan-x pan-y, så
// nettleseren ruller siden mens Leaflet tar knipingen (som også flytter kartet). Drar du med én finger, vises
// «Bruk to fingre for å flytte kartet» en kort stund. I fullskjerm er det ingen side å rulle, og én finger flytter.
var COARSE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
export function useTwoFingers(map) {
  if (!COARSE) return;
  map.dragging.disable();
  var container = map.getContainer();
  var hint = L.DomUtil.create("div", "map-touch-hint", container);
  hint.textContent = t("map.twoFingers");
  hint.setAttribute("aria-hidden", "true");
  var timer = null;
  container.addEventListener("touchmove", function (ev) {
    if (map.dragging.enabled() || ev.touches.length !== 1) return;
    hint.classList.add("map-touch-hint--on");
    clearTimeout(timer);
    timer = setTimeout(function () { hint.classList.remove("map-touch-hint--on"); }, 1500);
  }, { passive: true });
  container.addEventListener("touchstart", function (ev) {
    if (ev.touches.length > 1) hint.classList.remove("map-touch-hint--on");
  }, { passive: true });
  map.on("fullscreenchange", function (ev) {
    if (ev.on) map.dragging.enable();
    else map.dragging.disable();
    hint.classList.remove("map-touch-hint--on");
  });
}

// Zoom med musehjulet: hjulet ruller siden som vanlig, og zoomer kartet med Ctrl (eller Cmd på Mac), som i
// Google Maps, så du ikke blir sittende fast i kartet når du ruller nedover siden. Uten Ctrl vises et kort hint.
// I fullskjerm er det ingen side å rulle, og hjulet zoomer. active() kan slå det av, for eksempel på forsiden på
// PC, der kartet fyller kolonnen sin og ingenting ruller. Zoomknappene og +/- virker som før.
export function wheelNeedsCtrl(map, active) {
  var el = map.getContainer();
  var hint = document.createElement("div");
  hint.className = "map-hint";
  hint.setAttribute("aria-hidden", "true");
  hint.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? t("site.zoomHintMac") : t("site.zoomHint");
  el.appendChild(hint);
  var timer = null;
  // Fanges før Leaflet ser hendelsen (capture), så Leaflets egen zoom bare får rulling med Ctrl/Cmd.
  // Leaflet hindrer da også nettleseren i å zoome hele siden.
  el.addEventListener("wheel", function (ev) {
    if (ev.ctrlKey || ev.metaKey || el.classList.contains("map--fullscreen") || (active && !active())) { hint.classList.remove("is-visible"); return; }
    ev.stopPropagation();
    hint.classList.add("is-visible");
    clearTimeout(timer);
    timer = setTimeout(function () { hint.classList.remove("is-visible"); }, 1200);
  }, true);
}
