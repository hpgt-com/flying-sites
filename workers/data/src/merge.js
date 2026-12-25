// Flere kilder sendt som ett datasett. Ren funksjon, testet i test/data-worker.test.js.

const DATASET = "stations";

// Stasjonsdatasettet fra kildene i den rekkefølgen de er gitt: Holfuys stasjoner først, så METs, Trafikverkets, SMHIs og
// Naturvårdsverkets, med den nyeste hentetiden, lisensene og alle kildene nevnt. En kilde uten noe ennå (null) hoppes over. null når ingen har noe.
export function mergeStations(...bodies) {
  const parts = bodies.filter(Boolean).map((b) => JSON.parse(b));
  if (!parts.length) return null;
  const merged = {
    dataset: DATASET,
    source: parts.map((p) => p.source).join(", "),
    fetched: parts.map((p) => p.fetched).sort().pop(),
    items: parts.flatMap((p) => (p.items ?? []).map((i) => ({ source: p.source, ...i }))),
  };
  const license = parts.map((p) => p.license).filter(Boolean);
  if (license.length) merged.license = license.join("; ");
  return JSON.stringify(merged);
}
