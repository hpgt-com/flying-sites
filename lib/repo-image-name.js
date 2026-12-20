// Filnavnene til bildene i mappen til et flysted (se lib/site-images.js). Uten Node-moduler, så redigeringsappen
// (workers/editor) bruker de samme navnene som byggingen og `npm run images`.

import { PHOTO_DIRECTIONS } from "./photo-name.js";

export const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
export const IMAGE_FIELDS = ["overview", "takeoff", "landing"];

// Filnavnet (uten filtype) for et bilde. direction er en engelsk kode (SE), category er "SPG" eller null.
export function repoImageName({ siteId, field, direction = null, category = null, nr }) {
  return [siteId, field, direction?.toLowerCase(), category?.toLowerCase(), nr].filter(Boolean).join("-");
}

// Tolker et filnavn (med eller uten mappe) i mappen til flystedet. Gir null hvis navnet ikke følger mønsteret.
export function parseRepoImageName(file, siteId) {
  const name = String(file).split("/").pop();
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : "";
  if (!IMAGE_EXTENSIONS.includes(ext)) return null;
  const base = name.slice(0, dot);
  if (!base.startsWith(`${siteId}-`)) return null;
  const m = /^(overview|takeoff|landing)(?:-([a-z]{1,2}))?(?:-(spg))?-([1-9]\d*)$/.exec(base.slice(siteId.length + 1));
  if (!m) return null;
  const [, field, dir, spg, nr] = m;
  const direction = dir ? dir.toUpperCase() : null;
  if (direction && (field !== "takeoff" || !PHOTO_DIRECTIONS.includes(direction))) return null;
  if (spg && field !== "landing") return null;
  return { file, field, direction, category: spg ? "SPG" : null, nr: Number(nr) };
}
