// Forbruket til datatjenesten, målt av tjenesten selv: hvor mye av gratisplanens døgnkvoter den bruker, hvor mange av
// kjøringene i tidsplanen som ble fullført, og hvor mange svar som feilet. Vises som usage i /v1/status.json (health.js).
// Timesjekken .github/workflows/health.yml åpner en sak når problems ikke er tom.
//
// Cloudflare sier ikke fra til en kjøring som stoppes (for mye CPU, eller kvoten er brukt opp): den slutter bare. Derfor
// telles de fullførte kjøringene, og de som mangler av 60 i timen, regnes som stoppet.
//
// Workeren teller svarene og kallene til lageret i minnet og sender dem til lageret samlet (index.js). Det som er telt i
// en instans som kastes ut før det, går tapt, så tallene er litt for lave når trafikken er liten. Lageret teller radene
// selv (metered). Bare denne Workeren er med, mens kvotene gjelder hele Cloudflare-kontoen: derfor WARN_SHARE.
// Testet i test/data-usage.test.js og test/data-quota.test.js.

// Gratisplanens grenser per døgn (nullstilles kl. 00:00 UTC): forespørsler til Workers, og kall til og rader lest og
// skrevet i Durable Objects.
export const FREE = { requests: 100000, storeCalls: 100000, rowsRead: 5000000, rowsWritten: 100000 };
// Andelen av en grense, i dag eller i går, som gir varsel.
export const WARN_SHARE = 0.6;
// Kjøringer som kan mangle på 24 timer uten varsel. Cloudflare hopper over noen få i døgnet, og en publisering kan
// avbryte en.
export const MAX_MISSED = 15;
// Svar som feilet på 24 timer: varsel når de er minst så mange, og minst denne andelen av alle.
export const MIN_FAILED = 50;
export const FAILED_SHARE = 0.05;

const HOUR = 3600000;
const WINDOW_HOURS = 24;
const hourOf = (ms) => new Date(ms).toISOString().slice(0, 13);
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const add = (into, more) => { for (const [k, v] of Object.entries(more)) if (v) into[k] = (into[k] ?? 0) + v; };

// Legger en måling til tilstanden: { since, days: { dag: {…FREE} }, hours: { time: { runs, responses, failed } } }.
// counted: { requests, storeCalls, rowsRead, rowsWritten, runs, responses, failed }, der det som mangler, er 0. Beholder i
// dag og i går, og de siste 24 hele timene.
export function addUsage(prev, counted, now) {
  const state = { since: prev?.since ?? new Date(now).toISOString(), days: { ...prev?.days }, hours: { ...prev?.hours } };
  const { runs, responses, failed, ...quota } = counted;
  const day = dayOf(now), hour = hourOf(now);
  add((state.days[day] = { ...state.days[day] }), quota);
  add((state.hours[hour] = { ...state.hours[hour] }), { runs, responses, failed });
  for (const d of Object.keys(state.days)) if (d < dayOf(now - 24 * HOUR)) delete state.days[d];
  for (const h of Object.keys(state.hours)) if (h < hourOf(now - WINDOW_HOURS * HOUR)) delete state.hours[h];
  return state;
}

// Sammendraget i statusen. problems: "quota-<grense>", "runs" og "responses", for det som er over grensene. null før
// noe er målt.
export function summarizeUsage(state, now) {
  if (!state) return null;
  const problems = [];
  const quota = {};
  for (const [name, limit] of Object.entries(FREE)) {
    const [today, yesterday] = [now, now - 24 * HOUR].map((t) => state.days[dayOf(t)]?.[name] ?? 0);
    quota[name] = { today, yesterday, limit };
    if (Math.max(today, yesterday) >= limit * WARN_SHARE) problems.push(`quota-${name}`);
  }
  // Bare hele timer: fra den første etter at målingen begynte, til den forrige.
  const end = Math.floor(now / HOUR) * HOUR;
  const start = Math.max(end - WINDOW_HOURS * HOUR, Math.ceil(Date.parse(state.since) / HOUR) * HOUR);
  const runs = { expected: 0, completed: 0 };
  const responses = { total: 0, failed: 0 };
  for (let t = start; t < end; t += HOUR) {
    runs.expected += 60;
    runs.completed += Math.min(60, state.hours[hourOf(t)]?.runs ?? 0);
  }
  for (const h of Object.values(state.hours)) {
    responses.total += h.responses ?? 0;
    responses.failed += h.failed ?? 0;
  }
  if (runs.expected - runs.completed > MAX_MISSED) problems.push("runs");
  if (responses.failed >= MIN_FAILED && responses.failed >= responses.total * FAILED_SHARE) problems.push("responses");
  return { quota, runs, responses, problems };
}

// SQL-lageret, der radene hver spørring leser og skriver, legges til i rows. En spørring leser mens resultatet hentes,
// så det telles både etter exec og etter toArray.
export function metered(sql, rows) {
  return {
    exec(query, ...params) {
      const cursor = sql.exec(query, ...params);
      let read = 0, written = 0;
      const count = () => {
        rows.rowsRead += cursor.rowsRead - read;
        rows.rowsWritten += cursor.rowsWritten - written;
        ({ rowsRead: read, rowsWritten: written } = cursor);
      };
      count();
      return { toArray() { const out = cursor.toArray(); count(); return out; } };
    },
  };
}
