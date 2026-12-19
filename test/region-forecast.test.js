// Tester for varselet i forsiden for hjemmeregionen (lib/region-forecast.js, beslutning 0008). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { regionForecast } from "../lib/region-forecast.js";

const site = (id, region) => ({ data: { id, region } });
const forecast = { fetched: "2026-12-19T12:00:00Z", times: ["2026-12-19T12:00:00Z"], sites: { a: [null], b: [null], c: [null] } };

test("varselet i forsiden har bare stedene i hjemmeregionen, og sier at det er delvis", () => {
  const sites = [site("a", "Harstad og Kvæfjord"), site("b", "Andøya"), site("c", "Harstad og Kvæfjord")];
  const r = regionForecast(forecast, sites, "Harstad og Kvæfjord");
  assert.deepEqual(Object.keys(r.sites), ["a", "c"]);
  assert.equal(r.partial, true);
  assert.equal(r.fetched, forecast.fetched);
  assert.deepEqual(Object.keys(forecast.sites), ["a", "b", "c"], "originalen endres ikke");
});

test("uten steder utenfor regionen, uten region eller uten varsel er varselet som det er", () => {
  assert.equal(regionForecast(forecast, [site("a", "R"), site("b", "R"), site("c", "R")], "R"), forecast);
  assert.equal(regionForecast(forecast, [site("a", "R")], null), forecast);
  assert.equal(regionForecast(forecast, [site("a", "R")], "Ingen"), forecast, "ingen steder i regionen");
  assert.equal(regionForecast(null, [site("a", "R")], "R"), null);
});
