// Tester for Trafikverkets veistasjoner i datatjenesten (workers/data/src/sources/trafikverket.js): bryteren,
// spørringen, tolkningen av svaret, og hele veien til /v1/stations.json. Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
import { due } from "../workers/data/src/schedule.js";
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

test("høyst ti stasjoner, de nærmeste et startsted først, og ingen lenger unna enn 50 km", () => {
  const sites = [{ lat: 68.5, lon: 17.5 }];
  const many = Array.from({ length: 30 }, (_, i) => ({ id: String(i), lat: 68.5 + (29 - i) * 0.02, lon: 17.5 }));
  assert.deepEqual(tv.nearest(many, sites).map((s) => s.id), ["29", "28", "27", "26", "25", "24", "23", "22", "21", "20"]);
  assert.equal(tv.nearest([many[0]], sites).length, 0);
});

test("kjører på sitt eget minutt, ikke sammen med de tyngste kildene", () => {
  for (let m = 0; m < 1440; m++) {
    if (!due("trafikverket", m * 60000)) continue;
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
  store.putSnapshot(tv.DATASET, JSON.stringify(tv.buildStations([], [], NOW)));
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

test("påslått: stasjonene nær grensen er med i /v1/stations.json, og fjerne og gamle er ikke med", async () => {
  const { env, store } = service(ON);
  const s = sources(() => Response.json(answer([point(), point({ Id: "9", Name: "Kiruna", Geometry: { WGS84: "POINT (20.22 67.85)" } }),
    point({ Id: "10", Name: "Nede" }, { Sample: "2026-12-20T13:00:00.000+01:00" })])));
  await withFetch(s.fetch, async () => {
    await tick(env, NOW);
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].method, "POST");
    const d = await get(env, "/v1/stations.json");
    const swedish = d.items.filter((i) => i.source === "Trafikverket");
    assert.deepEqual(swedish.map((i) => [i.id, i.site, i.wind.speed, i.wind.gust]), [["2512", null, 7.1, 12.3]]);
    assert.match(d.license, /CC0 1\.0, Trafikverket/);
    assert.equal(store.measurementsSince("trafikverket", "2026-01-01T00:00:00.000Z").length, 1);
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
