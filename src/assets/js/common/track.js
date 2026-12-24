// Klikkstatistikk (GoatCounter).

// --- Klikkstatistikk ---
// Telles som hendelser i GoatCounter (src/assets/js/goatcounter.js), med engelske navn som «link/flightlog.org/flysteder/ryten/».
// Gjør ingenting når skriptet ikke er lastet (lokalt, eller stoppet av en reklameblokker).
export function track(name, title) {
  var gc = window.goatcounter;
  if (gc && gc.count) gc.count({ path: name, title: title || name, event: true });
}

// Utgående lenker (Flightlog, Yr, Windy, IPPC, veibeskrivelse …) og nedlastinger (GPX, GeoJSON, KML), alle sider.
// Midtklikk (auxclick) åpner i ny fane og telles også.
function trackLink(ev) {
  var a = ev.target.closest && ev.target.closest("a[href]");
  if (!a) return;
  var text = a.textContent.trim().replace(/\s+/g, " ");
  if (a.hasAttribute("download")) track("download" + a.pathname, text + " (" + location.pathname + ")");
  else if (a.hostname && a.hostname !== location.hostname) track("link/" + a.hostname.replace(/^www\./, "") + location.pathname, text);
}
document.addEventListener("click", trackLink);
document.addEventListener("auxclick", trackLink);
