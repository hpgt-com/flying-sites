// Sjekker at reglene for vindvurderingen i SPEC.md og i forklaringen på siden stemmer med koden
// (rateWindOnly i src/assets/js/wind.js) og grensene i src/_data/windRules.json. Kjør med `npm test`.
// Endres en regel eller en grense, stopper testen til SPEC.md og ordbøkene er oppdatert i samme PR.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), "utf8");
const windRules = JSON.parse(read("src/_data/windRules.json"));
const spec = read("SPEC.md");

// Grensene rateWindOnly faktisk bruker (rules.<nøkkel>).
function usedByRating() {
  const src = read("src/assets/js/wind.js");
  const start = src.indexOf("function rateWindOnly(");
  assert.ok(start >= 0, "fant ikke rateWindOnly i wind.js");
  const end = src.indexOf("\n  }\n", start);
  const body = src.slice(start, end);
  return new Set([...body.matchAll(/rules\.(\w+)/g)].map((m) => m[1]));
}

// Linjene i SPEC.md med vurderingene: «For mye vind», «Passer ikke», «Usikkert» og «Kan passe».
function specRatingLines() {
  const lines = spec.split("\n").filter((l) => /^ {2}- «(For mye vind|Passer ikke|Usikkert|Kan passe)»:/.test(l));
  assert.equal(lines.length, 4, "SPEC.md skal ha én linje for hver av de fire vurderingene");
  return lines;
}

const toNumber = (s) => Number(s.replace(",", "."));

test("SPEC.md nevner de samme grensene som vurderingen bruker", () => {
  const used = usedByRating();
  const mentioned = new Set();
  for (const line of specRatingLines()) {
    for (const [, key] of line.matchAll(/`(\w+)`/g)) if (key in windRules) mentioned.add(key);
  }
  // Grenser som bare gjelder stedet (wind_limits.max_wind) står som stedets egen grense, ikke som nøkkel.
  for (const key of used) assert.ok(mentioned.has(key), `SPEC.md nevner ikke \`${key}\`, som rateWind bruker`);
  for (const key of mentioned) {
    assert.ok(used.has(key), `SPEC.md sier at \`${key}\` påvirker vurderingen, men rateWind bruker den ikke`);
  }
});

test("tallene i SPEC.md er de samme som i windRules.json", () => {
  const re = /`(\w+)` \((\d+(?:,\d+)?) ?(m\/s|mm|°|t)/g;
  let checked = 0;
  for (const [, key, value] of spec.matchAll(re)) {
    if (!(key in windRules)) continue;
    assert.equal(toNumber(value), windRules[key], `SPEC.md sier ${key} er ${value}, windRules.json sier ${windRules[key]}`);
    checked++;
  }
  assert.ok(checked >= 5, `fant bare ${checked} grenser med tall i SPEC.md`);
});

test("forklaringen på siden bruker bare grenser som vurderingen bruker", () => {
  const used = usedByRating();
  for (const lang of fs.readdirSync(new URL("src/_i18n/", root)).filter((f) => f.endsWith(".json"))) {
    const dict = JSON.parse(read(`src/_i18n/${lang}`));
    const texts = [];
    (function walk(node, path) {
      if (typeof node === "string") { if (path.endsWith(".rules")) texts.push([path, node]); return; }
      if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
    })(dict, lang);
    assert.ok(texts.length, `${lang} mangler forklaringen av reglene`);
    for (const [path, text] of texts) {
      for (const [, key] of text.matchAll(/\{(\w+)\}/g)) {
        if (!(key in windRules)) continue;
        assert.ok(used.has(key), `${path} nevner {${key}}, men rateWind bruker den ikke`);
      }
    }
  }
});
