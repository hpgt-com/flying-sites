// Fanene Flysteder og Vær.
import { FS } from "./state.js";

// --- Faner: Flysteder og Vær ---
// Bytter innholdet i venstre kolonne (under kartet på mobil). Kartet blir alltid stående. Piltastene bytter fane.
var TAB_NAMES = { "tab-sites": "sites", "tab-weather": "weather" };
var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.home-tabs [role="tab"]'));
function showTab(button, focus) {
  tabButtons.forEach(function (b) {
    var on = b === button;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
  });
  if (focus) button.focus();
}
tabButtons.forEach(function (b, i) {
  b.addEventListener("click", function () { FS.track("tab/" + TAB_NAMES[b.id]); showTab(b); });
  b.addEventListener("keydown", function (ev) {
    var step = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (step) { ev.preventDefault(); showTab(tabButtons[(i + step + tabButtons.length) % tabButtons.length], true); }
  });
});
