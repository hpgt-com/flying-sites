// Reglene for front matter i en flystedsfil som ikke trenger filene rundt: nøklene, verdiene og sammenhengen mellom dem.
// Brukes av bygget (lib/validation.js, som i tillegg sjekker bilder, gangruter og tegningen) og av redigeringsappen
// (workers/editor), så en endring i appen stoppes av de samme reglene før den blir en pull request. Ingen node:-moduler.

import { DIRECTIONS, CATEGORIES, LEVELS } from "./site-constants.js";

// Tillatte nøkler i front matter. Ukjente nøkler (skrivefeil, gamle norske navn) stopper byggingen.
// "[]" betyr hvert element i en liste.
export const ALLOWED_KEYS = {
  "": ["name", "id", "status", "region", "municipality", "external", "level", "training_site", "categories", "season",
    "wind_directions", "wind_limits", "launch", "landings", "no_fixed_landing", "parking", "access", "elevation", "airspace", "hazards",
    "launches", "reviewed", "links"],
  "external": ["flightlog_id", "yr_id"],
  "wind_directions": ["primary", "possible", "source"],
  "wind_limits": ["max_wind", "soar_min_wind", "source"],
  "launch": ["lat", "lon", "source"],
  "landings.[]": ["name", "lat", "lon", "primary", "source"],
  "parking.[]": ["name", "lat", "lon", "masl", "source"],
  "access": ["parking_text", "route_text", "routes", "walk_time_min"],
  "links.[]": ["title", "text", "url"],
  "access.routes.[]": ["file", "name", "km", "elevation_gain_m", "walk_time_min"],
  "elevation": ["launch_masl", "landing_masl", "difference_m", "source"],
  "airspace.[]": ["name", "type", "class", "lower", "upper", "valid_from", "source", "nearby", "note"],
  "airspace.[].lower": ["value", "unit", "ref"],
  "airspace.[].upper": ["value", "unit", "ref"],
  "hazards.[]": ["title", "text"],
  "launches.[]": ["directions", "categories", "text", "lat", "lon", "source"],
  "reviewed": ["by", "date"],
};

// Nøklene en oversettelse (index.<lang>.md, lib/translations.js) kan ha, og hvilke felt som kan oversettes i hver.
export const TRANSLATABLE = {
  hazards: ["title", "text"],
  launches: ["text"],
  landings: ["name"],
  parking: ["name"],
  routes: ["name"],
  links: ["title", "text"],
  airspace: ["note"],
};
export const TRANSLATION_KEYS = [...Object.keys(TRANSLATABLE), "access", "season"];

export const STATUSES = ["draft", "reviewed"];
// Gyldige `source`-verdier (kildelinjen nederst på flystedssiden, sources.labels i ordboken).
export const SOURCES = ["manual", "gpx", "kartverket", "flightlog", "local_knowledge", "flightlog/local_knowledge",
  "kartverket/flightlog", "flightlog/gpx", "ippc", "old_site"];

function findUnknownKeys(value, keyPath, errors) {
  if (Array.isArray(value)) {
    value.forEach((v) => findUnknownKeys(v, [...keyPath, "[]"], errors));
    return;
  }
  if (!value || typeof value !== "object" || value instanceof Date) return;
  const allowed = ALLOWED_KEYS[keyPath.join(".")];
  if (!allowed) return;
  for (const [key, v] of Object.entries(value)) {
    const fullPath = [...keyPath, key].join(".").replace(/\.\[\]/g, "[]");
    if (!allowed.includes(key)) errors.push(`ukjent nøkkel \`${fullPath}\``);
    else findUnknownKeys(v, [...keyPath, key], errors);
  }
}

// Feilene i front matter for flystedet i mappen dirName, uten filnavn foran. data er verdiene slik bygget ser dem,
// frontMatter det som står i filen (for ukjente nøkler). Uten frontMatter sjekkes data.
export function validateFrontMatter(data, dirName, frontMatter = data) {
  const errors = [];
  if (frontMatter) findUnknownKeys(frontMatter, [], errors);

  if (!data.name || typeof data.name !== "string") errors.push("mangler `name`");
  // Kommunen starten ligger i (fra Kartverket), så søket på forsiden finner flystedet på «Kvæfjord».
  if (!data.municipality || typeof data.municipality !== "string") errors.push("mangler `municipality` (kommunen starten ligger i)");

  // Lenker under «Logg og mer» (f.eks. skisenteret med åpningstider for heisen). Bare https.
  for (const link of data.links ?? []) {
    if (!link.title || !/^https:\/\//.test(link.url ?? "")) errors.push(`links trenger title og en https-adresse (${link.url ?? "mangler url"})`);
  }
  // Alle `source`-verdier i front matter, så kildelinjen alltid har en tekst og verdiene holder seg like.
  const sources = [data.launch, data.wind_directions, data.wind_limits, data.elevation, ...(data.landings ?? []),
    ...(data.parking ?? []), ...(data.launches ?? []), ...(data.airspace ?? [])].map((x) => x?.source).filter((x) => x != null);
  for (const source of new Set(sources)) {
    if (!SOURCES.includes(source)) errors.push(`ukjent source «${source}» (gyldige: ${SOURCES.join(", ")})`);
  }
  if (!STATUSES.includes(data.status)) errors.push(`ugyldig status «${data.status}» (gyldige: ${STATUSES.join(", ")})`);
  // `status: reviewed` settes sammen med hvem og når. Datoen skrives som '2026-09-24'.
  const reviewedDate = data.reviewed?.date;
  if (reviewedDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(reviewedDate instanceof Date ? reviewedDate.toISOString().slice(0, 10) : reviewedDate))) {
    errors.push(`reviewed.date (${reviewedDate}) skal skrives som '2026-09-24'`);
  }
  if (data.status === "reviewed" && !(data.reviewed?.by && reviewedDate)) {
    errors.push("status er «reviewed», men reviewed.by og reviewed.date er ikke satt");
  }
  if (data.status === "draft" && data.reviewed?.by && reviewedDate) {
    errors.push("reviewed.by og reviewed.date er satt, men status er fortsatt «draft»");
  }
  // Flysteder uten fast landing (som Ramnskogheia, der du lander på myrene rundt fjellet) merkes
  // `no_fixed_landing: true`. Da kan ingen landing stå på kartet.
  if (data.no_fixed_landing !== undefined && typeof data.no_fixed_landing !== "boolean") {
    errors.push("no_fixed_landing må være true eller false");
  }
  if (data.no_fixed_landing && (data.landings ?? []).length) {
    errors.push("no_fixed_landing er satt, men stedet har landinger. Fjern den ene");
  }
  if (data.id !== dirName) errors.push(`\`id\` (${data.id}) er ikke lik mappenavnet (${dirName})`);

  const checkDirections = (list, where) => {
    if (list === null || list === undefined) return;
    if (!Array.isArray(list)) return errors.push(`${where} må være en liste`);
    for (const code of list) {
      if (!DIRECTIONS.includes(code)) errors.push(`ugyldig retningskode «${code}» i ${where} (gyldige: ${DIRECTIONS.join(", ")})`);
    }
  };
  checkDirections(data.wind_directions?.primary, "wind_directions.primary");
  checkDirections(data.wind_directions?.possible, "wind_directions.possible");
  // Avstand i km mellom to punkter. God nok for de korte avstandene her.
  const distanceKm = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos(a.lat * Math.PI / 180));

  (data.launches ?? []).forEach((launch, i) => {
    checkDirections(launch.directions, `launches[${i}].directions`);
    for (const c of launch.categories ?? []) {
      if (!CATEGORIES.includes(c)) errors.push(`ugyldig kategori «${c}» i launches[${i}]`);
    }
    // Valgfri egen posisjon for starten. Den får da sin egen vindrose på kartet på flystedssiden.
    const hasLat = launch.lat !== null && launch.lat !== undefined;
    const hasLon = launch.lon !== null && launch.lon !== undefined;
    if (hasLat !== hasLon) errors.push(`launches[${i}] må ha både lat og lon, eller ingen av dem`);
    else if (hasLat) {
      if (!Number.isFinite(launch.lat) || !Number.isFinite(launch.lon)) errors.push(`launches[${i}].lat/lon må være tall`);
      else if (Number.isFinite(data.launch?.lat) && Number.isFinite(data.launch?.lon)) {
        // Fanger ombyttet lat/lon og feil ved kopiering: alle startene på et flysted er nær hovedstarten.
        const km = distanceKm(launch, data.launch);
        if (km > 5) errors.push(`launches[${i}] ligger ${km.toFixed(1)} km fra launch.lat/lon (maks 5 km)`);
      }
    }
  });

  // Flystedets egen vindgrense, brukt i vindvurderingen på forsiden i stedet for den felles maxWind.
  const maxWind = data.wind_limits?.max_wind;
  if (maxWind !== null && maxWind !== undefined && !(typeof maxWind === "number" && maxWind > 0 && maxWind <= 20)) {
    errors.push(`wind_limits.max_wind (${maxWind}) må være et tall i m/s mellom 0 og 20`);
  }
  // Hvor mye vind som trengs for å holde seg oppe (soare) på flystedet: bare en merknad i vurderingen, aldri en grense.
  const soar = data.wind_limits?.soar_min_wind;
  if (soar !== null && soar !== undefined) {
    if (!(typeof soar === "number" && soar > 0 && soar <= 20)) errors.push(`wind_limits.soar_min_wind (${soar}) må være et tall i m/s mellom 0 og 20`);
    else if (typeof maxWind === "number" && soar >= maxWind) errors.push(`wind_limits.soar_min_wind (${soar}) må være lavere enn max_wind (${maxWind})`);
    else if (soar >= 7 && maxWind == null) errors.push(`wind_limits.soar_min_wind (${soar}) må være lavere enn den felles vindgrensen (7 m/s)`);
  }

  for (const c of data.categories ?? []) {
    if (!CATEGORIES.includes(c)) errors.push(`ugyldig kategori «${c}»`);
  }
  if (data.level !== null && data.level !== undefined && !LEVELS.includes(data.level)) {
    errors.push(`ugyldig nivå «${data.level}» (gyldige: ${LEVELS.join(", ")})`);
  }

  if (!Number.isFinite(data.launch?.lat) || !Number.isFinite(data.launch?.lon)) {
    errors.push("mangler gyldig `launch.lat`/`launch.lon`");
  }

  return errors;
}
