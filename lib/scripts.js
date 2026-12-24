// Skriptene og stilarkene slik de publiseres. Hvert skript i src/assets/js/ er en inngang: modulene det importerer (fra
// mappen med samme navn, common/, home/ og stations/) settes sammen til én fil, og kommentarer og mellomrom fjernes
// (esbuild). Slik kan koden være delt i små filer uten at en telefon på et tregt nett må hente flere. Stilarkene
// krympes på samme måte.

import fs from "node:fs";
import path from "node:path";
import { buildSync, transformSync } from "esbuild";

const JS_DIR = "src/assets/js";
const CSS_DIR = "src/assets/css";
// Kopien fra GoatCounter publiseres uendret.
const UNCHANGED = new Set(["goatcounter.js"]);

// Kilden er skrevet i ES2020 (eslint.config.js), og esbuild bruker ikke noe nyere når den krymper den.
const TARGET = "es2020";

const byExtension = (dir, ext) => fs.readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => path.join(dir, f));

// Adressene under /assets/ med innholdet: Map("/assets/js/home.js" → Buffer).
export function buildAssets() {
  const out = new Map();
  const scripts = byExtension(JS_DIR, ".js");
  const { outputFiles } = buildSync({
    entryPoints: scripts.filter((f) => !UNCHANGED.has(path.basename(f))), outdir: "/", write: false, bundle: true, minify: true,
    format: "iife", target: TARGET, charset: "utf8", logLevel: "warning",
  });
  for (const f of outputFiles) out.set(`/assets/js/${path.basename(f.path)}`, Buffer.from(f.contents));
  for (const f of scripts) if (UNCHANGED.has(path.basename(f))) out.set(`/assets/js/${path.basename(f)}`, fs.readFileSync(f));
  for (const f of byExtension(CSS_DIR, ".css")) {
    const { code } = transformSync(fs.readFileSync(f, "utf8"), { loader: "css", minify: true, charset: "utf8", logLevel: "warning" });
    out.set(`/assets/css/${path.basename(f)}`, Buffer.from(code));
  }
  return out;
}

let built = null;
// De samme filene for hele bygget. fresh setter dem sammen på nytt (hver gang utviklingsserveren bygger).
export function publishedAssets({ fresh = false } = {}) {
  if (!built || fresh) built = buildAssets();
  return built;
}

export function writeAssets(outputDir) {
  for (const [url, content] of publishedAssets({ fresh: true })) {
    const file = path.join(outputDir, url);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}
