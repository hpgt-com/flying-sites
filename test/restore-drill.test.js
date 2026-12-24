// Tester for sjekkene i gjenopprettingsøvelsen (lib/restore-drill.js). Kjør med `npm test`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { expectedRows, drillVerdict } from "../lib/restore-drill.js";
import { backupBody, TABLES } from "../workers/data/src/backup.js";

const files = {
  flight_days: backupBody("flight_days", [{ day: "2026-10-18", site: "heia", flights: 4, pilots: 3, minutes: 120, max_dist: 3.1, max_alt: 950 }, { day: "2026-10-19", site: "heia", flights: 1, pilots: 1, minutes: 20, max_dist: 1, max_alt: 600 }], "2026-10-23"),
  verify_hours: backupBody("verify_hours", [], "2026-10-23"),
  flights: backupBody("flights", [], "2026-10-23"),
};

test("øvelse: radene hver sikkerhetskopifil har", () => {
  assert.deepEqual(expectedRows(files), { flight_days: 2, verify_hours: 0, flights: 0 });
  assert.throws(() => expectedRows({ flight_days: files.flight_days }), /verify_hours: mangler/);
  assert.throws(() => expectedRows({ flight_days: files.verify_hours, verify_hours: files.verify_hours, flights: files.flights }), /feil format/);
});

test("øvelse: dommen fra statusen", () => {
  const expected = { flight_days: 2, verify_hours: 0, flights: 0 };
  assert.equal(drillVerdict(null, expected).done, false);
  assert.equal(drillVerdict({ sources: {} }, expected).done, false, "ikke registrert ennå");
  const ok = { sources: { restore: { tried: "t", ok: "t", lastMs: 120 } }, backup: { restored: { rows: { flight_days: 2, verify_hours: 0, flights: 0 } } } };
  assert.deepEqual(drillVerdict(ok, expected), { done: true, ok: true, reason: "lest inn flight_days: 2, verify_hours: 0, flights: 0 på 120 ms" });
  const failed = { sources: { restore: { tried: "t", errorAt: "t", error: "R2 nede" } }, backup: { restored: null } };
  assert.deepEqual(drillVerdict(failed, expected), { done: true, ok: false, reason: "innlesingen feilet: R2 nede" });
  // En tabell lageret ikke registrerte, ble ikke lest i det hele tatt, selv når ingenting var ventet fra den.
  const short = { sources: { restore: { tried: "t", ok: "t" } }, backup: { restored: { rows: { flight_days: 1 } } } };
  assert.deepEqual(drillVerdict(short, expected), { done: true, ok: false, reason: "rader lest inn stemmer ikke: flight_days: 1 av 2, verify_hours: 0 av 0, flights: 0 av 0" });
});

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("den nattlige kopien kontrollerer alle tabellene", () => {
  const loops = [...read(".github/workflows/backup.yml").matchAll(/for t in ([a-z_ ]+); do/g)].map((m) => m[1].split(" ").sort());
  assert.ok(loops.length);
  for (const tables of loops) assert.deepEqual(tables, Object.keys(TABLES).sort());
});

test("øvelsen og «Gjenoppretting» bruker de samme stegene", () => {
  for (const name of ["recover", "restore-drill"]) {
    const text = read(`.github/workflows/${name}.yml`);
    for (const step of ["uses: $/.github/actions/backup-copy", "run: scripts/restore-archive.sh copy/archive", "node scripts/data-smoke.mjs", "node scripts/restore-drill.mjs verdict"]) {
      assert.ok(text.includes(step), `${name}: ${step}`);
    }
    assert.ok(!text.includes("rclone copy"), `${name}: kopien hentes bare i den felles delen`);
  }
});

test("tabellene og radene i en kopi leses slik den ligger i arkivet", () => {
  const run = (...args) => execFileSync(process.execPath, ["scripts/restore-drill.mjs", ...args], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.deepEqual(run("tables").trim().split("\n"), Object.keys(TABLES));
  assert.throws(() => execFileSync("bash", ["scripts/restore-archive.sh", fs.mkdtempSync(path.join(os.tmpdir(), "tom-")), "--local"], { cwd: new URL("..", import.meta.url), stdio: "pipe" }), /Ingen filer/);
});
