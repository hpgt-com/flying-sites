// Mobil: kartet øverst krymper når listen rulles, og under søk.
import { MOBILE, homeEl } from "./state.js";
import { searchEl } from "./search.js";

// --- Mobil: kartet øverst ---
// Kartet blir stående øverst på skjermen (CSS, position: sticky). Det krymper når listen er rullet litt, og
// vokser igjen nær toppen. To terskler, så det ikke flimrer imellom. Under søk er det enda mindre, så
// treffene har plass over tastaturet.
function onScroll() {
  if (!MOBILE.matches) return;
  var y = window.scrollY;
  if (y > 200) homeEl.classList.add("home--small");
  else if (y < 20) homeEl.classList.remove("home--small");
}
window.addEventListener("scroll", onScroll, { passive: true });
if (searchEl) {
  searchEl.addEventListener("focus", function () { if (MOBILE.matches) homeEl.classList.add("home--search"); });
  // Forsinket, så et trykk på et søketreff ikke går tapt når oppsettet endres.
  searchEl.addEventListener("blur", function () { setTimeout(function () { homeEl.classList.remove("home--search"); }, 150); });
}
