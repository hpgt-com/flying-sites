// Tester for forsidens logikk uten DOM (src/assets/js/home-logic.js). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { t } from "../lib/i18n.js";

await import("../src/assets/js/wind.js");
await import("../src/assets/js/home-logic.js");
const W = globalThis.FlyingSitesWind;
const H = globalThis.FlyingSitesHome;
// Norske tekster fra ordboka (src/_i18n/nb.json), som på siden.
const nb = (key, vars) => t(`js.${key}`, "nb", vars ?? {});
W.useText(nb);
H.useText(nb);
const rules = JSON.parse(fs.readFileSync(new URL("../src/_data/windRules.json", import.meta.url), "utf8"));
const LABELS = { N: "N", NE: "NØ", E: "Ø", SE: "SØ", S: "S", SW: "SV", W: "V", NW: "NV" };

const site = (o) => ({ id: "x", name: "X", places: [], primary: ["S"], possible: [], categories: ["PG"], level: "", ...o, searchKeys: H.searchKeys({ name: "X", places: [], ...o }) });

test("søk: æ, ø og å i alle vanlige skrivemåter, hvor som helst i navnet eller stedet, aldri over skjøten", () => {
  assert.equal(H.searchKey("Kvæfjord"), "kvafjord");
  for (const q of ["kvaefjord", "kvafjord", "KVÆFJORD", "kvæ fjord"]) assert.equal(H.searchKey(q), "kvafjord", q);
  assert.equal(H.searchKey("Høgfjellet"), H.searchKey("hoegfjellet"));
  assert.equal(H.searchKey("Blåhatten"), H.searchKey("blaahatten"));
  assert.equal(H.searchKey("Sollifjellet – Harstad"), "sollifjelletharstad");
  const s = site({ name: "Sollifjellet", places: ["Harstad", "Troms"] });
  assert.ok(H.nameMatches(s, "solli"));
  assert.ok(H.nameMatches(s, "harstad"));
  assert.ok(H.nameMatches(s, ""));
  assert.ok(!H.nameMatches(s, "fjelletharstad"), "navn og sted er separate nøkler");
  assert.ok(!H.nameMatches(s, "narvik"));
});

test("filtre: retning, kategori, nivå og bryteren for forslag", () => {
  const none = { directions: [], level: "", category: "", q: "" };
  const s = site({ primary: ["S", "SW"], possible: ["W"], categories: ["PG"], level: "PP3" });
  assert.equal(H.matchSite(s, none), "match");
  assert.equal(H.matchSite(s, { ...none, directions: ["W"] }), "match", "en mulig retning teller");
  assert.equal(H.matchSite(s, { ...none, directions: ["N", "E"] }), "no");
  assert.equal(H.matchSite(s, { ...none, category: "SPG" }), "no");
  assert.equal(H.matchSite(s, { ...none, level: "PP4" }), "match", "en PP4-pilot kan fly et PP3-sted");
  assert.equal(H.matchSite(s, { ...none, level: "PP2" }), "no");
  assert.equal(H.matchSite(site({ level: "" }), { ...none, level: "PP3" }), "unknown", "uten registrert nivå: vist for seg");
  assert.equal(H.matchSite(s, { ...none, q: "y" }), "no");
  const no = { rating: "no" }, ok = { rating: "ok" };
  assert.equal(H.matchSite(s, none, { suggest: true, assessment: no }), "no");
  assert.equal(H.matchSite(s, none, { suggest: true, assessment: no, ignoreSuggest: true }), "match");
  assert.equal(H.matchSite(s, none, { suggest: true, assessment: ok }), "match");
  assert.equal(H.matchSite(s, none, { suggest: true, assessment: { rating: "dark" } }), "no", "mørkt dempes som «Passer ikke»");
  assert.equal(H.matchSite(s, none, { suggest: true, windAssessed: true }), "nowind", "ikke noe varsel for stedet");
  assert.equal(H.matchSite(s, none, { suggest: false, windAssessed: true }), "match");
});

test("sammendrag: antallene, grunnene, den vanligste retningen og medianvinden", () => {
  const a = (rating, dir, speed, gust, code) => ({ rating, wind: { dir, speed, gust }, codes: [code] });
  const assessments = { a: a("ok", 225, 4, 7, "ok"), b: a("high", 230, 9, 14, "gust"), c: a("no", 90, 3, null, "direction"), d: a("maybe", 220, 6, 9, "maybe") };
  const sum = H.summarize(assessments, ["a", "b", "c", "d", "e"], 10);
  assert.deepEqual(sum.counts, { ok: 1, maybe: 1, high: 1, no: 1, dark: 0 });
  assert.equal(sum.total, 4);
  assert.equal(sum.missing, 1, "e har ingen vurdering");
  assert.equal(sum.filtered, true, "fem av ti steder");
  assert.equal(sum.dir, "SW");
  assert.deepEqual([sum.speed, sum.minSpeed, sum.maxSpeed, sum.gust], [6, 3, 9, 14]);
  assert.equal(sum.highByGust, 1);
  assert.equal(H.summarize({}, ["a"], 1), null);
  // Hvorfor ingenting passer: den vanligste hindringen.
  const reason = (counts, extra) => H.noneReason({ counts, noByRain: 0, highByGust: 0, highByLocal: 0, ...extra }, rules);
  assert.equal(reason({ ok: 0, maybe: 0, high: 0, no: 3 }, { noByRain: 3 }), "Det er meldt regn.");
  assert.equal(reason({ ok: 0, maybe: 0, high: 3, no: 1 }, { highByGust: 2 }), `Kastene er for kraftige (grensen er ${rules.maxGust} m/s).`);
  assert.equal(reason({ ok: 0, maybe: 0, high: 3, no: 1 }), `Det er for mye vind (grensen er ${rules.maxWind} m/s, lavere på noen steder).`);
  assert.equal(reason({ ok: 0, maybe: 0, high: 1, no: 3 }), "Vindretningen passer ikke for startene våre.");
  assert.equal(reason({ ok: 0, maybe: 0, high: 1, no: 1, dark: 5 }), "Det er mørkt (sola står mer enn 6° under horisonten).");
});

test("vindtekst: retning, vind, kast, nedbør og målt", () => {
  assert.equal(H.windText({ dir: 225, speed: 4.4, gust: 7.6 }, rules, LABELS), "SV 4 m/s, kast 8");
  assert.equal(H.windText({ dir: 0, speed: 2, gust: null }, rules, LABELS), "N 2 m/s, kast ukjent");
  assert.equal(H.windText({ dir: 90, speed: 3, gust: 5, rain: rules.rainMaybe, measured: true }, rules, LABELS), `Ø 3 m/s, kast 5, regn ${W.formatRain(rules.rainMaybe)} (målt)`);
});

test("tider: når varselet ble hentet, timen som er valgt, stripens dag og timeetikettene", () => {
  const now = Date.parse("2026-10-09T10:30:00Z"); // 12:30 i Norge
  assert.equal(H.whenText("2026-10-09T06:47:00Z", now), "i dag kl. 08.47");
  assert.equal(H.whenText("2026-10-07T21:47:00Z", now), "07.10 kl. 23.47");
  const forecast = { times: ["2026-10-09T15:00:00Z", "2026-10-10T07:00:00Z", "2026-10-11T11:00:00Z"] };
  assert.equal(H.whenLabel(forecast, 0, now), "kl. 17.00");
  assert.equal(H.whenLabel(forecast, 1, now), "i morgen kl. 09.00");
  assert.equal(H.whenLabel(forecast, 2, now), "søn. kl. 13.00");
  assert.equal(H.stripDate(Date.parse("2026-10-09T17:59:00Z")), "2026-10-09", "19:59 i Norge: fortsatt i dag");
  assert.equal(H.stripDate(Date.parse("2026-10-09T18:00:00Z")), "2026-10-10", "20:00 i Norge: i morgen");
  assert.equal(H.hourLabel(Date.parse("2026-10-09T06:00:00Z")), "08");
  assert.equal(H.windowText({ start: Date.parse("2026-10-09T06:00:00Z"), end: Date.parse("2026-10-09T11:00:00Z"), rating: "ok" }), "08–13 kan passe");
  assert.equal(H.windowText({ start: Date.parse("2026-10-09T20:00:00Z"), end: Date.parse("2026-10-09T22:00:00Z"), rating: "maybe" }), "22–24 usikkert", "til midnatt");
  assert.equal(H.windowHours({ start: Date.parse("2026-12-25T08:20:00Z"), end: Date.parse("2026-12-25T12:00:00Z") }), "09.20–13.00", "klippet der natta slutter");
  assert.equal(H.windowHours({ start: Date.parse("2026-12-25T21:20:00Z"), end: Date.parse("2026-12-25T23:00:00Z") }), "22.20–24.00");
  const harstad = { lat: 68.8, lon: 16.5 };
  assert.equal(H.stripDate(Date.parse("2026-12-24T11:00:00Z"), harstad), "2026-12-24", "12:00 i mørketida: ikke natt ennå");
  assert.equal(H.stripDate(Date.parse("2026-12-24T16:00:00Z"), harstad), "2026-12-25", "17:00 i mørketida: resten av dagen er natt");
});

test("neste vindu: den første dagen, «Kan passe» før «Usikkert» samme dag, som en setning", () => {
  const now = Date.parse("2026-10-09T10:30:00Z");
  const h = (iso) => Date.parse(iso);
  const dale = { id: "dale", name: "Dale" }, heia = { id: "heia", name: "Heia" };
  const windows = {
    dale: { "2026-10-10": [{ start: h("2026-10-10T06:00:00Z"), end: h("2026-10-10T10:00:00Z"), rating: "maybe" }] },
    heia: { "2026-10-09": [{ start: h("2026-10-09T05:00:00Z"), end: h("2026-10-09T08:00:00Z"), rating: "ok" }], "2026-10-10": [{ start: h("2026-10-10T06:00:00Z"), end: h("2026-10-10T09:00:00Z"), rating: "ok" }] },
  };
  const best = H.nextWindow([dale, heia], now, (s) => windows[s.id]);
  assert.deepEqual({ site: best.site.id, rating: best.rating }, { site: "heia", rating: "ok" }, "vinduet i morges er forbi; i morgen 08 hos begge, ok vinner");
  assert.equal(H.nextWindowText(best, now), "Neste mulige vindu: Heia i morgen kl. 08–11, kan passe.");
  assert.equal(H.nextWindowText(H.nextWindow([dale], h("2026-10-09T05:00:00Z"), (s) => windows[s.id]), h("2026-10-09T05:00:00Z")), "Neste mulige vindu: Dale i morgen kl. 08–12, usikkert.");
  assert.equal(H.nextWindowText(H.nextWindow([dale], now, () => ({ "2026-10-11": [{ start: h("2026-10-11T07:00:00Z"), end: h("2026-10-11T09:00:00Z"), rating: "ok" }] })), now), "Neste mulige vindu: Dale søndag kl. 09–11, kan passe.");
  assert.equal(H.nextWindowText(null, now), "Ingen mulige vinduer i varselet de neste dagene.");
  assert.equal(H.nextWindowShort(best, now), "kan passe i morgen 08.00");
  assert.equal(H.nextWindowShort({ ...best, rating: "maybe", start: h("2026-10-11T07:20:00Z") }, now), "usikkert søn. 09.20");
  assert.equal(H.nextWindowShort(null, now), "ingen vindu i varselet");
  const early = { start: h("2026-10-10T06:00:00Z"), rating: "maybe" }, later = { start: h("2026-10-10T09:00:00Z"), rating: "ok" }, nextDay = { start: h("2026-10-11T06:00:00Z"), rating: "ok" };
  assert.deepEqual([null, nextDay, early, later].sort(H.compareWindows), [later, early, nextDay, null]);
  assert.equal(H.nextWindow([dale], h("2026-10-12T00:00:00Z"), (s) => windows[s.id]), null);
});

test("hashen: tilstanden skrevet og lest tilbake, ingenting når visningen er vanlig", () => {
  const plain = { filter: { directions: [], level: "", category: "", q: "" }, windSlot: "0", windOn: true, suggest: false, site: null };
  assert.equal(H.hashFor(plain), "");
  const state = { filter: { directions: ["W", "NW"], level: "PP3", category: "PG", q: " solli " }, windSlot: "3", windOn: true, suggest: true, site: "sollifjellet" };
  const hash = H.hashFor(state);
  assert.equal(hash, "direction=W%2CNW&level=PP3&category=PG&wind=3&forslag=1&q=solli&site=sollifjellet");
  assert.deepEqual(H.parseHash("#" + hash), { directions: ["W", "NW"], level: "PP3", category: "PG", wind: "3", suggest: true, q: "solli", site: "sollifjellet" });
  assert.equal(H.hashFor({ ...state, windOn: false }), "direction=W%2CNW&level=PP3&category=PG&forslag=1&q=solli&site=sollifjellet", "ingen tid uten et brukbart varsel");
  assert.equal(H.hashFor({ ...state, windSlot: "off" }), "direction=W%2CNW&level=PP3&category=PG&wind=off&q=solli&site=sollifjellet", "ikke noe forslag med vinden av");
  assert.deepEqual(H.parseHash("direction=W,XX,,N&wind=tomorrow"), { directions: ["W", "N"], level: "", category: "", wind: "tomorrow", suggest: false, q: "", site: null }, "ukjente retninger droppes");
  assert.deepEqual(H.parseHash(""), { directions: [], level: "", category: "", wind: "0", suggest: false, q: "", site: null });
});

test("mørkt er hovedgrunnen når ingen steder passer og flest er i mørket", () => {
  const dark = (counts) => H.mostlyDark({ counts: { ok: 0, maybe: 0, high: 0, no: 0, dark: 0, ...counts } });
  assert.equal(dark({ dark: 5 }), true);
  assert.equal(dark({ dark: 5, no: 2, high: 3 }), true);
  assert.equal(dark({ dark: 2, no: 3 }), false);
  assert.equal(dark({ dark: 5, maybe: 1 }), false, "et sted kan passe");
  assert.equal(dark({}), false);
});

test("listen: grupper, vurdering, hjemmeregionen og når mørke steder neste gang kan passe", () => {
  const s = (id, region) => ({ id, region });
  const sites = [s("a", "Lofoten"), s("b", "Harstad"), s("c", "Harstad"), s("d", "Harstad"), s("e", "Harstad"), s("f", "Harstad")];
  const matchById = { a: "match", b: "match", c: "nowind", d: "unknown", e: "no", f: "match" };
  const ids = (o) => H.sortSites(sites, { matchById, homeRegion: "Harstad", ...o }).map((x) => x.id);
  assert.deepEqual(ids({ assessments: null }), ["b", "f", "a", "c", "d"]);
  assert.deepEqual(ids({ assessments: { a: { rating: "ok" }, b: { rating: "no" }, f: { rating: "maybe" } } }), ["a", "f", "b", "c", "d"]);
  const next = { a: null, b: { start: Date.parse("2026-12-26T09:00:00Z"), rating: "ok" }, f: { start: Date.parse("2026-12-25T09:00:00Z"), rating: "ok" } };
  const dark = { rating: "dark" };
  assert.deepEqual(ids({ assessments: { a: dark, b: dark, f: dark }, nextFor: (x) => next[x.id] }), ["f", "b", "a", "c", "d"]);
});

test("tidslinjen: den beste vurderingen i hver time, midnatt i Norge, og der varselet blir grovt", () => {
  const times = ["2026-07-01T20:00:00Z", "2026-07-01T21:00:00Z", "2026-07-01T22:00:00Z", "2026-07-02T00:00:00Z", "2026-07-02T06:00:00Z"];
  const forecast = { times, sites: { x: times.map(() => [180, 4, 6, 0]), y: times.map(() => [0, 4, 6, 0]) } };
  const at = { lat: 68.8, lon: 16.5 }, x = site({ id: "x", ...at }), y = site({ id: "y", ...at });
  const ahead = times.map((t, index) => ({ index, hours: (Date.parse(t) - Date.parse(times[0])) / 3600000 }));
  const track = H.timeline(forecast, ahead, [y, x], rules);
  assert.deepEqual(track.steps.map((q) => [q.from, q.to, q.rating]), [[0, 1, "ok"], [1, 2, "ok"], [2, 4, "ok"], [4, 10, "ok"], [10, 16, "ok"]], "sola er oppe hele døgnet, og sør passer for x");
  assert.equal(track.total, 16);
  assert.equal(track.coarse, 2);
  assert.deepEqual(track.midnights, [{ hours: 2, ms: Date.parse("2026-07-01T22:00:00Z") }]);
  assert.deepEqual(H.timeline(forecast, ahead, [y], rules).steps.map((q) => q.rating), ["no", "no", "no", "no", "no"]);
  assert.equal(H.timeline(forecast, ahead, [site({ id: "z", ...at })], rules).steps[0].rating, null, "uten varsel");
});

test("dagsplanen: flest timer som passer først, bare usikre for seg, og det som er forbi, utelates", () => {
  const h = (hour) => Date.parse("2026-10-09T00:00:00Z") + hour * 3600000;
  const w = (from, to, rating) => ({ start: h(from), end: h(to), rating });
  const e = (name, ...windows) => ({ site: { name }, days: { "2026-10-09": windows } });
  const plan = H.dayPlan([e("Elgen", w(12, 14, "ok")), e("Dale", w(12, 16, "maybe")), e("Heia", w(6, 8, "ok"), w(12, 15, "ok")), e("Borte", w(6, 8, "ok")), { site: { name: "Tom" }, days: {} }], "2026-10-09", h(10));
  assert.deepEqual(plan.good.map((q) => [q.site.name, q.ok, q.windows.length]), [["Heia", 3, 1], ["Elgen", 2, 1]]);
  assert.deepEqual(plan.unsure.map((q) => q.site.name), ["Dale"]);
});

test("navnene på kartet: under rosen, over når det er opptatt under, og skjult når det er opptatt begge steder", () => {
  const box = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
  const label = (x, y) => ({ ring: box(x, y, 40, 40), name: box(x - 10, y + 43, 60, 30) });
  const free = label(0, 100), blocked = label(200, 100), shut = label(400, 100);
  const others = [box(200, 150, 40, 40), box(400, 150, 40, 40), box(400, 50, 40, 40)];
  const all = [free, blocked, shut];
  assert.deepEqual(H.placeNames(all, all.map((l) => l.ring).concat(others)), ["below", "above", "hidden"]);
  // To steder tett: det viktigste (først) får plassen, og det andre viker.
  const first = label(0, 0), second = label(45, 0);
  assert.deepEqual(H.placeNames([first, second], [first.ring, second.ring]), ["below", "above"]);
});
