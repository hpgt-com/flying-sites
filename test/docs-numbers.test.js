// Tallene i dokumentasjonen som også står i koden, skal være de samme, så en endring i koden ikke gjør
// docs/operations.md feil uten at noen merker det (samme tanke som test/agent-skills.test.js og test/wind-spec.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_AGE } from "../workers/data/src/health.js";

const ops = readFileSync(new URL("../docs/operations.md", import.meta.url), "utf8").replace(/\s+/g, " ");

test("operations.md: aldersgrensene i helsesjekken er de samme som MAX_AGE i health.js", () => {
  const names = { forecast: "varsel", stations: "stasjoner", windgram: "høydevind", verification: "verifisering", grid: "nært prognosenett", "grid-wide": "vidt prognosenett" };
  const m = ops.match(/innenfor grensen \(([^)]*)\)/);
  assert.ok(m, "fant ikke listen over grenser i «Helsesjekk for datatjenesten»");
  const documented = Object.fromEntries([...m[1].matchAll(/([a-zæøå ]+?) (\d+)(?: min)?(?:,|$)/g)].map(([, name, n]) => [name.trim(), Number(n)]));
  assert.deepEqual(Object.keys(names).sort(), Object.keys(MAX_AGE).sort(), "et nytt datasett i MAX_AGE trenger et navn her og i operations.md");
  for (const [key, name] of Object.entries(names)) assert.equal(documented[name], MAX_AGE[key], `${name} i operations.md`);
});
