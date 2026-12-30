// Målt vind fra SMHIs stasjoner i Sverige som ikke står langs en vei (SMHI_STATIONS i stations.js, Tarfala i fjellet blant
// dem), i samme stasjonsdatasett som Holfuy og MET. SMHIs åpne data er gratis og uten nøkkel, og gir én verdi i timen,
// omtrent 20 minutter etter hel time. Hver størrelse er sin egen lille forespørsel. En tom liste slår kilden av. Testet i
// test/swedish-stations.test.js.

import { num } from "../measurements.js";
import { publish } from "../area-stations.js";

export const DATASET = "stations-smhi";
export const SOURCE = "SMHI";
// Vilkårene krever kreditering (smhi.se, «Villkor för användning»).
export const LICENSE = "CC BY 4.0, SMHI";
export const KEY = "smhi";
const API = "https://opendata-download-metobs.smhi.se";
const USER_AGENT = "hpgt-flysteder/1.0 (https://flysteder.hpgt.com)";
const HOUR = 3600000;
const MAX_AGE_HOURS = 3;

// SMHIs numre på størrelsene, og hvor de havner. Vinden og retningen er middel over 10 minutter. Kastet er det høyeste
// den siste timen, ikke de siste 10 minuttene som hos de andre kildene.
export const PARAMETERS = { speed: 4, dir: 3, gust: 21, temperature: 1 };

// Den nyeste verdien i et svar som { time, value }, eller null.
export function latest(data) {
  return (Array.isArray(data?.value) ? data.value : [])
    .map((v) => ({ time: num(v?.date), value: num(v?.value) }))
    .filter((v) => v.time !== null && v.value !== null)
    .sort((a, b) => b.time - a.time)[0] ?? null;
}

// Målingen fra svarene per størrelse. De andre er med bare når de gjelder samme tid som vindfarten. null uten vindfart,
// eller når den er for gammel.
export function measurement(id, answers, now) {
  const speed = latest(answers.speed);
  if (!speed || now - speed.time > MAX_AGE_HOURS * HOUR) return null;
  const same = (data) => { const v = latest(data); return v && v.time === speed.time ? v.value : null; };
  return { source: KEY, station: id, time: new Date(speed.time).toISOString(), dir: same(answers.dir), speed: speed.value, gust: same(answers.gust), min: null,
    temperature: same(answers.temperature), humidity: null, pressure: null, rain: null, extra: null };
}

async function get(env, id, parameter) {
  const url = `${env.SMHI_URL || API}/api/version/1.0/parameter/${parameter}/station/${id}/period/latest-hour/data.json`;
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
  // 404: stasjonen har ingen verdi for størrelsen nå.
  if (response.status === 404) { await response.body?.cancel(); return null; }
  if (!response.ok) throw new Error(`SMHI svarte ${response.status}`);
  return response.json();
}

// Én kjøring. En stasjon som feiler, stopper ikke de andre. Feiler alle, eller svarer SMHI uten en eneste måling, meldes
// det som en feil, og det forrige datasettet blir stående.
export async function run(store, env, stations, now = Date.now()) {
  if (!stations.length) return;
  const results = await Promise.allSettled(stations.map(async (s) => {
    const answers = await Promise.all(Object.entries(PARAMETERS).map(async ([field, p]) => [field, await get(env, s.id, p)]));
    return measurement(s.id, Object.fromEntries(answers), now);
  }));
  const found = results.map((r) => r.value).filter(Boolean);
  if (!found.length) throw results.find((r) => r.status === "rejected")?.reason ?? new Error("SMHI ga ingen målinger");
  await publish(store, env, KEY, { dataset: DATASET, source: SOURCE, license: LICENSE }, stations, found, now);
}
