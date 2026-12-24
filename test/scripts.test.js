// Tester for skriptene og stilarkene slik de publiseres (lib/scripts.js). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { buildAssets, writeAssets } from "../lib/scripts.js";

const assets = buildAssets();
const js = [...assets].filter(([url]) => url.endsWith(".js"));

test("hvert skript og stilark i src/assets blir én fil, og modulene publiseres ikke for seg", () => {
  const files = (dir) => fs.readdirSync(`src/assets/${dir}`).filter((f) => /\.(js|css)$/.test(f)).map((f) => `/assets/${dir}/${f}`);
  assert.deepEqual([...assets.keys()].sort(), [...files("js"), ...files("css")].sort());
});

test("skriptene er vanlige skript, uten import, og mindre enn kilden med modulene", () => {
  for (const [url, content] of js) assert.doesNotThrow(() => new vm.Script(content.toString()), url);
  const source = ["src/assets/js/home.js", ...fs.readdirSync("src/assets/js/home").map((f) => `src/assets/js/home/${f}`)].reduce((n, f) => n + fs.statSync(f).size, 0);
  assert.ok(assets.get("/assets/js/home.js").length < source * 0.6);
});

test("stilarkene krympes, men adressene til skriftene står", () => {
  const fonts = assets.get("/assets/css/fonts.css").toString();
  assert.match(fonts, /\.\.\/fonts\/barlow-latin-400-normal\.woff2/);
  assert.ok(!fonts.includes("/*"));
});

test("bygget skriver filene, og de er like hver gang", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "assets-"));
  writeAssets(dir);
  assert.deepEqual(fs.readFileSync(path.join(dir, "assets/js/common.js")), assets.get("/assets/js/common.js"), "det samme hver gang");
});
