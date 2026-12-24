// Versjonsnumre på CSS- og JS-filer: "/assets/css/styles.css" blir "/assets/css/styles.css?v=1a2b3c4d",
// der nummeret er en hash av innholdet. Når filen endres, endres også adressen, så nettlesere (særlig på mobil)
// henter den nye filen i stedet for en gammel kopi fra cachen. GitHub Pages lar filer ligge i cachen i 10 min.

import crypto from "node:crypto";
import fs from "node:fs";
import { publishedAssets } from "./scripts.js";

// Hvor filene under /assets/ kommer fra (det samme som passthrough-kopieringen i eleventy.config.js).
const SOURCES = [
  ["/assets/leaflet-markercluster/", "node_modules/leaflet.markercluster/dist/"],
  ["/assets/leaflet/", "node_modules/leaflet/dist/"],
  ["/assets/", "src/assets/"],
];

const cache = new Map();

export function assetUrl(url) {
  // Skript og stilark: hashen av det som publiseres, så også en endring i en modul skriptet importerer, gir ny adresse.
  const published = /^\/assets\/(js|css)\//.test(url) ? publishedAssets().get(url) : null;
  if (published) return `${url}?v=${hashOf(published)}`;
  const match = SOURCES.find(([prefix]) => url.startsWith(prefix));
  if (!match) return url;
  const file = match[1] + url.slice(match[0].length);
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return url; // ikke en kildefil; brukes som den er
  }
  const key = `${file}:${stat.mtimeMs}:${stat.size}`;
  if (!cache.has(key)) {
    cache.set(key, `${url}?v=${hashOf(fs.readFileSync(file))}`);
  }
  return cache.get(key);
}

function hashOf(content) {
  return crypto.createHash("sha256").update(content).digest("hex").slice(0, 8);
}
