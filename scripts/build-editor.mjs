// Gjør klar de statiske filene til redigeringsappen (workers/editor/public), før publisering:
//
// - sites.json: listen over stedene (id, navn, region, kommune, status) og kodene skjemaet bruker (retninger,
//   kategorier, nivåer, kilder), fra flystedsfilene og lib/site-rules.js. Selve stedet hentes fra main når det åpnes.
// - vendor/leaflet: kartet, fra den samme låste versjonen som nettstedet bruker.
// - tt.js: Trusted Types-policyene fra nettstedet (src/assets/js/trusted-types.js), som slipper gjennom HTML-en Leaflet lager.
//
// Filene er ikke i Git (workers/editor/.gitignore).
//
//   node scripts/build-editor.mjs

import fs from "node:fs";
import { readSites } from "../lib/site-files.js";
import { SOURCES, STATUSES } from "../lib/site-rules.js";
import { DIRECTIONS, CATEGORIES, LEVELS } from "../lib/site-constants.js";

const OUT = "workers/editor/public";
const sites = readSites()
  .map(({ id, data }) => ({ id, name: data.name, region: data.region ?? "", municipality: data.municipality ?? "", status: data.status }))
  .sort((a, b) => a.name.localeCompare(b.name, "nb"));
const regions = [...new Set(sites.map((s) => s.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "nb"));
fs.writeFileSync(`${OUT}/sites.json`, JSON.stringify({ sites, regions, codes: { DIRECTIONS, CATEGORIES, LEVELS, SOURCES, STATUSES } }) + "\n");

fs.rmSync(`${OUT}/vendor`, { recursive: true, force: true });
fs.mkdirSync(`${OUT}/vendor/leaflet/images`, { recursive: true });
for (const f of ["leaflet.js", "leaflet.css"]) fs.copyFileSync(`node_modules/leaflet/dist/${f}`, `${OUT}/vendor/leaflet/${f}`);
for (const f of fs.readdirSync("node_modules/leaflet/dist/images")) fs.copyFileSync(`node_modules/leaflet/dist/images/${f}`, `${OUT}/vendor/leaflet/images/${f}`);
fs.copyFileSync("src/assets/js/trusted-types.js", `${OUT}/tt.js`);
console.log(`${sites.length} steder → ${OUT}/sites.json, Leaflet og Trusted Types → ${OUT}`);
