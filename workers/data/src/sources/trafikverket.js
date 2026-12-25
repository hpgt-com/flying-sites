// Målt vind fra Trafikverkets veistasjoner i Sverige (WeatherMeasurepoint i det åpne API-et), i samme stasjonsdatasett
// som Holfuy og MET. Bare stasjonene innenfor NEAR_KM km fra et startsted beholdes, det vil si dem like over
// Riksgrensen. Én forespørsel hvert tiende minutt gir både stasjonene og den siste observasjonen fra hver av dem.
// Målingene lagres og arkiveres som METs. Testet i test/trafikverket.test.js.
//
// Kilden kjører bare når TRAFIKVERKET_ENABLED er "true" (wrangler.toml) og nøkkelen
// TRAFIKVERKET_KEY er satt som hemmelighet i Cloudflare. Er den av, hentes ingenting, og stasjonene er heller ikke med i
// /v1/stations.json. Fremgangsmåten står i docs/operations.md, «Værstasjoner (Trafikverket)».

import { archiveSource } from "../archive.js";
import { num } from "../measurements.js";

export const DATASET = "stations-trafikverket";
export const SOURCE = "Trafikverket";
// Avtalen for API-et (data.trafikverket.se) gir dataene under CC0.
export const LICENSE = "CC0 1.0, Trafikverket";
// Nøkkelen til kilden i lageret og arkivet (measurements.js).
export const KEY = "trafikverket";
export const HISTORY_HOURS = 6;
export const KEEP_DAYS = 7;
export const NEAR_KM = 50;
// Høyst så mange stasjoner, de nærmeste et startsted først, så kilden holder seg innenfor kvoten for skrevne rader
// (test/data-quota.test.js) også om Trafikverket setter opp flere.
export const MAX_STATIONS = 10;
// API-et gir den siste observasjonen uansett alder. Eldre enn dette lagres den ikke, så en stasjon som er nede, ikke
// skrives til lageret på nytt i hver kjøring.
export const MAX_AGE_HOURS = 2;
const API_URL = "https://api.trafikinfo.trafikverket.se/v2/data.json";
const USER_AGENT = "hpgt-flysteder/1.0 (https://flysteder.hpgt.com)";
// Nummeret brukes i stien til filene i arkivet, så bare enkle tegn godtas.
const STATION_ID = /^[A-Za-z0-9_-]{1,40}$/;

export const isEnabled = (env) => env.TRAFIKVERKET_ENABLED === "true" && Boolean(env.TRAFIKVERKET_KEY);

const xml = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Boksen rundt startstedene med `km` km på hver side: "vest sør, øst nord".
export function areaBox(sites, km = NEAR_KM) {
  const lats = sites.map((s) => s.lat), lons = sites.map((s) => s.lon);
  const dLat = km / 111;
  const south = Math.min(...lats) - dLat, north = Math.max(...lats) + dLat;
  // Lengdegradene er kortest lengst nord, så boksen er bred nok der også.
  const dLon = km / (111 * Math.cos(north * Math.PI / 180));
  const p = (lon, lat) => `${lon.toFixed(3)} ${lat.toFixed(3)}`;
  return `${p(Math.min(...lons) - dLon, south)}, ${p(Math.max(...lons) + dLon, north)}`;
}

// Spørringen, med bare feltene parseMeasurepoints leser. Nøkkelen står i den, så den logges aldri.
export function query(key, sites) {
  const include = ["Id", "Name", "Geometry.WGS84", "Observation.Sample", "Observation.Wind", "Observation.Air", "Observation.Aggregated10minutes"];
  return `<REQUEST><LOGIN authenticationkey="${xml(key)}"/>` +
    `<QUERY objecttype="WeatherMeasurepoint" namespace="Road.WeatherInfo" schemaversion="2.1">` +
    `<FILTER><WITHIN name="Geometry.WGS84" shape="box" value="${areaBox(sites)}"/></FILTER>` +
    include.map((f) => `<INCLUDE>${f}</INCLUDE>`).join("") + "</QUERY></REQUEST>";
}

const list = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
const value = (v) => num(v?.Value);

// Målepunktene som { station, measurement }: stasjonen { id, name, lat, lon, altitude } og den siste målingen med
// feltene i measurements.js. Vinden og retningen er middel over 10 minutter, og kastet det høyeste 3-sekundersmiddelet
// i de samme 10 minuttene, som hos MET. Har stasjonen flere vindmålere, brukes den høyeste (10 m foran 6 m).
// Trafikverket oppgir ikke høyden over havet eller lufttrykket. Nedbøren er en sum over 10 minutter, der de andre
// kildene gir en time, så den er ikke med. Målepunkter uten posisjon, tid eller vindfart utelates.
export function parseMeasurepoints(data) {
  return list(data?.RESPONSE?.RESULT).flatMap((r) => list(r.WeatherMeasurepoint)).flatMap((m) => {
    const id = String(m?.Id ?? "");
    const point = /^POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)/.exec(m?.Geometry?.WGS84 ?? "");
    const lon = num(point?.[1]), lat = num(point?.[2]);
    const o = m?.Observation ?? {};
    const time = Date.parse(o.Sample);
    const wind = list(o.Wind).filter((w) => value(w.Speed) !== null).sort((a, b) => (num(b.Height) ?? 0) - (num(a.Height) ?? 0))[0];
    if (m?.Deleted === true || !STATION_ID.test(id) || lat === null || lon === null || !Number.isFinite(time) || !wind) return [];
    return [{
      station: { id, name: typeof m.Name === "string" && m.Name.trim() ? m.Name.trim().slice(0, 80) : id, lat, lon, altitude: null },
      measurement: {
        source: KEY, station: id, time: new Date(time).toISOString(),
        dir: value(wind.Direction), speed: value(wind.Speed), gust: value(o.Aggregated10minutes?.Wind?.SpeedMax), min: null,
        temperature: value(o.Air?.Temperature), humidity: value(o.Air?.RelativeHumidity), pressure: null, rain: null, extra: null,
      },
    }];
  });
}

// Stasjonene innenfor NEAR_KM km fra et startsted, høyst MAX_STATIONS, de nærmeste først.
export function nearest(stations, sites) {
  const km = (s) => Math.min(...sites.map((x) => Math.hypot((x.lat - s.lat) * 111.32, (x.lon - s.lon) * 111.32 * Math.cos(s.lat * Math.PI / 180))));
  return stations.map((s) => ({ s, km: km(s) })).filter((e) => e.km <= NEAR_KM).sort((a, b) => a.km - b.km).slice(0, MAX_STATIONS).map((e) => e.s);
}

// Datasettet: ett element per stasjon med en måling de siste timene, sortert etter navn, i samme form som METs. Ingen av
// dem hører til et flysted, så de teller aldri i vurderingen av et sted.
export function buildStations(stations, rows, now = Date.now()) {
  const items = stations.map((s) => {
    const own = rows.filter((r) => r.station === s.id).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    const last = own[own.length - 1];
    return {
      id: s.id, name: s.name, model: null, site: null, source: SOURCE, url: null,
      lat: s.lat, lon: s.lon, altitude: s.altitude,
      time: last?.time ?? null,
      wind: last ? { dir: last.dir, speed: last.speed, gust: last.gust, min: null } : null,
      temperature: last?.temperature ?? null, humidity: last?.humidity ?? null, pressure: null, rain: null, extra: null,
      history: own.map((r) => [r.time, r.dir, r.speed, r.gust, null, r.temperature]),
    };
  }).filter((i) => i.time).sort((a, b) => a.name.localeCompare(b.name, "nb"));
  return { dataset: DATASET, source: SOURCE, license: LICENSE, fetched: new Date(now).toISOString(), items };
}

// Én kjøring. En mislykket forespørsel lar det forrige datasettet være som det er.
export async function run(store, env, sites, now = Date.now()) {
  if (!isEnabled(env) || !sites.length) return;
  const response = await fetch(env.TRAFIKVERKET_URL || API_URL, {
    method: "POST", body: query(env.TRAFIKVERKET_KEY, sites),
    headers: { "content-type": "text/xml", "user-agent": USER_AGENT }, signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Trafikverket svarte ${response.status}`);
  const data = await response.json();
  // Feil i selve spørringen kan også stå i svaret. Meldingen derfra gjengis ikke, siden spørringen har nøkkelen i seg.
  if (list(data?.RESPONSE?.RESULT).some((r) => r.ERROR)) throw new Error("Trafikverket svarte med en feil i spørringen");
  const points = parseMeasurepoints(data);
  const stations = nearest(points.map((p) => p.station), sites);
  const ids = new Set(stations.map((s) => s.id));
  const oldest = now - MAX_AGE_HOURS * 3600000;
  await store.addMeasurements(points.map((p) => p.measurement).filter((m) => ids.has(m.station) && Date.parse(m.time) >= oldest));
  // De ferske målingene publiseres først. Et arkiv som feiler (R2 nede), gir bare en logglinje.
  const rows = await store.measurementsSince(KEY, new Date(now - HISTORY_HOURS * 3600000).toISOString());
  await store.putSnapshot(DATASET, JSON.stringify(buildStations(stations, rows, now)));
  try {
    await archiveSource(store, env, KEY, stations.map((s) => ({ source: KEY, ...s, model: null, site: null })), KEEP_DAYS, now);
  } catch (err) {
    console.warn(`Trafikverket: arkivet: ${err.message}`);
  }
}
