// Varselet i forsiden for stedene i én region (hjemmeregionen), så forsiden ikke vokser med antall steder
// (docs/decisions/0008-scaling-to-all-launches.md). Resten av varselet henter siden fra datatjenesten.
// Mangler noen steder, får varselet `partial: true`, så siden tar datatjenestens varsel selv om det ikke er nyere
// (src/assets/js/wind.js isNewerForecast). Uten varsel eller uten steder i regionen: varselet som det er.
export function regionForecast(forecast, sites, region) {
  if (!forecast || !forecast.sites || !region) return forecast;
  const keep = new Set(sites.filter((s) => s.data.region === region).map((s) => s.data.id));
  if (!keep.size) return forecast;
  const kept = Object.fromEntries(Object.entries(forecast.sites).filter(([id]) => keep.has(id)));
  const partial = Object.keys(kept).length < Object.keys(forecast.sites).length;
  return partial ? { ...forecast, sites: kept, partial: true } : forecast;
}
