// Datatjenesten (workers/data) innenfor gratisplanen: ett døgn av tidsplanen, med svar fra alle kilder, mot et lager
// som allerede er så fullt det blir (7 dager med målinger, 30 dager med varseltimer, et år med verifisering), teller
// kallene til Durable Object og radene som leses og skrives i det. Hver av dem må holde seg under BUDGET av døgnets
// grense, så resten blir igjen til sidene. Også cachen foran datasettene (cache.js) og sikkerhetskopien (backup.js).
// Stand-in-ene for Cloudflare og kildene ligger i test/helpers/data-service.mjs. Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { FREE as LIMITS, summarizeUsage } from "../workers/data/src/usage.js";

register("./helpers/cloudflare-loader.mjs", import.meta.url);
const { sqliteStorage, rpcStub, fakeR2, fakeCache, fakeFetch } = await import("./helpers/data-service.mjs");
const worker = (await import("../workers/data/src/index.js")).default;
const { Store } = await import("../workers/data/src/store.js");
const { siteLinks, HOLFUY_STATIONS } = await import("../workers/data/src/stations.js");
const SITES = (await import("../workers/data/src/sites.json")).default;

// Gratisplanens grenser per døgn (Workers og Durable Objects), og andelen av hver som ett døgn av tidsplanen kan bruke.
export const FREE = { doRequests: LIMITS.storeCalls, rowsRead: LIMITS.rowsRead, rowsWritten: LIMITS.rowsWritten };
export const BUDGET = 0.3;

const DAY = 86400000;
const START = Date.parse("2026-10-19T00:00:00Z");

function service() {
  const { db, stats, storage } = sqliteStorage();
  const archive = fakeR2();
  const env = { ARCHIVE: archive, HOLFUY_KEY: "test", FROST_CLIENT_ID: "test", TRAFIKVERKET_ENABLED: "true", TRAFIKVERKET_KEY: "test" };
  const store = new Store({ storage }, env);
  const calls = {};
  env.STORE = { idFromName: (name) => name, get: () => rpcStub(store, calls) };
  return { db, stats, storage, archive, env, store, calls };
}

// Lageret så fullt det blir: det hver kilde beholder (7 dager med målinger, slettet dag for dag mens vinduet flytter
// seg), fram til START.
function seed(db) {
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  db.exec("BEGIN");
  const m = db.prepare("INSERT INTO measurements (source, station, time, dir, speed, gust, temperature) VALUES (?, ?, ?, 200, 4, 7, 5)");
  for (let t = START - 7 * DAY; t < START; t += 60000) for (const s of HOLFUY_STATIONS) m.run("holfuy", String(s.id), new Date(t).toISOString());
  for (let t = START - 7 * DAY; t < START; t += 600000) for (let i = 0; i < 30; i++) m.run("met", `SN${90000 + i}`, new Date(t).toISOString());
  for (let t = START - 7 * DAY; t < START; t += 600000) for (let i = 0; i < 9; i++) m.run("trafikverket", String(2540 + i), new Date(t).toISOString());
  for (let t = START - 7 * DAY; t < START; t += 3600000) for (let i = 0; i < 3; i++) m.run("smhi", String(188790 + i), new Date(t).toISOString());
  for (let t = START - 7 * DAY; t < START; t += 600000) for (const id of ["riksgransen", "kebnekaise"]) m.run("naturvardsverket", id, new Date(t).toISOString());
  const f = db.prepare("INSERT INTO forecast_hours (site, time, dir, speed, gust, rain, fetched) VALUES (?, ?, 230, 5, 9, 0, ?)");
  for (let t = START - 30 * DAY; t < START; t += 3600000) for (const s of SITES) f.run(s.id, new Date(t).toISOString(), new Date(t).toISOString());
  const v = db.prepare("INSERT INTO verify_hours (site, station, time, f_dir, f_speed, f_gust, m_dir, m_speed, m_gust, n) VALUES (?, ?, ?, 230, 5, 9, 225, 4, 7, 6)");
  for (let t = START - 365 * DAY; t < START; t += 3600000) for (const l of siteLinks()) v.run(l.site, l.station, new Date(t).toISOString());
  const d = db.prepare("INSERT INTO flight_days (day, site, flights, pilots, minutes, max_dist, max_alt) VALUES (?, ?, 3, 2, 90, 2.5, 900)");
  for (let t = START - 365 * DAY; t < START; t += DAY) for (const s of SITES.slice(0, 2)) d.run(day(t), s.id);
  // Arkivet har hver dag fram til dagen før i går, som etter en vanlig natt.
  const st = db.prepare("INSERT INTO state (key, value) VALUES (?, ?)");
  for (const k of ["holfuy-archive", "met-archive", "trafikverket-archive", "smhi-archive", "naturvardsverket-archive"]) st.run(k, JSON.stringify({ through: day(START - 2 * DAY) }));
  db.exec("COMMIT");
}

async function withGlobals(fetch, cache, fn) {
  const saved = { fetch: globalThis.fetch, caches: globalThis.caches, warn: console.warn };
  const warnings = [];
  globalThis.fetch = fetch;
  globalThis.caches = { default: cache };
  console.warn = (...a) => warnings.push(a.join(" "));
  try { return { out: await fn(), warnings }; } finally { globalThis.fetch = saved.fetch; globalThis.caches = saved.caches; console.warn = saved.warn; }
}

test("ett døgn av tidsplanen holder seg godt innenfor gratisplanen, når alle kilder lykkes", { timeout: 300000 }, async () => {
  const svc = service();
  seed(svc.db);
  Object.assign(svc.stats, { rowsRead: 0, rowsWritten: 0, statements: 0 });
  const clock = { now: START };
  const { fetch, requests } = fakeFetch(clock, SITES);
  const { warnings } = await withGlobals(fetch, fakeCache(), async () => {
    for (let min = 0; min < 1440; min++) {
      clock.now = START + min * 60000;
      const waits = [];
      await worker.scheduled({ scheduledTime: clock.now }, svc.env, { waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    }
  });
  const doRequests = Object.values(svc.calls).reduce((a, b) => a + b, 0);
  const use = { doRequests, rowsRead: svc.stats.rowsRead, rowsWritten: svc.stats.rowsWritten };
  const report = Object.entries(use).map(([k, v]) => `${k} ${v} (${((v / FREE[k]) * 100).toFixed(1)} %)`).join(", ");
  console.log(`ett døgn: ${report}; kall ${JSON.stringify(svc.calls)}; forespørsler ${JSON.stringify(requests)}`);

  if (process.env.QUOTA_DETAIL) console.table(Object.fromEntries(Object.entries(svc.stats.byQuery).sort((a, b) => b[1].read + b[1].written * 50 - a[1].read - a[1].written * 50).slice(0, 15)));
  assert.deepEqual(warnings, [], "alle kilder kjørte uten advarsel (stand-in-ene svarer som kildene gjør)");
  const health = svc.store.getState("health");
  for (const [name, run] of Object.entries(health)) assert.ok(run.ok && !run.error, `${name} lyktes`);
  for (const name of ["forecast", "stations", "met", "trafikverket", "smhi", "naturvardsverket", "windgram", "verify", "flights", "backup", "grid", "gridWide", "ognDdb"]) assert.ok(health[name], `${name} kjørte`);
  // Tjenestens egen måling (usage.js) stemmer med det stand-in-ene telte. Det siste kallet og radene det selv skriver, er
  // ikke med ennå.
  const { quota, runs, problems } = summarizeUsage(svc.store.getState("usage"), START + DAY);
  assert.deepEqual({ runs, problems, requests: quota.requests.yesterday }, { runs: { expected: 1440, completed: 1440 }, problems: [], requests: 1440 });
  for (const [k, mine] of [["doRequests", "storeCalls"], ["rowsRead", "rowsRead"], ["rowsWritten", "rowsWritten"]]) {
    assert.ok(Math.abs(quota[mine].yesterday - use[k]) <= 5, `${mine}: målt ${quota[mine].yesterday}, brukt ${use[k]}`);
  }
  for (const [k, v] of Object.entries(use)) assert.ok(v <= FREE[k] * BUDGET, `${k}: ${v} er over ${BUDGET * 100} % av ${FREE[k]}`);
});
