// Bilder som lastes opp i redigeringsappen. Nettleseren skalerer bildet ned og lager en ny JPEG, men det er her
// det sjekkes: bare JPEG, høyst 2560 px og 2 MB, all metadata fjernes (også GPS), og fotografen og lisensen
// skrives inn som XMP, slik `npm run images` gjør. Filnavnene følger lib/repo-image-name.js.

import photoCredit from "../../../src/_data/photoCredit.json" with { type: "json" };
import { stripJpeg } from "../../../lib/jpeg.js";
import { xmpFor } from "../../../lib/photo-xmp.js";
import { PHOTO_DIRECTIONS } from "../../../lib/photo-name.js";
import { repoImageName, parseRepoImageName } from "../../../lib/repo-image-name.js";

// Tre bilder holder seg godt innenfor 10 ms CPU-tid på gratisplanen (målt med 1,5 MB per bilde).
export const MAX_IMAGES = 3;
// Samme grenser som originalene i repoet (lib/images.js).
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 2560;
// Typene i skjemaet, med feltet og kategorien i filnavnet.
export const IMAGE_KINDS = {
  overview: { field: "overview", category: null },
  takeoff: { field: "takeoff", category: null },
  landing: { field: "landing", category: null },
  "landing-spg": { field: "landing", category: "SPG" },
};
export const LICENSE_TEXT = `Jeg tok bildet selv, eller har lov fra fotografen, og det publiseres under ${photoCredit.license}.`;

// Fotografen og lisensen. Er det standardfotografen, brukes hele teksten og nettstedet fra photoCredit.json.
export function creditFor(photographer) {
  const creator = String(photographer ?? "").trim();
  if (creator === photoCredit.creator) return { ...photoCredit };
  return { creator, copyright: `© ${creator}`, license: photoCredit.license, licenseUrl: photoCredit.licenseUrl };
}

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const XMP_HEADER = "http://ns.adobe.com/xap/1.0/\0";

// Tar bort APP1–APP15 og kommentarer (EXIF, GPS, XMP, ICC, IPTC, kameraets egne data) fra en JPEG, også mellom
// skanningene og etter slutten av bildet (lib/jpeg.js), og legger inn XMP med fotografen. Gir { bytes, width, height }, eller kaster en feil med en norsk melding.
export function cleanJpeg(input, credit) {
  const raw = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (raw.length < 4 || raw[0] !== 0xff || raw[1] !== 0xd8) throw new Error("er ikke en JPEG");
  let src;
  try { src = stripJpeg(raw); } catch { throw new Error("er en ødelagt JPEG"); }
  const keep = [];
  let pos = 2, width = 0, height = 0, scan = -1;
  while (pos < src.length) {
    if (src[pos] !== 0xff) throw new Error("er en ødelagt JPEG");
    let m = src[pos + 1];
    while (m === 0xff && pos + 2 < src.length) { pos++; m = src[pos + 1]; }
    if (m === 0xda) { scan = pos; break; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { pos += 2; continue; }
    if (pos + 4 > src.length) throw new Error("er en ødelagt JPEG");
    const len = (src[pos + 2] << 8) | src[pos + 3];
    const end = pos + 2 + len;
    if (len < 2 || end > src.length) throw new Error("er en ødelagt JPEG");
    if (SOF.has(m)) {
      if (len < 7) throw new Error("er en ødelagt JPEG");
      height = (src[pos + 5] << 8) | src[pos + 6];
      width = (src[pos + 7] << 8) | src[pos + 8];
    }
    const drop = (m >= 0xe1 && m <= 0xef) || m === 0xfe;
    if (!drop) keep.push(src.subarray(pos, end));
    pos = end;
  }
  if (scan < 0 || !width || !height) throw new Error("er en ødelagt JPEG");
  if (Math.max(width, height) > MAX_IMAGE_SIDE) throw new Error(`er ${width} × ${height} px (høyst ${MAX_IMAGE_SIDE} px på den lengste siden)`);

  const xmp = new TextEncoder().encode(XMP_HEADER + xmpFor(credit));
  if (xmp.length + 2 > 0xffff) throw new Error("har for lang fotograftekst");
  const app1 = new Uint8Array(4 + xmp.length);
  app1.set([0xff, 0xe1, ((xmp.length + 2) >> 8) & 0xff, (xmp.length + 2) & 0xff]);
  app1.set(xmp, 4);
  // JFIF (APP0) skal stå først, så XMP legges etter det.
  const app0 = keep.length && keep[0][1] === 0xe0 ? [keep.shift()] : [];
  const parts = [Uint8Array.of(0xff, 0xd8), ...app0, app1, ...keep, src.subarray(scan)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  if (out.length > MAX_IMAGE_BYTES) throw new Error(`er ${(out.length / 1024 / 1024).toFixed(1)} MB (høyst 2 MB)`);
  return { bytes: out, width, height };
}

// Base64 for GitHub. Innebygd der det finnes (Uint8Array.prototype.toBase64 i Workers, Buffer i Node), siden en løkke i
// JavaScript over 2 MB bruker mer CPU-tid enn gratisplanen gir.
export function toBase64(bytes) {
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  if (globalThis.Buffer) return globalThis.Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("base64");
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Fotografen står i pull requesten og i bildet: uten kontrolltegn, og uten tegn som blir lenker, omtaler eller HTML.
const plain = (s, max) => String(s ?? "").replace(/\p{Cc}+/gu, " ").replace(/[@<>[\]`|*_#\\]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

// Bildene i et forslag. images: [{ kind, direction, photographer, bytes (Uint8Array) }]. existing: stiene i mappen på
// main. Gir { changes: [{ path, base64 }], list: [{ path, kind, direction, photographer }] } eller { error }.
export function prepareImages(id, images, licensed, existing) {
  if (images == null) return { changes: [], list: [] };
  if (!Array.isArray(images)) return { error: "Ugyldige bilder" };
  if (!images.length) return { changes: [], list: [] };
  if (images.length > MAX_IMAGES) return { error: `Høyst ${MAX_IMAGES} bilder i ett forslag` };
  if (licensed !== true) return { error: "Bekreft at bildene kan publiseres under lisensen" };
  const taken = (existing ?? []).map((p) => parseRepoImageName(p, id)).filter(Boolean);
  const changes = [], list = [];
  for (const [i, img] of images.entries()) {
    const n = i + 1;
    const kind = IMAGE_KINDS[img?.kind];
    if (!kind) return { error: `Bilde ${n}: velg hva bildet viser` };
    const direction = img.direction ? String(img.direction) : null;
    if (direction && (kind.field !== "takeoff" || !PHOTO_DIRECTIONS.includes(direction))) return { error: `Bilde ${n}: ugyldig retning` };
    const photographer = plain(img.photographer, 80);
    if (photographer.length < 2) return { error: `Bilde ${n}: skriv hvem som tok bildet` };
    if (!(img.bytes instanceof Uint8Array)) return { error: `Bilde ${n} mangler` };
    if (img.bytes.length > MAX_IMAGE_BYTES) return { error: `Bilde ${n} er større enn 2 MB` };
    let clean;
    try { clean = cleanJpeg(img.bytes, creditFor(photographer)); } catch (e) { return { error: `Bilde ${n} ${e.message}` }; }
    // Neste ledige nummer for feltet, som `npm run images`.
    const nr = 1 + Math.max(0, ...taken.filter((t) => t.field === kind.field).map((t) => t.nr));
    const name = repoImageName({ siteId: id, field: kind.field, direction, category: kind.category, nr });
    const path = `src/sites/${id}/${name}.jpg`;
    taken.push({ field: kind.field, nr });
    changes.push({ path, base64: toBase64(clean.bytes) });
    list.push({ path, kind: img.kind, direction, photographer, width: clean.width, height: clean.height });
  }
  return { changes, list };
}

// Bildene i mappen til et sted, for skjemaet: [{ path, field, direction, category, nr }], sortert som på siden.
export function siteImages(id, paths) {
  const order = ["overview", "takeoff", "landing"];
  return (paths ?? []).map((p) => parseRepoImageName(p, id)).filter(Boolean)
    .sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field) || a.nr - b.nr)
    .map((i) => ({ path: i.file, field: i.field, direction: i.direction, category: i.category, nr: i.nr }));
}
