// Kontrollerer signaturene og attestasjonene til de installerte pakkene med `npm audit signatures`, i mappen den
// kjøres fra. Brukes av jobben worker i .github/workflows/pr-check.yml (i workers/data).
//
//   node ../../scripts/audit-signatures.mjs
//
// npm-registeret svarer av og til feil i et par minutter: «OK» i stedet for JSON på attestasjonene (FETCH_ERROR),
// eller nettverksfeil. Da prøves det igjen, med økende ventetid (DELAYS). En ugyldig eller manglende signatur, og alle
// andre feil, stopper med en gang. Kontrollen svekkes ikke: bare et forsøk der hele kontrollen går gjennom, godkjennes.
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

// Sekunder mellom forsøkene: 5 forsøk og inntil 3 min 45 s venting. Feilene hos npm har vart i 1–3 minutter.
// Samme skript som i hpgt-com/competition.
export const DELAYS = [15, 30, 60, 120];

// Feilkoder fra npm som betyr at registeret eller nettverket svarte feil, ikke at en pakke er feil.
const TRANSIENT_CODES = new Set([
  "FETCH_ERROR", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "ESOCKETTIMEDOUT", "EAI_AGAIN",
  "E429", "E500", "E502", "E503", "E504",
]);
// Sigstore (tuf-js) gir ingen feilkode når rotnøklene ikke kan lastes ned.
const TRANSIENT_SUMMARIES = [/^Failed to download\b/];

// Tolker JSON-svaret fra `npm audit signatures --json` og exit-koden.
// Gir { ok: true }, { ok: false, transient: true, reason } eller { ok: false, transient: false, reason }.
export function classify(status, stdout) {
  let result;
  try {
    result = JSON.parse(stdout);
  } catch {
    result = null;
  }
  const invalid = result?.invalid ?? [];
  const missing = result?.missing ?? [];
  if (invalid.length || missing.length) {
    const list = [...invalid.map((p) => `ugyldig: ${p.name}@${p.version}`), ...missing.map((p) => `mangler: ${p.name}@${p.version}`)];
    return { ok: false, transient: false, reason: `signaturer eller attestasjoner som ikke stemmer (${list.join(", ")})` };
  }
  if (status === 0) return { ok: true };
  const error = result?.error;
  if (!error) return { ok: false, transient: false, reason: `npm avsluttet med kode ${status} uten et svar som kan tolkes` };
  // På én linje: GitHub viser bare første linje i ::warning:: og ::error::, og npm-meldingen kan inneholde linjeskift
  const reason = [error.code, error.summary].filter(Boolean).join(": ").replace(/\s+/g, " ").trim();
  const transient = TRANSIENT_CODES.has(error.code) || (!error.code && TRANSIENT_SUMMARIES.some((r) => r.test(error.summary ?? "")));
  return { ok: false, transient, reason };
}

function runNpm() {
  const r = spawnSync("npm", ["audit", "signatures", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (r.error) throw r.error;
  return { status: r.status, stdout: r.stdout };
}

// Kjører kontrollen til den går gjennom, til en feil som ikke er forbigående, eller til forsøkene er brukt opp.
// Gir true når signaturene er kontrollert.
export async function audit({ run = runNpm, wait = (s) => sleep(s * 1000), delays = DELAYS, log = console.log } = {}) {
  const attempts = delays.length + 1;
  for (let i = 0; i < attempts; i++) {
    const { status, stdout } = run();
    const result = classify(status, stdout);
    if (result.ok) {
      log(`Signaturene er kontrollert${i ? ` (forsøk ${i + 1} av ${attempts})` : ""}.`);
      return true;
    }
    if (!result.transient) {
      log(`::error::npm audit signatures: ${result.reason}`);
      return false;
    }
    if (i === attempts - 1) {
      log(`::error::npm audit signatures feilet ${attempts} ganger: ${result.reason}`);
      return false;
    }
    log(`::warning::npm audit signatures: ${result.reason} (forsøk ${i + 1} av ${attempts}). Prøver igjen om ${delays[i]} s`);
    await wait(delays[i]);
  }
  return false;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = (await audit()) ? 0 : 1;
}
