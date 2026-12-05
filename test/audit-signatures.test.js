// Kontrollen av signaturene til pakkene (scripts/audit-signatures.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { audit, classify, DELAYS } from "../scripts/audit-signatures.mjs";

const json = (value) => JSON.stringify(value, null, 2);
const OK = { status: 0, stdout: json({ invalid: [], missing: [] }) };
// Slik svarer npm når registeret gir «OK» i stedet for JSON på attestasjonene
const FETCH_ERROR = {
  status: 1,
  stdout: json({
    error: {
      code: "FETCH_ERROR",
      summary: "invalid json response body at https://registry.npmjs.org/-/npm/v1/attestations/wrangler@4.167.0 reason: Unexpected token 'O', \"OK\n\" is not valid JSON",
      detail: "",
    },
  }),
};
const INVALID = {
  status: 1,
  stdout: json({
    invalid: [{ code: "EINTEGRITYSIGNATURE", name: "wrangler", version: "4.167.0", message: "…" }],
    missing: [],
  }),
};
const MISSING = { status: 1, stdout: json({ invalid: [], missing: [{ name: "left-pad", version: "1.3.0" }] }) };

// Kjører audit() med svarene i rekkefølge, uten å vente
async function runWith(responses) {
  const calls = [];
  const waits = [];
  const lines = [];
  const ok = await audit({
    run: () => {
      calls.push(1);
      return responses[Math.min(calls.length - 1, responses.length - 1)];
    },
    wait: async (s) => waits.push(s),
    log: (line) => lines.push(line),
  });
  return { ok, calls: calls.length, waits, lines };
}

test("classify: alt i orden", () => {
  assert.deepEqual(classify(OK.status, OK.stdout), { ok: true });
});

test("classify: FETCH_ERROR og nettverksfeil er forbigående", () => {
  assert.equal(classify(FETCH_ERROR.status, FETCH_ERROR.stdout).transient, true);
  for (const code of ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "E503"]) {
    assert.equal(classify(1, json({ error: { code, summary: "x" } })).transient, true, code);
  }
  assert.equal(classify(1, json({ error: { summary: "Failed to download", detail: "" } })).transient, true);
});

test("classify: ugyldige og manglende signaturer er ikke forbigående", () => {
  const invalid = classify(INVALID.status, INVALID.stdout);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.transient, false);
  assert.match(invalid.reason, /ugyldig: wrangler@4\.167\.0/);
  assert.match(classify(MISSING.status, MISSING.stdout).reason, /mangler: left-pad@1\.3\.0/);
});

test("classify: en ugyldig signatur stopper selv om exit-koden er 0", () => {
  assert.equal(classify(0, INVALID.stdout).ok, false);
});

test("classify: andre feil og svar som ikke kan tolkes, er ikke forbigående", () => {
  assert.equal(classify(1, json({ error: { summary: "found no installed dependencies to audit" } })).transient, false);
  assert.equal(classify(1, json({ error: { code: "EINTEGRITY", summary: "x" } })).transient, false);
  assert.equal(classify(1, "OK").transient, false);
  assert.equal(classify(1, "").transient, false);
});

test("audit: går gjennom på første forsøk uten å vente", async () => {
  const r = await runWith([OK]);
  assert.deepEqual([r.ok, r.calls, r.waits], [true, 1, []]);
});

test("audit: prøver igjen etter FETCH_ERROR og godtar et senere forsøk", async () => {
  const r = await runWith([FETCH_ERROR, FETCH_ERROR, OK]);
  assert.deepEqual([r.ok, r.calls, r.waits], [true, 3, DELAYS.slice(0, 2)]);
  assert.match(r.lines[0], /^::warning::.*FETCH_ERROR.*forsøk 1 av 5/);
  assert.doesNotMatch(r.lines[0], /\n/, "annotasjonen er på én linje");
  assert.match(r.lines.at(-1), /forsøk 3 av 5/);
});

test("audit: en ugyldig signatur stopper med en gang, også etter en forbigående feil", async () => {
  assert.deepEqual(Object.values(await runWith([INVALID])).slice(0, 3), [false, 1, []]);
  const r = await runWith([FETCH_ERROR, INVALID, OK]);
  assert.deepEqual([r.ok, r.calls], [false, 2]);
  assert.match(r.lines.at(-1), /^::error::.*ugyldig: wrangler/);
});

test("audit: gir opp når alle forsøkene gir FETCH_ERROR", async () => {
  const r = await runWith([FETCH_ERROR]);
  assert.deepEqual([r.ok, r.calls, r.waits], [false, DELAYS.length + 1, DELAYS]);
  assert.match(r.lines.at(-1), /^::error::npm audit signatures feilet 5 ganger/);
});

test("ventetiden får plass innenfor tidsgrensen til jobben worker", () => {
  // pr-check.yml kjører kontrollen én gang i jobben worker (timeout-minutes: 10)
  const seconds = DELAYS.reduce((a, b) => a + b, 0);
  assert.ok(seconds <= 4 * 60, `${seconds} s`);
});
