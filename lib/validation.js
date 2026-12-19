// Byggingen skal feile hvis en flystedsfil er ugyldig.

import fs from "node:fs";
import path from "node:path";
import { MAX_ORIGINAL_BYTES } from "./images.js";
import { readDrawing, validateDrawing } from "./drawing.js";
import { listSiteImages } from "./site-images.js";
import { validateFrontMatter } from "./site-rules.js";

export { ALLOWED_KEYS, SOURCES, STATUSES } from "./site-rules.js";

// Eleventy legger egne felt til dataobjektet, så ukjente nøkler sjekkes mot front matter slik den står i filen.
export function validateSite(data, inputPath, frontMatter) {
  const errors = [];
  const dir = path.dirname(inputPath);
  const dirName = path.basename(dir);

  errors.push(...validateFrontMatter(data, dirName, frontMatter ?? null));

  // Filer fra Strava, kameraer osv. har tilfeldige navn. Byggingen finner bildene etter navn (lib/site-images.js),
  // så et bilde med feil navn ellers ville forsvunnet stille fra siden.
  const { images, invalid } = listSiteImages(dir, dirName);
  for (const file of invalid) {
    errors.push(`bildet ${file} har feil navn. Bilder heter ${dirName}-overview-1.jpg, ${dirName}-takeoff-se-1.jpg, ${dirName}-landing-1.jpg eller ${dirName}-landing-spg-1.jpg. Bruk \`npm run images\``);
  }
  for (const { file } of images) {
    const size = fs.statSync(path.join(dir, file)).size;
    if (size > MAX_ORIGINAL_BYTES) {
      errors.push(`bildet ${file} er ${(size / 1024 / 1024).toFixed(1)} MB (maks ${MAX_ORIGINAL_BYTES / 1024 / 1024} MB). Kjør \`npm run images\` for å skalere det ned`);
    }
  }
  const routes = (data.access?.routes ?? []).filter((r) => r.file);
  routes.forEach((route, i) => {
    if (!fs.existsSync(path.join(dir, route.file))) errors.push(`gangruten ${route.file} finnes ikke`);
    const expected = routes.length === 1 ? `${dirName}-route.gpx` : `${dirName}-route-${i + 1}.gpx`;
    if (route.file !== expected) errors.push(`gangruten ${route.file} skal hete ${expected}`);
  });

  // Tegningen til 3D-visningen (valgfri), se lib/drawing.js.
  try {
    const drawing = readDrawing(dir, dirName);
    if (drawing) errors.push(...validateDrawing(drawing, data.launch).map((e) => `${dirName}-drawing.geojson: ${e}`));
  } catch (err) {
    errors.push(`${dirName}-drawing.geojson er ikke gyldig JSON: ${err.message}`);
  }

  return errors.map((e) => `${inputPath}: ${e}`);
}
