// Å velge et sted, fra kartet, listen, søket eller dagsplanen.
import { FS, MOBILE, homeEl, markers, sites, state } from "./state.js";
import { cluster, map, mapEl } from "./map.js";
import { listEl, rowFor } from "./list.js";
import { writeHash } from "./hash.js";
import { update } from "./update.js";

// origin: "map" (en rose i kartet), "list" (listen) eller "pick" (søketreff, dagsplanen).
export function select(id, origin) {
  var site = sites.find(function (s) { return s.id === id; });
  if (!site) return;
  var mobile = MOBILE.matches;
  // I fullskjerm ligger listen bak kartet: stedet vises i linjen på kartet (med lenken til siden), og
  // siden bak blir som den er.
  var fullscreen = mapEl.classList.contains("map--fullscreen");
  // Et nytt trykk på det valgte stedet åpner stedssiden: i kartet (også i fullskjerm), og i listen på mobil.
  // Det første trykket viser det i kartet og listen.
  if (id === state.selectedId && (origin === "map" || (origin === "list" && mobile))) {
    FS.track(origin + "/open/" + id);
    // Lenken i raden (fra bygget, eller laget av rowFor med adressen fra bygget i #sites-data). Vises ikke raden,
    // legges den skjult i listen, så klikket virker som for en synlig rad.
    var li = rowFor(site);
    if (!li.isConnected) { li.hidden = true; listEl.appendChild(li); }
    li.querySelector(".results__open").click();
    return;
  }
  state.selectedId = id;
  // En rose trykket i kartet viser stedet i listen, også når det ligger lenger ned enn de første.
  if (origin === "map" && mobile && !fullscreen) state.listExpanded = true;
  update();
  writeHash();
  if (origin !== "map") {
    // Er stedet i en klynge, zoomes det inn til markøren vises.
    cluster.zoomToShowLayer(markers[id], function () { map.panTo([site.lat, site.lon]); });
  }
  if (origin === "map" && mobile && !fullscreen) scrollToItem(id);
}
// Mobil: ruller listen så stedet står rett under kartet og søkefeltet, som blir stående øverst. Posisjonen
// måles før kartet gjøres lite: det lille kartet beholder den gamle høyden som marg under, så listen ikke
// flytter seg, men høyden animeres og ville blitt målt halvveis. --map-h følger klassen med en gang.
function scrollToItem(id) {
  var li = listEl.querySelector('[data-id="' + id + '"]');
  if (!li || li.hidden || !homeEl) return;
  var y = li.getBoundingClientRect().top + window.scrollY;
  homeEl.classList.add("home--small");
  var mapH = parseFloat(getComputedStyle(homeEl).getPropertyValue("--map-h")) || 0;
  var bar = document.getElementById("filters");
  var top = y - mapH - (bar ? bar.offsetHeight : 0) - 12;
  window.scrollTo({ top: Math.max(0, top), behavior: REDUCED_MOTION.matches ? "auto" : "smooth" });
}
var REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
