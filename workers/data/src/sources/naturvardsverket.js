// Målt vind fra Naturvårdsverkets fjellstasjoner for skredvarslingen i Sverige (NATURVARDSVERKET_STATIONS i stations.js),
// i samme stasjonsdatasett som Holfuy og MET. FDS Mätteknik AB driver stasjonene og legger ut målingene som åpne filer
// uten nøkkel (https://fdsdata.se/lavinprognoser/api/), skrevet på nytt hvert tiende minutt. Én liten fil har den siste
// verdien fra alle stasjonene. En tom liste slår kilden av. Testet i test/swedish-stations.test.js.

import { num } from "../measurements.js";
import { publish } from "../area-stations.js";

export const DATASET = "stations-naturvardsverket";
export const SOURCE = "Naturvårdsverket";
// Vilkårene krever at kilden oppgis ved videre publisering (samme side, «Att tänka på»).
export const LICENSE = "Naturvårdsverket / FDS Mätteknik AB (kilden oppgis)";
export const KEY = "naturvardsverket";
const URL_LATEST = "https://fdsdata.se/lavinprognoser/aktuellt.json";
const USER_AGENT = "hpgt-flysteder/1.0 (https://flysteder.hpgt.com)";
const MAX_AGE_MINUTES = 60;

// Målingen fra stasjonens del av svaret. De andre størrelsene er med bare når de gjelder samme tid som vindfarten. null
// uten vindfart, når den er for gammel, eller når vindmåleren trolig er frosset fast. Kilden melder det (windSensorStuck)
// først etter tre timer med null, så nøyaktig null i både vind og kast regnes også som frosset, ikke som vindstille.
export function measurement(station, now) {
  const values = station?.values ?? {};
  const speed = num(values.wind_speed?.value), time = Date.parse(values.wind_speed?.time);
  const frozen = station?.windSensorStuck || (speed === 0 && !num(values.wind_gust?.value));
  if (frozen || speed === null || !Number.isFinite(time) || now - time > MAX_AGE_MINUTES * 60000) return null;
  const same = (key) => (Date.parse(values[key]?.time) === time ? num(values[key].value) : null);
  return { source: KEY, station: station.slug, time: new Date(time).toISOString(), dir: same("wind_direction"), speed, gust: same("wind_gust"), min: null,
    temperature: same("temperature"), humidity: same("humidity"), pressure: null, rain: null, extra: null };
}

// Én kjøring. En måler som er frosset fast eller stille, er vanlig på fjellet om vinteren og ingen feil: stasjonen
// forsvinner da når den siste målingen er for gammel. Et svar uten stasjonene er en feil, og det forrige datasettet
// blir stående.
export async function run(store, env, stations, now = Date.now()) {
  if (!stations.length) return;
  const response = await fetch(URL_LATEST, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Naturvårdsverket svarte ${response.status}`);
  const all = (await response.json())?.stations;
  const found = stations.map((s) => (Array.isArray(all) ? all : []).find((a) => a?.slug === s.id)).filter(Boolean);
  if (!found.length) throw new Error("Naturvårdsverket ga ingen av stasjonene");
  await publish(store, env, KEY, { dataset: DATASET, source: SOURCE, license: LICENSE }, stations, found.map((s) => measurement(s, now)).filter(Boolean), now);
}
