// Stasjonene på svensk side (sources/trafikverket.js, smhi.js og naturvardsverket.js): datasettet i samme form som Holfuys og METs, og
// lagringen etter en henting. Ingen av dem hører til et flysted (site er null), så de teller aldri i vurderingen av et
// sted. Testet i test/swedish-stations.test.js.

import { archiveSource } from "./archive.js";

export const HISTORY_HOURS = 6;
export const KEEP_DAYS = 7;

// Ett element per stasjon { id, name, lat, lon, altitude } med en måling de siste timene, sortert etter navn. head:
// { dataset, source, license }.
export function buildStations(head, stations, rows, now = Date.now()) {
  const items = stations.map((s) => {
    const own = rows.filter((r) => r.station === s.id).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    const last = own[own.length - 1];
    return {
      id: s.id, name: s.name, model: null, site: null, source: head.source, url: null,
      lat: s.lat, lon: s.lon, altitude: s.altitude,
      time: last?.time ?? null,
      wind: last ? { dir: last.dir, speed: last.speed, gust: last.gust, min: null } : null,
      temperature: last?.temperature ?? null, humidity: last?.humidity ?? null, pressure: null, rain: null, extra: null,
      history: own.map((r) => [r.time, r.dir, r.speed, r.gust, null, r.temperature]),
    };
  }).filter((i) => i.time).sort((a, b) => a.name.localeCompare(b.name, "nb"));
  return { ...head, fetched: new Date(now).toISOString(), items };
}

// Lagrer målingene, så datasettet med de siste timene, og til slutt arkivet. De ferske målingene publiseres først, og et
// arkiv som feiler (R2 nede), gir bare en logglinje.
export async function publish(store, env, key, head, stations, measurements, now) {
  await store.addMeasurements(measurements);
  const rows = await store.measurementsSince(key, new Date(now - HISTORY_HOURS * 3600000).toISOString());
  await store.putSnapshot(head.dataset, JSON.stringify(buildStations(head, stations, rows, now)));
  try {
    await archiveSource(store, env, key, stations.map((s) => ({ source: key, ...s, model: null, site: null })), KEEP_DAYS, now);
  } catch (err) {
    console.warn(`${head.source}: arkivet: ${err.message}`);
  }
}
