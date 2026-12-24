// Henter målingene hvert minutt mens siden er synlig.
import { isStationsData } from "./data.js";

var REFRESH_MS = 60000;

// Henter stasjonene nå og hvert minutt mens siden er synlig, og kaller done(data) med hvert nye svar i
// riktig form. Ved feil skjer ingenting, og siden beholder det den har.
// Én henteløkke per adresse, delt av alt på siden som følger med på den (kortet på stedssiden og kartet der).
var watchers = {};
export function watch(url, done) {
  if (!url || typeof fetch !== "function") return;
  if (watchers[url]) {
    watchers[url].callbacks.push(done);
    if (watchers[url].data) done(watchers[url].data);
    return;
  }
  var w = watchers[url] = { callbacks: [done], data: null };
  function load() {
    if (document.hidden) return;
    fetch(url, { credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!isStationsData(d) || (w.data && d.fetched === w.data.fetched)) return;
        // Hver stasjon har med seg kilden til datasettet, for kildelinjen på kortet.
        d.items.forEach(function (i) { if (typeof i.source !== "string") i.source = typeof d.source === "string" ? d.source : ""; });
        w.data = d;
        w.callbacks.forEach(function (fn) { fn(d); });
      })
      .catch(function () {});
  }
  load();
  setInterval(load, REFRESH_MS);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
}
