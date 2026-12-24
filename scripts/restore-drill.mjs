// Stegene for sikkerhetskopien i «Gjenoppretting» og øvelsen (lib/restore-drill.js), kjøres av
// .github/actions/backup-copy, .github/workflows/recover.yml og .github/workflows/restore-drill.yml:
//
//   node scripts/restore-drill.mjs tables                    tabellene som sikkerhetskopieres, én per linje
//   node scripts/restore-drill.mjs expected <arkiv>          rader per tabell i <arkiv>/backup/<table>/latest.json, som
//                                                            JSON på stdout
//   node scripts/restore-drill.mjs verdict <status-adresse> <forventet json> [maks sekunder]
//                                                            spør statusen til gjenopprettingen er registrert; exit 1 ved feil
import fs from "node:fs";
import path from "node:path";
import { TABLES } from "../workers/data/src/backup.js";
import { expectedRows, drillVerdict } from "../lib/restore-drill.js";

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "tables") {
  console.log(Object.keys(TABLES).join("\n"));
} else if (cmd === "expected") {
  const files = {};
  for (const table of Object.keys(TABLES)) {
    const file = path.join(args[0], "backup", table, "latest.json");
    if (fs.existsSync(file)) files[table] = fs.readFileSync(file, "utf8");
  }
  console.log(JSON.stringify(expectedRows(files)));
} else if (cmd === "verdict") {
  const [url, expectedJson, maxSeconds = "240"] = args;
  const expected = JSON.parse(expectedJson);
  const until = Date.now() + Number(maxSeconds) * 1000;
  let verdict = { done: false, ok: false, reason: "ikke spurt" };
  while (Date.now() < until) {
    try {
      const r = await fetch(`${url}/v1/status.json`, { signal: AbortSignal.timeout(10000) });
      verdict = drillVerdict(r.ok ? await r.json() : null, expected);
    } catch (err) {
      verdict = { done: false, ok: false, reason: `status: ${err.message}` };
    }
    console.log(`${new Date().toISOString()} ${verdict.reason}`);
    if (verdict.done) break;
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
  if (!verdict.ok) { console.error(`Gjenopprettingen feilet: ${verdict.reason}`); process.exit(1); }
} else {
  console.error("Bruk: node scripts/restore-drill.mjs tables | expected <arkiv> | verdict <adresse> <forventet json> [sekunder]");
  process.exit(2);
}
