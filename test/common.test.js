// Tester for modulene bak common.js (src/assets/js/common/). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom, html } from "./helpers/dom.mjs";

// Siden med den norske ordboken, slik base.njk skriver den.
installDom();
const nb = JSON.parse(fs.readFileSync("src/_i18n/nb.json", "utf8"));
const page = { "i18n-data": { lang: "nb", meta: nb.meta, directions: nb.directions, opensNewTab: nb.common.opensNewTab, js: nb.js }, broken: null };
document.getElementById = (id) => (id in page ? { textContent: page[id] ? JSON.stringify(page[id]) : "{" } : null);

// En liten stand-in for Leaflet: et kart med hendelser, og lagvelgeren, som husker lagene den får.
function fakeMap() {
  const handlers = {}, shown = new Set(), controls = [];
  return {
    controls, handlers, overlays: {}, attribution: new Set(),
    on(names, fn) { for (const n of names.split(" ")) (handlers[n] ??= []).push(fn); },
    off(name, fn) { handlers[name] = handlers[name].filter((f) => f !== fn); },
    fire(name, ev) { for (const fn of [...(handlers[name] ?? [])]) fn(ev); },
    hasLayer: (l) => shown.has(l),
    removeLayer(l) { shown.delete(l); this.fire("overlayremove", { layer: l }); },
    show(l) { shown.add(l); this.fire("overlayadd", { layer: l }); },
    get layersControl() { return { addOverlay: (layer, label) => { this.overlays[label] = layer; } }; },
    get attributionControl() { const c = { addAttribution: (a) => { this.attribution.add(a); return c; }, removeAttribution: (a) => { this.attribution.delete(a); return c; } }; return c; },
  };
}
const box = () => Object.assign(document.createElement("div"), { classList: { toggle(c, on) { this[c] = on; } }, addEventListener(name, fn) { this[name] = fn; } });
const group = (extra) => ({ layers: [], clearLayers() { this.layers = []; }, addLayer(l) { this.layers.push(l); }, ...extra });
const geo = [];
globalThis.L = {
  layerGroup: () => group(),
  geoJSON: (feature, options) => { const l = { feature, options, bindPopup(fn) { l.popup = fn; return l; }, addTo(g) { g.addLayer(l); geo.push(l); return l; } }; return l; },
  tileLayer: (url, options) => { const l = { url, options, opacity: null, setOpacity(o) { l.opacity = o; }, addTo(g) { g.addLayer(l); return l; } }; return l; },
  DomUtil: { create: (tag, cls) => Object.assign(box(), { className: cls }) },
  DomEvent: { disableClickPropagation() {} },
  Control: { extend: (def) => function Control() { this.addTo = (map) => { map.controls.push(def.onAdd()); }; } },
};
const answers = (fn) => { globalThis.fetch = async (url) => { const body = fn(url); return { ok: body != null, status: body != null ? 200 : 503, json: async () => body }; }; };
const settled = () => new Promise((resolve) => { setTimeout(resolve, 5); });

const text = await import("../src/assets/js/common/text.js");
const dom = await import("../src/assets/js/common/dom.js");
const rose = await import("../src/assets/js/common/rose.js");
const layers = await import("../src/assets/js/common/layers.js");
const launches = await import("../src/assets/js/common/launches.js");
const { addAirspaceLayers } = await import("../src/assets/js/common/airspace.js");
const { addRadarLayer } = await import("../src/assets/js/common/radar.js");

test("tekster: oppslag, verdier, entall og flertall, og nøkkelen når teksten mangler", () => {
  assert.equal(text.t("home.closeCard", { name: "Elgen" }), nb.js.home.closeCard.replace("{name}", "Elgen"));
  assert.equal(text.t("finnes.ikke"), "finnes.ikke");
  assert.match(text.t("home.closeCard"), /\{name\}/, "en verdi som mangler, blir stående");
  assert.equal(text.tn("summary.places", 1), nb.js.summary.places.one.replace("{n}", "1"));
  assert.equal(text.tn("summary.places", 3), nb.js.summary.places.other.replace("{n}", "3"));
});

test("tall og klokkeslett på norsk, og JSON som ikke kan leses", () => {
  assert.equal(text.formatNumber(4.25, 1), "4,3");
  assert.equal(text.clockText("2026-07-01T12:05:00Z"), "14.05", "norsk sommertid");
  assert.equal(text.clockText(Date.parse("2026-12-24T12:05:00Z")), "13.05", "norsk vintertid");
  assert.equal(text.readJson("mangler"), null);
});

test("elementer: tekst tolkes aldri som markup, og tomme verdier utelates", () => {
  assert.equal(html(dom.h("p", { class: "a", title: null, hidden: true, "data-x": false }, "<b>", [1, null, false, "", dom.h("i", null, "x")])),
    '<p class="a" hidden="">&lt;b&gt;1<i>x</i></p>');
  assert.equal(html(dom.frag("a", dom.svg("g", { x: 0 }))), 'a<g x="0"></g>');
});

test("rosen: retningene til stedet, og sektoren vinden kommer fra i vurderingsfargen", () => {
  const site = { primary: ["N"], possible: ["NE"] };
  assert.deepEqual(["N", "NE", "S"].map((d) => rose.directionType(site, d)), ["primary", "possible", "none"]);
  const plain = html(rose.roseSvg(site, 40));
  assert.equal(plain.match(/sector--primary/g).length, 1);
  assert.equal(plain.match(/sector--none/g).length, 6);
  const wind = html(rose.roseSvg(site, 40, true, { code: "N", rating: "ok", edge: true }));
  assert.match(wind, /sector--wind-edge sector--wind-ok/);
  assert.ok(!/sector--primary/.test(wind), "vindsektoren erstatter den vanlige");
  assert.match(wind, /<text[^>]*>Ø<\/text>/, "bokstavene på sidespråket");
  assert.match(html(rose.roseSvg(site, 84, false, { code: "E", rating: "no" })), /sector--wind-no" transform="translate\(8\.0 -?0\.0\)"/);
});

test("startsteder: egne posisjoner får egne roser, resten hovedstarten, og bare retninger stedet passer for", () => {
  const data = { launch: { lat: 68.8, lon: 16.5 }, wind_directions: { primary: ["N"], possible: ["E", "S"] } };
  const [only] = launches.launchPoints({ ...data, launches: [{ directions: ["N"], text: "Bratt" }] });
  assert.deepEqual([only.directions, only.texts], [["N", "E", "S"], ["Bratt"]]);
  const points = launches.launchPoints({ ...data, launches: [{ directions: ["N", "W"] }, { directions: ["E"], lat: 68.81, lon: 16.51 }, { directions: ["W"], lat: 68.82, lon: 16.52 }] });
  assert.deepEqual(points.map((p) => [p.lat, p.directions]), [[68.8, ["N"]], [68.81, ["E"]]], "vest er ikke en retning for stedet");
});

test("retningsbuene: én per retning, utover fra starten, med pil og farge etter type", () => {
  const arcs = launches.directionArcs({ launch: { lat: 68.8, lon: 16.5 }, wind_directions: { primary: ["N"], possible: ["E"] } }, { minRadius: 500, arrow: 100 });
  assert.deepEqual(arcs.map((a) => [a.direction, a.radius]), [["N", 500], ["E", 500]]);
  assert.notEqual(arcs[0].color, arcs[1].color);
  assert.ok(arcs[0].mid[1] > 68.8 && Math.abs(arcs[0].mid[0] - 16.5) < 1e-9, "nord for starten");
  assert.ok(arcs[0].tip[1] > arcs[0].mid[1]);
  const head = launches.arrowHead([16.5, 68.8], 0, 50);
  assert.deepEqual(head[0], head[3]);
  assert.ok(head[1][1] < 68.8 && head[2][1] < 68.8, "grunnlinjen ligger bak spissen");
});

test("lag som hentes ved behov: skriptet hentes ved første påslag, og en feil slår laget av igjen", async () => {
  const map = fakeMap(), appended = [];
  globalThis.FSTrustedTypes = { scriptURL: (u) => u };
  document.head = { appendChild: (el) => { el.remove = () => {}; appended.push(el); } };
  let attached = null;
  const own = layers.lazyOverlays(map, "/assets/js/live.js", [{ key: "live", label: "Piloter", attribution: "OGN" }], (l) => { attached = l; });
  assert.equal(map.layerKeys.Piloter, "live", "navnet i statistikken");
  map.show({});
  assert.equal(appended.length, 0, "et annet lag henter ingenting");
  map.show(own.live);
  assert.equal(appended[0].src, "/assets/js/live.js");
  appended[0].onerror();
  await settled();
  assert.equal(map.hasLayer(own.live), false);
  assert.equal(attached, null);
  map.show(own.live);
  appended[1].onload();
  await settled();
  assert.equal(attached, own);
  assert.equal(layers.lazyOverlays({ layersControl: null }, "/x.js", [], () => {}), null);
});

test("luftrom: hentes ved første påslag, feil gir «Prøv igjen», og hvert luftrom havner i sin gruppe", async () => {
  const map = fakeMap();
  let up = false;
  const feature = (type, over) => ({ type: "Feature", geometry: null, properties: { type, name: `X ${type}`, class: "D", lower: { value: 0, ref: "GND" }, upper: { value: 4500, unit: "FT", ref: "MSL" }, ...over } });
  answers(() => (up ? { fetched: "2026-12-01", features: [feature("CTR"), feature("TMA", { lower: { value: 95, unit: "FL" }, byNotam: true }), feature("UKJENT")] } : null));
  addAirspaceLayers(map, "/airspace.geojson");
  const [status] = map.controls, ctr = map.overlays[nb.js.map.airspaceCtr], tma = map.overlays[nb.js.map.airspaceTma];
  assert.equal(status.hidden, true);
  map.show(ctr);
  assert.match(status.textContent, new RegExp(nb.js.map.airspaceLoading.slice(0, 8)));
  await settled();
  assert.equal(status.hidden, false);
  assert.equal(status.classList["airspace-status--error"], true);
  up = true;
  status.click({ target: { closest: () => true } });
  await settled();
  assert.equal(status.hidden, true);
  assert.deepEqual([ctr.layers.length, tma.layers.length], [1, 1], "ukjent type utelates");
  assert.match([...map.attribution][0], /01\.12\.2026/);
  assert.match(html(ctr.layers[0].popup()), /X CTR.*1372/, "taket i fot, med moh ved siden av");
  assert.match(html(tma.layers[0].popup()), /FL95.*airspace-popup__notam/);
  map.removeLayer(ctr);
  assert.equal(map.attribution.size, 0, "krediteringen følger lagene");
});

test("radar: bildene spilles av, tiden står i boksen, og et svar i feil format gir «Prøv igjen»", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const map = fakeMap();
  let host = "http://ikke-sikker.example";
  const frames = Array.from({ length: 8 }, (_, i) => ({ time: 1782907200 + i * 600, path: `/f${i}` }));
  answers(() => ({ host, radar: { past: frames } }));
  addRadarLayer(map);
  const [status] = map.controls, radar = map.overlays[nb.js.map.layerRadar];
  map.show(radar);
  await settled();
  assert.equal(status.classList["airspace-status--error"], true, "bare https");
  host = "https://tilecache.rainviewer.com";
  status.click({ target: { closest: () => true } });
  await settled();
  assert.equal(radar.layers.length, 6, "de siste seks");
  assert.deepEqual(radar.layers.map((l) => l.opacity), [0.7, 0, 0, 0, 0, 0]);
  assert.match(status.textContent, /14\.20/);
  t.mock.timers.tick(700);
  assert.deepEqual(radar.layers.map((l) => l.opacity), [0, 0.7, 0, 0, 0, 0]);
  map.removeLayer(radar);
  assert.equal(radar.layers.length, 0);
  assert.equal(status.hidden, true);
});
