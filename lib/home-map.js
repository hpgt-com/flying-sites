// Det første kartbildet på forsiden på mobil: et utsnitt av Kartverkets kart over hjemmeregionen, likt det Leaflet
// viser når siden åpnes. Det ligger i siden fra bygget, så kartet synes med en gang, også mens skriptene og flisene
// fortsatt er på vei på et tregt nett. Leaflets egne fliser legger seg oppå, og home.js tar bildet bort.
//
// Kilden er noen fliser satt sammen (src/_data/cache/home-map/, hentet med `npm run home-map`), større enn utsnittet.
// Bygget klipper ut midten av startene, så et nytt sted i regionen flytter utsnittet uten at kilden må hentes på nytt.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export const SOURCE_DIR = "src/_data/cache/home-map";
export const TILE = 256;
// Kartet på mobil (styles.css .map--home): høyst 640 px bredt (.home) og 341 px høyt (--map-full minus kredittlinjen).
export const VIEW = { width: 640, height: 341 };
// Den smaleste skjermen utsnittet skal stemme på, og luften home.js legger rundt startene (fitAllSites).
const MIN_WIDTH = 320;
const PADDING = 30;

// Posisjonen i piksler i hele verdenskartet på et zoomnivå (Web Mercator, som L.CRS.EPSG3857).
export function project(lat, lon, zoom) {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

// Utsnittet Leaflets fitBounds gir for startene i kartet på mobil: { zoom, x, y } med midten i piksler, eller null uten
// steder, eller når smale og brede telefoner ville fått hvert sitt zoomnivå.
export function firstView(points) {
  if (!points.length) return null;
  const zoomFor = (width) => {
    for (let zoom = 18; zoom >= 0; zoom--) {
      const b = box(points, zoom);
      if (b.maxX - b.minX <= width - 2 * PADDING && b.maxY - b.minY <= VIEW.height - 2 * PADDING) return zoom;
    }
    return 0;
  };
  const zoom = zoomFor(VIEW.width);
  if (zoomFor(MIN_WIDTH) !== zoom) return null;
  const b = box(points, zoom);
  return { zoom, x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

function box(points, zoom) {
  const all = points.map((p) => project(p.lat, p.lon, zoom));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// Utsnittet i kildebildet, eller null når kilden er på et annet zoomnivå eller ikke dekker det (da må den hentes på nytt).
// source: { zoom, x, y, columns, rows }, med den første flisen i x og y.
export function cropFor(view, source) {
  if (!view || !source || view.zoom !== source.zoom) return null;
  const left = Math.round(view.x - VIEW.width / 2) - source.x * TILE;
  const top = Math.round(view.y - VIEW.height / 2) - source.y * TILE;
  if (left < 0 || top < 0 || left + VIEW.width > source.columns * TILE || top + VIEW.height > source.rows * TILE) return null;
  return { left, top, width: VIEW.width, height: VIEW.height };
}

// Klipper ut og skriver bildet til <outputDir>/assets/img/, med hashen av innholdet i adressen som de andre filene under
// /assets/ (lib/assets.js). Gir { url, width, height, zoom }, eller null når kilden ikke passer;
// siden virker da som før, bare uten det første bildet.
export async function buildHomeMap(points, outputDir, dir = SOURCE_DIR) {
  const meta = path.join(dir, "source.json");
  const view = firstView(points);
  const crop = fs.existsSync(meta) ? cropFor(view, JSON.parse(fs.readFileSync(meta, "utf8"))) : null;
  if (!crop) {
    console.warn("[home-map] Kildebildet dekker ikke startene i hjemmeregionen. Kjør `npm run home-map`.");
    return null;
  }
  const image = await sharp(path.join(dir, "source.webp")).extract(crop).webp({ quality: 70, effort: 6 }).toBuffer();
  const hash = crypto.createHash("sha256").update(image).digest("hex").slice(0, 8);
  fs.mkdirSync(path.join(outputDir, "assets", "img"), { recursive: true });
  fs.writeFileSync(path.join(outputDir, "assets", "img", "home-map.webp"), image);
  return { url: `/assets/img/home-map.webp?v=${hash}`, width: crop.width, height: crop.height, zoom: view.zoom };
}
