// Tester for sjekken av glipp fra maler og skript i den bygde siden (lib/output-check.js). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findSlips, checkOutput } from "../lib/output-check.js";

const problems = (html) => findSlips(html).map((s) => s.problem);

test("finner [object Object], undefined og NaN i tekst og attributter", () => {
  assert.deepEqual(problems("<h3>[object Object]</h3>"), ["[object Object]"]);
  assert.deepEqual(problems('<p title="undefined">x</p>'), ["undefined"]);
  assert.deepEqual(problems("<p>Høyde NaN moh</p>"), ["NaN"]);
});

test("finner plassholdere og Nunjucks-kode som aldri ble fylt inn", () => {
  assert.deepEqual(problems("<p>{n} flysteder</p>"), ["plassholder som ikke er fylt ut"]);
  assert.deepEqual(problems("<p>{{ t.site.title }}</p>"), ["Nunjucks-kode som ikke er kjørt"]);
});

test("plassholdere og ord i script-blokker er greit, men [object Object] er det ikke", () => {
  assert.deepEqual(problems('<script type="application/json">{"sites":"{n} flysteder","x":"typeof undefined"}</script><p>OK</p>'), []);
  assert.deepEqual(problems('<script type="application/json">{"title":"[object Object]"}</script>'), ["[object Object]"]);
});

test("vanlig tekst er ikke en glipp", () => {
  assert.deepEqual(problems("<p>Undefined er ikke et ord her, men nantes og Nansen er det.</p>"), []);
});

test("checkOutput lister sidene med glipp", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "output-"));
  fs.mkdirSync(path.join(dir, "a"));
  fs.writeFileSync(path.join(dir, "index.html"), "<p>OK</p>");
  fs.writeFileSync(path.join(dir, "a", "index.html"), "<h3>[object Object]</h3>");
  assert.deepEqual(checkOutput(dir).map((p) => [p.page, p.problem]), [["a/index.html", "[object Object]"]]);
});

test("forsiden: rader og varsel bare for hjemmeregionen (beslutning 0008)", async () => {
  const { findHomeGrowth } = await import("../lib/output-check.js");
  const page = (rows, forecastSites) => `<div id="home-map" data-home-region="Harstad og Kvæfjord"></div>
<ul class="results__list" id="results-list">${rows.map((id) => `<li data-id="${id}">x</li>`).join("")}</ul>
<script type="application/json" id="sites-data">${JSON.stringify([{ id: "a", region: "Harstad og Kvæfjord" }, { id: "b", region: "Andøya" }])}</script>
<script type="application/json" id="forecast-data">${JSON.stringify({ forecast: { sites: Object.fromEntries(forecastSites.map((id) => [id, []])) } })}</script>`;
  assert.deepEqual(findHomeGrowth(page(["a"], ["a"])), []);
  assert.deepEqual(findHomeGrowth(page(["a", "b"], ["a"])).map((p) => p.problem), ["rad i listen utenfor hjemmeregionen"]);
  assert.deepEqual(findHomeGrowth(page(["a"], ["a", "b"])).map((p) => p.problem), ["varsel i forsiden utenfor hjemmeregionen"]);
  assert.deepEqual(findHomeGrowth("<p>en annen side</p>"), []);
});
