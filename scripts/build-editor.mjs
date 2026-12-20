// Gjør klar de statiske filene til redigeringsappen (workers/editor/public), før publisering:
//
// - sites.json: listen over stedene (id, navn, region, kommune, status, nivå, kategorier, kursplass) og kodene skjemaet bruker (retninger,
//   kategorier, nivåer, kilder), fra flystedsfilene og lib/site-rules.js. Selve stedet hentes fra main når det åpnes.
// - vendor/leaflet: kartet, fra den samme låste versjonen som nettstedet bruker.
// - tt.js: Trusted Types-policyene fra nettstedet (src/assets/js/trusted-types.js), som slipper gjennom HTML-en Leaflet lager.
// - theme.css, fonts/ og icon.svg: fargene, skriftene og ikonet fra nettstedet, så appen ser ut som flysteder.hpgt.com.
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
  .map(({ id, data }) => ({ id, name: data.name, region: data.region ?? "", municipality: data.municipality ?? "", status: data.status,
    level: data.level ?? null, categories: data.categories ?? [], training_site: data.training_site === true }))
  .sort((a, b) => a.name.localeCompare(b.name, "nb"));
const regions = [...new Set(sites.map((s) => s.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "nb"));
fs.writeFileSync(`${OUT}/sites.json`, JSON.stringify({ sites, regions, codes: { DIRECTIONS, CATEGORIES, LEVELS, SOURCES, STATUSES } }) + "\n");

fs.rmSync(`${OUT}/vendor`, { recursive: true, force: true });
fs.mkdirSync(`${OUT}/vendor/leaflet/images`, { recursive: true });
for (const f of ["leaflet.js", "leaflet.css"]) fs.copyFileSync(`node_modules/leaflet/dist/${f}`, `${OUT}/vendor/leaflet/${f}`);
for (const f of fs.readdirSync("node_modules/leaflet/dist/images")) fs.copyFileSync(`node_modules/leaflet/dist/images/${f}`, `${OUT}/vendor/leaflet/images/${f}`);
fs.copyFileSync("src/assets/js/trusted-types.js", `${OUT}/tt.js`);

// Det samme utseendet som nettstedet: fargene (lyst og mørkt) fra :root i styles.css, Barlow-skriftene og ikonet.
// Appen har ikke fargeknappen, så mørkt følger innstillingen på enheten.
const styles = fs.readFileSync("src/assets/css/styles.css", "utf8");
const block = (selector) => {
  const start = styles.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Fant ikke ${selector} i styles.css`);
  return styles.slice(styles.indexOf("{", start) + 1, styles.indexOf("}", start)).trim();
};
const faces = fs.readFileSync("src/assets/css/fonts.css", "utf8").split("\n")
  .filter((l) => l.startsWith("@font-face") && /"Barlow( Condensed)?( Fallback)?"/.test(l))
  .map((l) => l.replace("../fonts/", "fonts/"));
fs.writeFileSync(`${OUT}/theme.css`, [
  "/* Laget av scripts/build-editor.mjs fra src/assets/css/styles.css og fonts.css. Ikke rediger. */",
  ...faces,
  `:root {\n  ${block(":root")}\n}`,
  `@media (prefers-color-scheme: dark) {\n  :root {\n  ${block(':root[data-theme="dark"]')}\n  }\n}`,
  "",
].join("\n"));
fs.rmSync(`${OUT}/fonts`, { recursive: true, force: true });
fs.mkdirSync(`${OUT}/fonts`);
for (const [pkg, w] of [["barlow", 400], ["barlow", 600], ["barlow-condensed", 700]]) {
  fs.copyFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`, `${OUT}/fonts/${pkg}-latin-${w}-normal.woff2`);
}
for (const pkg of ["barlow", "barlow-condensed"]) fs.copyFileSync(`node_modules/@fontsource/${pkg}/LICENSE`, `${OUT}/fonts/LICENSE-${pkg}.txt`);
fs.copyFileSync("src/assets/img/icon.svg", `${OUT}/icon.svg`);
// Forhåndsvisningen i appen bruker stilarket til nettstedet, i en egen skygge-DOM så det ikke blandes med appens.
fs.copyFileSync("src/assets/css/styles.css", `${OUT}/site.css`);
console.log(`${sites.length} steder → ${OUT}/sites.json, Leaflet, Trusted Types, tema, skrifter og ikon → ${OUT}`);
