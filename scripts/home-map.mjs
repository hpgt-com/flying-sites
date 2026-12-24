// Henter kildebildet til det første kartbildet på forsiden (lib/home-map.js): flisene fra Kartverket rundt startene i
// hjemmeregionen, med god margin, satt sammen til src/_data/cache/home-map/source.webp. Kjøres for hånd når bygget
// sier at kildebildet ikke dekker startene, eller når kartet er endret:
//
//   npm run home-map

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { firstView, SOURCE_DIR, TILE, VIEW } from "../lib/home-map.js";
import { readSites } from "../lib/site-files.js";
import site from "../src/_data/site.js";

const MARGIN = 128;
const view = firstView(readSites().filter((s) => s.data.region === site.homeRegion).map((s) => s.data.launch));
if (!view) throw new Error("Startene i hjemmeregionen gir ikke ett felles utsnitt på mobil.");
const x = Math.floor((view.x - VIEW.width / 2 - MARGIN) / TILE), y = Math.floor((view.y - VIEW.height / 2 - MARGIN) / TILE);
const columns = Math.ceil((view.x + VIEW.width / 2 + MARGIN) / TILE) - x, rows = Math.ceil((view.y + VIEW.height / 2 + MARGIN) / TILE) - y;

const tiles = [];
for (let row = 0; row < rows; row++) {
  for (let column = 0; column < columns; column++) {
    const url = `https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/${view.zoom}/${y + row}/${x + column}.png`;
    const res = await fetch(url, { headers: { "User-Agent": "flysteder.hpgt.com home-map" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    tiles.push({ input: Buffer.from(await res.arrayBuffer()), left: column * TILE, top: row * TILE });
  }
}
fs.mkdirSync(SOURCE_DIR, { recursive: true });
await sharp({ create: { width: columns * TILE, height: rows * TILE, channels: 3, background: "#ddd" } })
  .composite(tiles).webp({ lossless: true, effort: 6 }).toFile(path.join(SOURCE_DIR, "source.webp"));
fs.writeFileSync(path.join(SOURCE_DIR, "source.json"), JSON.stringify({ zoom: view.zoom, x, y, columns, rows, fetched: new Date().toISOString().slice(0, 10), source: "Kartverket, CC BY 4.0" }, null, 2) + "\n");
console.log(`${tiles.length} fliser på zoom ${view.zoom} → ${SOURCE_DIR}`);
