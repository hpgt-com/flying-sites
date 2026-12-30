// Tester for stasjonene på svensk side i datatjenesten, fra Trafikverket, SMHI og Naturvårdsverket
// (sources/trafikverket.js, smhi.js og naturvardsverket.js): bryteren, spørringen, tolkningen av svaret, og hele veien til /v1/stations.json. Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
import { due } from "../workers/data/src/schedule.js";
import * as smhi from "../workers/data/src/sources/smhi.js";
import * as nv from "../workers/data/src/sources/naturvardsverket.js";
import { buildStations } from "../workers/data/src/area-stations.js";
import * as tv from "../workers/data/src/sources/trafikverket.js";

register("./helpers/cloudflare-loader.mjs", import.meta.url);
const { sqliteStorage, rpcStub, fakeCache, fakeFetch, fakeR2 } = await import("./helpers/data-service.mjs");
const worker = (await import("../workers/data/src/index.js")).default;
const { Store } = await import("../workers/data/src/store.js");
const SITES = (await import("../workers/data/src/sites.json")).default;

const NOW = Date.parse("2026-12-25T12:06:00Z");
const ON = { TRAFIKVERKET_ENABLED: "true", TRAFIKVERKET_KEY: "hemmelig-nøkkel" };
const v = (Value) => ({ Origin: "measured", SensorNames: "x", Value });
const point = (over = {}, obs = {}) => ({
  Id: "2512", Name: "Riksgränsen", Geometry: { WGS84: "POINT (18.13 68.43)" },
  Observation: { Sample: "2026-12-25T13:00:00.000+01:00", Wind: [{ Height: 6, Speed: v(7.1), Direction: v(270) }],
    Air: { Temperature: v(-8.4), RelativeHumidity: v(91) }, Aggregated10minutes: { Wind: { Height: 6, SpeedMax: v(12.3) } }, ...obs }, ...over,
});
const answer = (points) => ({ RESPONSE: { RESULT: [{ WeatherMeasurepoint: points }] } });

function service(vars) {
  const { storage } = sqliteStorage();
  const env = { ARCHIVE: fakeR2(), ...vars };
  const store = new Store({ storage }, env);
  env.STORE = { idFromName: (n) => n, get: () => rpcStub(store, {}) };
  return { env, store };
}

async function withFetch(fetch, fn) {
  const saved = { fetch: globalThis.fetch, caches: globalThis.caches, warn: console.warn };
  const warnings = [];
  Object.assign(globalThis, { fetch, caches: { default: fakeCache() } });
  console.warn = (...a) => warnings.push(a.join(" "));
  try { await fn(); } finally { Object.assign(globalThis, { fetch: saved.fetch, caches: saved.caches }); console.warn = saved.warn; }
  return warnings;
}

async function tick(env, now) {
  const waits = [];
  await worker.scheduled({ scheduledTime: now }, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
}
const get = async (env, path) => {
  globalThis.caches = { default: fakeCache() };
  return (await worker.fetch(new Request(`https://data.test${path}`), env, {})).json();
};

test("kilden krever både bryteren og nøkkelen, og bryteren står i wrangler.toml", () => {
  assert.equal(tv.isEnabled({}), false);
  assert.equal(tv.isEnabled({ TRAFIKVERKET_KEY: "k" }), false, "nøkkelen alene slår den ikke på");
  assert.equal(tv.isEnabled({ TRAFIKVERKET_KEY: "k", TRAFIKVERKET_ENABLED: "false" }), false);
  assert.equal(tv.isEnabled({ TRAFIKVERKET_ENABLED: "true" }), false);
  assert.equal(tv.isEnabled(ON), true);
  assert.match(fs.readFileSync("workers/data/wrangler.toml", "utf8"), /^TRAFIKVERKET_ENABLED = "(true|false)"$/m);
});

test("spørringen: området rundt stedene, og en nøkkel med spesialtegn kan ikke endre den", () => {
  const q = tv.query('a"/><b', [{ lat: 68.5, lon: 16 }, { lat: 68.6, lon: 17.5 }]);
  assert.match(q, /authenticationkey="a&#34;\/&#62;&#60;b"/);
  const [w, s, e, n] = /shape="box" value="([^"]+)"/.exec(q)[1].split(/,? /).map(Number);
  assert.doesNotMatch(q, /<OR>/);
  assert.match(tv.query("k", [{ lat: 68.5, lon: 16 }], ["2533", "2580"]), /<FILTER><OR><WITHIN [^>]+\/><IN name="Id" value="2533,2580"\/><\/OR><\/FILTER>/);
  assert.ok(w < 14.9 && e > 18.6 && s < 68.1 && n > 69, "minst 50 km på hver side");
});

test("målepunktene: vind, kast fra de siste 10 minuttene, temperatur, og tiden i UTC", () => {
  const [p] = tv.parseMeasurepoints(answer([point()]));
  assert.deepEqual(p.station, { id: "2512", name: "Riksgränsen", lat: 68.43, lon: 18.13, altitude: null });
  assert.deepEqual(p.measurement, { source: "trafikverket", station: "2512", time: "2026-12-25T12:00:00.000Z", dir: 270, speed: 7.1, gust: 12.3, min: null,
    temperature: -8.4, humidity: 91, pressure: null, rain: null, extra: null });
  const two = tv.parseMeasurepoints(answer([point({}, { Wind: [{ Height: 6, Speed: v(5) }, { Height: 10, Speed: v(6) }] })]))[0];
  assert.equal(two.measurement.speed, 6, "den høyeste vindmåleren");
  assert.equal(two.measurement.dir, null);
});

test("målepunkter uten vind, posisjon, tid eller gyldig nummer utelates", () => {
  const bad = [point({}, { Wind: [] }), point({}, { Wind: undefined }), point({ Geometry: null }), point({}, { Sample: "x" }), point({ Id: "../a" }), point({ Deleted: true }), point({ Observation: null }), null];
  assert.deepEqual(tv.parseMeasurepoints(answer(bad)), []);
  for (const d of [null, {}, { RESPONSE: {} }, { RESPONSE: { RESULT: [{}] } }]) assert.deepEqual(tv.parseMeasurepoints(d), []);
});

test("høyst seks stasjoner, de nærmeste et startsted først, og ingen lenger unna enn 50 km", () => {
  const sites = [{ lat: 68.5, lon: 17.5 }];
  const many = Array.from({ length: 30 }, (_, i) => ({ id: String(i), lat: 68.5 + (29 - i) * 0.02, lon: 17.5 }));
  assert.deepEqual(tv.nearest(many, sites).map((s) => s.id), ["29", "28", "27", "26", "25", "24"]);
  assert.equal(tv.nearest([many[0]], sites).length, 0);
});

test("kjører på sitt eget minutt, ikke sammen med de tyngste kildene", () => {
  for (const own of ["trafikverket", "smhi", "naturvardsverket"]) for (let m = 0; m < 1440; m++) {
    if (!due(own, m * 60000)) continue;
    for (const other of ["forecast", "met", "windgram", "verify", "backup", "grid", "gridWide", "ognDdb"]) assert.ok(!due(other, m * 60000), `${other} i minutt ${m}`);
  }
});

// De andre kildene fra stand-in-ene, og Trafikverket fra `reply`.
function sources(reply) {
  const others = fakeFetch({ now: NOW }, SITES).fetch, calls = [];
  return { calls, fetch: async (input, init) => {
    if (!String(input?.url ?? input).startsWith("https://api.trafikinfo.trafikverket.se/")) return others(input, init);
    calls.push(init);
    return reply();
  } };
}

test("avslått: ingen forespørsel, og ingenting i svarene, også når nøkkelen er satt", async () => {
  const { env, store } = service({ TRAFIKVERKET_KEY: ON.TRAFIKVERKET_KEY, TRAFIKVERKET_ENABLED: "false" });
  const s = sources(() => Response.json(answer([point()])));
  // Et datasett og en feil fra før den ble slått av, vises heller ikke.
  store.putSnapshot(tv.DATASET, JSON.stringify(buildStations({ dataset: tv.DATASET, source: tv.SOURCE }, [], [], NOW)));
  store.putState("health", { trafikverket: { tried: "2026-12-20T00:00:00Z", error: "gammel feil", errorAt: "2026-12-20T00:00:00Z" } });
  await withFetch(s.fetch, async () => {
    await tick(env, NOW);
    assert.equal(s.calls.length, 0);
    assert.doesNotMatch(JSON.stringify(await get(env, "/v1/stations.json")), /Trafikverket/);
    const status = await get(env, "/v1/status.json");
    assert.equal(status.sources.trafikverket, undefined);
    assert.equal(Object.hasOwn(status.archive, "trafikverket"), false);
  });
});

test("påslått: stasjonene nær grensen og de valgte lenger inn er med i /v1/stations.json, og andre fjerne og gamle er ikke med", async () => {
  const { env, store } = service(ON);
  const s = sources(() => Response.json(answer([point(), point({ Id: "2580", Name: "Kiruna", Geometry: { WGS84: "POINT (20.29 67.86)" } }), point({ Id: "9", Name: "Svappavaara", Geometry: { WGS84: "POINT (20.22 67.85)" } }),
    point({ Id: "10", Name: "Nede" }, { Sample: "2026-12-20T13:00:00.000+01:00" })])));
  await withFetch(s.fetch, async () => {
    await tick(env, NOW);
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].method, "POST");
    const d = await get(env, "/v1/stations.json");
    const swedish = d.items.filter((i) => i.source === "Trafikverket");
    assert.deepEqual(swedish.map((i) => [i.id, i.site, i.wind.speed, i.wind.gust]), [["2580", null, 7.1, 12.3], ["2512", null, 7.1, 12.3]]);
    assert.match(d.license, /CC0 1\.0, Trafikverket/);
    assert.equal(store.measurementsSince("trafikverket", "2026-01-01T00:00:00.000Z").length, 2);
    const status = await get(env, "/v1/status.json");
    assert.ok(status.sources.trafikverket.ok);
    assert.ok(Object.hasOwn(status.archive, "trafikverket"));
  });
});

test("en feil hos Trafikverket beholder det forrige datasettet, stopper ikke de andre og røper ikke nøkkelen", async () => {
  for (const reply of [() => new Response(`key ${ON.TRAFIKVERKET_KEY}`, { status: 401 }),
    () => Response.json({ RESPONSE: { RESULT: [{ ERROR: { SOURCE: "Request", MESSAGE: ON.TRAFIKVERKET_KEY } }] } })]) {
    const { env, store } = service(ON);
    store.putSnapshot(tv.DATASET, "før");
    const warnings = await withFetch(sources(reply).fetch, () => tick(env, NOW));
    assert.equal(store.getSnapshot(tv.DATASET), "før");
    const health = store.getState("health");
    assert.match(health.trafikverket.error, /Trafikverket svarte/);
    assert.ok(health.flights.ok);
    assert.doesNotMatch(JSON.stringify([health, warnings]), /hemmelig/);
  }
});

// --- SMHI ---
const HOUR = Date.parse("2026-12-25T12:00:00Z"), SMHI_RUN = Date.parse("2026-12-25T12:29:00Z");
const smhiAnswer = (value, date = HOUR) => ({ value: [{ date, value, quality: "G" }] });

test("SMHI: målingen er vindfarten med det andre fra samme tid; ingen måling uten vindfart eller når den er gammel", () => {
  const a = { speed: smhiAnswer("2.1"), dir: smhiAnswer("88"), gust: smhiAnswer("6.2"), temperature: smhiAnswer("-4.0", HOUR - 3600000) };
  assert.deepEqual(smhi.measurement("188790", a, SMHI_RUN), { source: "smhi", station: "188790", time: "2026-12-25T12:00:00.000Z", dir: 88, speed: 2.1, gust: 6.2, min: null,
    temperature: null, humidity: null, pressure: null, rain: null, extra: null });
  assert.equal(smhi.measurement("188790", { ...a, speed: null }, SMHI_RUN), null);
  assert.equal(smhi.measurement("188790", { ...a, speed: { value: [] } }, SMHI_RUN), null);
  assert.equal(smhi.measurement("188790", a, SMHI_RUN + 4 * 3600000), null);
});

test("SMHI: stasjonene er med i /v1/stations.json, og én som mangler eller feiler, stopper ikke de andre", async () => {
  const { env } = service({});
  const others = fakeFetch({ now: SMHI_RUN }, SITES).fetch;
  await withFetch(async (input, init) => {
    const url = String(input?.url ?? input);
    if (url.includes("/station/178970/")) return new Response("", { status: 500 });
    if (url.includes("/parameter/21/station/177930/")) return new Response("", { status: 404 });
    return others(input, init);
  }, async () => {
    await tick(env, SMHI_RUN);
    const d = await get(env, "/v1/stations.json");
    assert.deepEqual(d.items.map((i) => [i.name, i.source, i.site, i.wind.speed, i.wind.gust]), [["Abisko", "SMHI", null, 4.5, 4.5], ["Ritsem", "SMHI", null, 4.5, null]]);
    assert.match(d.license, /CC BY 4\.0, SMHI/);
  });
});

test("SMHI: når alt feiler, meldes det, og det forrige datasettet blir stående", async () => {
  for (const status of [503, 404]) {
    const { env, store } = service({});
    store.putSnapshot(smhi.DATASET, "før");
    const others = fakeFetch({ now: SMHI_RUN }, SITES).fetch;
    await withFetch(async (input, init) => (String(input?.url ?? input).includes("smhi.se") ? new Response("", { status }) : others(input, init)), () => tick(env, SMHI_RUN));
    assert.equal(store.getSnapshot(smhi.DATASET), "før");
    assert.match(store.getState("health").smhi.error, /^SMHI/);
  }
});

// --- Naturvårdsverket ---
const NV_RUN = Date.parse("2026-12-25T12:08:00Z");
const nvStation = (over = {}, time = "2026-12-25T13:00:00+01:00") => ({ slug: "riksgransen", name: "Riksgränsfjället",
  values: { wind_speed: { value: 12.4, time }, wind_gust: { value: 17.1, time }, wind_direction: { value: 280, time }, temperature: { value: -9.5, time: "2026-12-25T12:00:00+01:00" } }, ...over });
const withNv = (reply) => {
  const others = fakeFetch({ now: NV_RUN }, SITES).fetch;
  return async (input, init) => (String(input?.url ?? input).startsWith("https://fdsdata.se/") ? reply() : others(input, init));
};

test("Naturvårdsverket: målingen er vindfarten med det andre fra samme tid; ingen måling når måleren er frosset, stille eller gammel", () => {
  assert.deepEqual(nv.measurement(nvStation(), NV_RUN), { source: "naturvardsverket", station: "riksgransen", time: "2026-12-25T12:00:00.000Z", dir: 280, speed: 12.4, gust: 17.1, min: null,
    temperature: null, humidity: null, pressure: null, rain: null, extra: null });
  assert.equal(nv.measurement(nvStation({ windSensorStuck: true }), NV_RUN), null);
  const zero = (gust) => { const s = nvStation(); s.values.wind_speed.value = 0; s.values.wind_gust.value = gust; return nv.measurement(s, NV_RUN); };
  assert.equal(zero(0), null, "null i vind og kast er en frosset måler, også før kilden har meldt det");
  assert.equal(zero(0.6).speed, 0, "nesten stille er en måling");
  assert.equal(nv.measurement(nvStation({ values: {} }), NV_RUN), null);
  assert.equal(nv.measurement(nvStation(), NV_RUN + 2 * 3600000), null);
});

test("Naturvårdsverket: stasjonen er med i /v1/stations.json, og en frosset måler er ingen feil", async () => {
  for (const [windSensorStuck, expected] of [[false, [["Riksgränsfjället", "Naturvårdsverket", null, 909, 12.4, 17.1]]], [true, []]]) {
    const { env } = service({});
    await withFetch(withNv(() => Response.json({ stations: [nvStation({ slug: "borga" }), nvStation({ windSensorStuck })] })), async () => {
      await tick(env, NV_RUN);
      const d = await get(env, "/v1/stations.json");
      assert.deepEqual(d.items.map((i) => [i.name, i.source, i.site, i.altitude, i.wind.speed, i.wind.gust]), expected);
      assert.match(d.license, /Naturvårdsverket \/ FDS Mätteknik AB/);
      assert.ok((await get(env, "/v1/status.json")).sources.naturvardsverket.ok);
    });
  }
});

test("Naturvårdsverket: en feil eller et svar uten stasjonen meldes, og det forrige datasettet blir stående", async () => {
  for (const reply of [() => new Response("", { status: 503 }), () => Response.json({ stations: [] }), () => Response.json({})]) {
    const { env, store } = service({});
    store.putSnapshot(nv.DATASET, "før");
    await withFetch(withNv(reply), () => tick(env, NV_RUN));
    assert.equal(store.getSnapshot(nv.DATASET), "før");
    assert.match(store.getState("health").naturvardsverket.error, /^Naturvårdsverket/);
  }
});
