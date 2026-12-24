// Knapper under zoomknappene: «Vis hele …» (hus) går tilbake til utsnittet fit() gir, og fullskjerm
// legger kartet over hele siden. Ikke nettleserens fullskjerm, så det virker også på iPhone. Esc eller
// knappen igjen lukker. Utsnittet tilpasses igjen når kartet endrer størrelse. Brukes på forsiden og stedssiden.
import { t } from "./text.js";
import { lineIcon } from "./dom.js";
import { track } from "./track.js";

function iconHome() { return lineIcon(20, 2.2, null, ["M3 11l9-7 9 7", "M5 10v10h5v-6h4v6h5V10"]); }
function iconExpand() { return lineIcon(20, 2.2, null, ["M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"]); }
function iconShrink() { return lineIcon(20, 2.2, null, ["M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"]); }
function controlButton(onClick) {
  var bar = L.DomUtil.create("div", "leaflet-bar map-reset");
  var button = L.DomUtil.create("a", "", bar);
  button.href = "#";
  button.setAttribute("role", "button");
  L.DomEvent.disableClickPropagation(bar);
  L.DomEvent.on(button, "click", function (ev) { L.DomEvent.preventDefault(ev); onClick(); });
  return { bar: bar, button: button };
}
export function addViewControls(map, mapEl, fit, resetLabel) {
  var Reset = L.Control.extend({
    options: { position: "topleft" },
    onAdd: function () {
      var c = controlButton(function () { map.closePopup(); fit(); });
      c.button.title = resetLabel;
      c.button.setAttribute("aria-label", resetLabel);
      c.button.replaceChildren(iconHome());
      return c.bar;
    },
  });
  new Reset().addTo(map);

  var fullscreenButton = null;
  function setFullscreen(on, keepView) {
    mapEl.classList.toggle("map--fullscreen", on);
    document.body.classList.toggle("has-fullscreen-map", on);
    fullscreenButton.replaceChildren(on ? iconShrink() : iconExpand());
    var label = on ? t("map.fullscreenClose") : t("map.fullscreenOpen");
    fullscreenButton.title = label;
    fullscreenButton.setAttribute("aria-label", label);
    fullscreenButton.setAttribute("aria-pressed", String(on));
    map.fire("fullscreenchange", { on: on });
    if (keepView) return;
    map.invalidateSize();
    map.closePopup();
    fit();
  }
  var Fullscreen = L.Control.extend({
    options: { position: "topleft" },
    onAdd: function () {
      var c = controlButton(function () {
        var on = !mapEl.classList.contains("map--fullscreen");
        if (on) track("fullscreen" + location.pathname);
        setFullscreen(on);
      });
      fullscreenButton = c.button;
      return c.bar;
    },
  });
  new Fullscreen().addTo(map);
  setFullscreen(false, true);
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && mapEl.classList.contains("map--fullscreen")) setFullscreen(false);
  });
}
