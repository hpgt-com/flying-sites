// Tester for det første kartbildet på forsiden (lib/home-map.js). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { buildHomeMap, cropFor, firstView, project, SOURCE_DIR, TILE, VIEW } from "../lib/home-map.js";
import { readSites } from "../lib/site-files.js";
import site from "../src/_data/site.js";

const home = readSites().filter((s) => s.data.region === site.homeRegion).map((s) => s.data.launch);

test("projeksjonen er Web Mercator, som i Leaflet", () => {
  assert.deepEqual(project(0, 0, 0), { x: 128, y: 128 });
  const p = project(68.8, 16.5, 8);
  assert.ok(Math.abs(p.x - 35771.7) < 0.1, String(p.x));
  assert.ok(p.y > 59 * TILE && p.y < 61 * TILE);
});

test("utsnittet: midt mellom startene, på det nærmeste zoomnivået der alle får plass", () => {
  const view = firstView([{ lat: 68.6, lon: 16 }, { lat: 68.9, lon: 17 }]);
  const a = project(68.6, 16, view.zoom), b = project(68.9, 17, view.zoom);
  assert.equal(view.x, (a.x + b.x) / 2);
  assert.ok(Math.abs(a.y - b.y) <= VIEW.height - 60 && Math.abs(a.y - b.y) * 2 > VIEW.height - 60);
  assert.equal(firstView([]), null);
  assert.equal(firstView([{ lat: 68.7, lon: 14 }, { lat: 68.7, lon: 17 }]), null, "smale og brede telefoner får hvert sitt zoomnivå");
});

test("klippet: bare når kilden er på samme zoomnivå og dekker utsnittet", () => {
  const source = { zoom: 8, x: 10, y: 10, columns: 4, rows: 3 };
  const middle = { zoom: 8, x: 12 * TILE, y: 11.5 * TILE };
  assert.deepEqual(cropFor(middle, source), { left: 192, top: 214, width: VIEW.width, height: VIEW.height });
  assert.equal(cropFor({ ...middle, zoom: 9 }, source), null);
  assert.equal(cropFor({ ...middle, x: 10.5 * TILE }, source), null);
  assert.equal(cropFor({ ...middle, y: 12.8 * TILE }, source), null);
  assert.equal(cropFor(null, source), null);
});

test("kilden i repoet dekker startene i hjemmeregionen, og bildet er lite", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "home-map-"));
  const map = await buildHomeMap(home, dir);
  assert.match(map.url, /^\/assets\/img\/home-map\.webp\?v=[0-9a-f]{8}$/);
  const file = path.join(dir, "assets/img/home-map.webp"), meta = await sharp(file).metadata();
  assert.deepEqual([meta.width, meta.height], [VIEW.width, VIEW.height]);
  assert.ok(fs.statSync(file).size < 40 * 1024);
});

test("dekker ikke kilden startene, bygges siden uten bildet", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  assert.equal(await buildHomeMap([{ lat: 60, lon: 10 }], os.tmpdir()), null);
  assert.equal(await buildHomeMap(home, os.tmpdir(), path.join(SOURCE_DIR, "missing")), null);
  assert.equal(warn.mock.callCount(), 2);
});
