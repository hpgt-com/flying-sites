// Forbruket til datatjenesten, målt av tjenesten selv (workers/data/src/usage.js), og tellingen i Workeren (index.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { addUsage, summarizeUsage, FREE, WARN_SHARE, MAX_MISSED, MIN_FAILED } from "../workers/data/src/usage.js";

register("./helpers/cloudflare-loader.mjs", import.meta.url);
const { sqliteStorage, rpcStub, fakeCache } = await import("./helpers/data-service.mjs");
const worker = (await import("../workers/data/src/index.js")).default;
const { Store } = await import("../workers/data/src/store.js");

const HOUR = 3600000;
const NOW = Date.parse("2026-12-24T12:30:00Z");

// En kjøring i minuttet fram til NOW, unntatt dem skip velger bort.
function runs(hours, skip = () => false) {
  let state = null;
  for (let t = NOW - hours * HOUR, i = 0; t < NOW; t += 60000, i++) if (!skip(i)) state = addUsage(state, { runs: 1, requests: 1 }, t);
  return state;
}

test("kjøringer: de som mangler i hele timer, telles som stoppet, og noen få gir ikke varsel", () => {
  assert.deepEqual(summarizeUsage(runs(30), NOW).runs, { expected: 1440, completed: 1440 });
  assert.deepEqual(summarizeUsage(runs(30), NOW).problems, []);
  // Et nytt lager regnes først fra den første hele timen.
  assert.deepEqual(summarizeUsage(runs(2), NOW).runs, { expected: 60, completed: 60 });
  assert.deepEqual(summarizeUsage(runs(0.1), NOW).runs, { expected: 0, completed: 0 });
  const few = summarizeUsage(runs(30, (i) => i >= 600 && i < 600 + MAX_MISSED), NOW);
  assert.deepEqual([few.runs.completed, few.problems], [1440 - MAX_MISSED, []]);
  const many = summarizeUsage(runs(30, (i) => i % 10 === 0), NOW);
  assert.deepEqual([many.runs.completed, many.problems], [1296, ["runs"]]);
  // Timer helt uten kjøringer teller også, for eksempel når kvoten er brukt opp.
  assert.deepEqual(summarizeUsage(runs(30, (i) => i > 1500), NOW).problems, ["runs"]);
});

test("kvoten: varsel for hver grense som nærmer seg, også dagen etter, og gamle dager glemmes", () => {
  for (const [name, limit] of Object.entries(FREE)) {
    const below = addUsage(null, { [name]: limit * WARN_SHARE - 1 }, NOW);
    assert.deepEqual(summarizeUsage(below, NOW).problems, [], name);
    const at = addUsage(below, { [name]: 1 }, NOW);
    assert.deepEqual(summarizeUsage(at, NOW).problems, [`quota-${name}`]);
    assert.deepEqual(summarizeUsage(at, NOW).quota[name], { today: limit * WARN_SHARE, yesterday: 0, limit });
    // Dagen etter står det under i går. To dager etter er det borte.
    assert.ok(summarizeUsage(at, NOW + 24 * HOUR).problems.includes(`quota-${name}`));
    assert.deepEqual(Object.keys(addUsage(at, {}, NOW + 48 * HOUR).days), ["2026-12-26"]);
  }
});

test("svar som feiler: varsel når de er mange nok, i antall og i andel", () => {
  const problems = (responses, failed) => summarizeUsage(addUsage(null, { responses, failed }, NOW), NOW).problems;
  assert.deepEqual(problems(100, MIN_FAILED - 1), []);
  assert.deepEqual(problems(100, MIN_FAILED), ["responses"]);
  assert.deepEqual(problems(10000, MIN_FAILED), [], "under fem prosent av svarene");
  assert.equal(summarizeUsage(null, NOW), null);
});

test("Workeren teller svarene, feilene og kallene til lageret, og statusen svarer 503 når lageret er nede", async () => {
  const { storage } = sqliteStorage();
  const object = new Store({ storage }, {}), calls = {};
  const env = { STORE: { idFromName: (n) => n, get: () => rpcStub(object, calls) } };
  const down = { STORE: { idFromName: (n) => n, get: () => new Proxy({}, { get: () => async () => { throw new Error("overbelastet"); } }) } };
  const cache = fakeCache();
  const saved = { caches: globalThis.caches, warn: console.warn };
  globalThis.caches = { default: cache };
  console.warn = () => {};
  const get = async (path, e) => {
    const waits = [];
    const res = await worker.fetch(new Request(`https://data.test${path}`), e, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return res;
  };
  try {
    object.putSnapshot("forecast", '{"dataset":"forecast"}');
    for (let i = 0; i < 19; i++) await get("/v1/forecast.json", env);
    assert.equal(calls.recordUsage, undefined, "sendes samlet, ikke for hvert svar");
    await get("/v1/forecast.json", env);
    assert.equal(calls.recordUsage, 1);
    const { usage } = await (await get("/v1/status.json", env)).json();
    assert.deepEqual(usage.responses, { total: 20, failed: 0 });
    assert.equal(usage.quota.requests.today, 20);
    assert.equal(usage.quota.storeCalls.today, 1, "én lesing for 20 svar, resten kom fra bufferen");
    // Lageret er nede: varselet kommer fra reserven, men statusen skal ikke si at alt er i orden.
    for (const key of [...cache.entries.keys()]) if (!key.endsWith("?stale")) cache.entries.delete(key);
    assert.equal((await get("/v1/forecast.json", down)).headers.get("x-stale"), "1");
    assert.equal((await get("/v1/status.json", down)).status, 503);
  } finally {
    globalThis.caches = saved.caches;
    console.warn = saved.warn;
  }
});
