// Fjerner metadata fra JPEG-bilder som lastes opp. Brukes av «Meld fra» (workers/data/src/report-images.js) og av
// redigeringsappen (workers/editor/src/images.js), så begge fjerner det samme. Ingen node:-moduler.

// JPEG uten metadata: segmentene APP1–APP15 (Exif med GPS, XMP, ICC, Photoshop) og kommentarer (COM) fjernes, også
// mellom skanningene i en progressiv JPEG, og alt etter slutten (EOI), der noen telefoner legger video eller andre
// data. Resten (APP0/JFIF, tabellene, rammen og bildedataene) kopieres som det er. Kaster en feil når filen ikke er en
// gyldig JPEG eller ikke slutter med EOI.
export function stripJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("not-jpeg");
  const parts = [bytes.subarray(0, 2)];
  let i = 2;
  for (;;) {
    if (i + 1 >= bytes.length || bytes[i] !== 0xff) throw new Error("bad-jpeg");
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; } // utfylling
    if (marker === 0xd9) { parts.push(bytes.subarray(i, i + 2)); break; } // EOI: resten kastes
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { parts.push(bytes.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > bytes.length) throw new Error("bad-jpeg");
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2 || i + 2 + len > bytes.length) throw new Error("bad-jpeg");
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) parts.push(bytes.subarray(i, i + 2 + len));
    i += 2 + len;
    if (marker === 0xda) {
      // Bildedataene etter SOS går til neste markør som ikke er 0xFF00 (et 0xFF i dataene) eller RST0–7.
      const start = i;
      // indexOf er innebygd og langt raskere enn en løkke over hver byte (gratisplanen gir 10 ms CPU-tid).
      for (;;) {
        i = bytes.indexOf(0xff, i);
        if (i < 0 || i + 1 >= bytes.length) throw new Error("bad-jpeg");
        const next = bytes[i + 1];
        if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
        i += 2;
      }
      parts.push(bytes.subarray(start, i));
    }
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
