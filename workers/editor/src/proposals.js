// Forslag fra appen blir pull requests mot main (beslutning 0009). Ingenting publiseres herfra: CI validerer, og en med
// tilgang til repoet leser og fletter.
//
// - edit: endringer i index.md og index.en.md for et sted som finnes. base er sha-ene filene hadde da de ble åpnet, så
//   et forslag aldri skriver over en endring som har kommet på main i mellomtiden (409).
// - new: et nytt sted, alltid som kladd (status: draft).
// - remove: fjerner mappen til stedet. Bare for godkjennere og eiere.
//
// Workeren håndhever det skjemaet i nettleseren ikke kan: rollen (status og «gjennomgått»), regionene, feltene appen
// ikke endrer (luftrommet fra arbeidsflyten airspace.yml og gangrutene), og de samme reglene som bygget
// (lib/site-rules.js). Filene skrives i stilen de hadde (lib/site-yaml.js), så pull requesten bare viser endringen.

import { validateFrontMatter, TRANSLATION_KEYS } from "../../../lib/site-rules.js";
import { parseSiteFile, formatSiteFile } from "../../../lib/site-yaml.js";
import { readFile, listDir, createPullRequest, BRANCH_PREFIX } from "./github.js";
import { canApprove, coversRegion, audit, proposalsToday, ROLE_TITLES } from "./people.js";

export const MAX_PER_DAY = 30;
const MAX_TEXT = 100_000;
export const SITE_ID = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const NB_STYLE = { seqNoIndent: true, quoteStyle: "single" };
const EN_STYLE = { seqNoIndent: false, quoteStyle: "double" };
// Feltene som avgjør om man skal fly. En endring i dem merkes i pull requesten, så den leses ekstra nøye.
const SAFETY_KEYS = ["wind_directions", "wind_limits", "hazards", "launch", "launches", "landings", "no_fixed_landing", "level", "airspace"];

const sitePath = (id, lang) => `src/sites/${id}/index${lang === "nb" ? "" : `.${lang}`}.md`;
const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// Tekst fra brukeren i en tittel: én linje, uten tegn som lager lenker eller omtaler.
const plain = (s, max) => String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/[@<>[\]`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
// Tekst fra brukeren i beskrivelsen: i en kodeblokk, så den aldri blir lenker, omtaler eller HTML.
const fenced = (s) => `~~~text\n${String(s ?? "").replace(/~~~/g, "~ ~ ~").trim()}\n~~~`;

// Den delen av en endring som skal stå i pull requesten: nøklene øverst som er endret.
export function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter((k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]));
}

// Front matter slik den skal lagres: id fra adressen, felt appen ikke endrer fra filen på main, og status og
// «gjennomgått» fra filen når personen ikke er godkjenner.
export function enforce(input, current, who, id) {
  const data = clone(input) ?? {};
  data.id = id;
  const keep = (key, value) => { if (value === undefined) delete data[key]; else data[key] = clone(value); };
  keep("airspace", current?.airspace);
  // Gangrutene peker på GPX-filer i mappen, så de endres bare sammen med filene, ikke her.
  const routes = current?.access?.routes;
  if (routes !== undefined) {
    data.access = isObject(data.access) ? data.access : {};
    data.access.routes = clone(routes);
  } else if (isObject(data.access)) delete data.access.routes;
  if (!current) {
    data.status = "draft";
    delete data.reviewed;
  } else if (!canApprove(who)) {
    keep("status", current.status);
    keep("reviewed", current.reviewed);
  }
  return data;
}

// Feilene i en oversettelse: bare nøklene lib/translations.js godtar.
function translationErrors(data) {
  if (!isObject(data)) return ["oversettelsen må være et sett med nøkler"];
  const unknown = Object.keys(data).filter((k) => !TRANSLATION_KEYS.includes(k));
  return unknown.length ? [`ukjente nøkler i oversettelsen: ${unknown.join(", ")}`] : [];
}

// Oversettelsen uten tomme felt, så filen ikke får linjer uten innhold. Lister beholder plassen ({}), siden de følger
// rekkefølgen i index.md.
export function tidyTranslation(data) {
  const out = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (Array.isArray(value)) {
      const list = value.map((item) => Object.fromEntries(Object.entries(item ?? {}).filter(([, v]) => v !== "" && v != null)));
      while (list.length && !Object.keys(list.at(-1)).length) list.pop();
      if (list.length) out[key] = list;
    } else if (isObject(value)) {
      const obj = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== "" && v != null));
      if (Object.keys(obj).length) out[key] = obj;
    } else if (value !== "" && value != null) out[key] = value;
  }
  return out;
}

const hasContent = (lang) => lang && (Object.keys(tidyTranslation(lang.data)).length || String(lang.body ?? "").trim());

function branchName(id, now) {
  const stamp = new Date(now).toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const rand = [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${BRANCH_PREFIX}${id}-${stamp}-${rand}`;
}

function prBody({ who, action, id, name, keys, enKeys, summary, source }) {
  const author = plain(who.name, 80) || "en redaktør";
  const safety = keys.filter((k) => SAFETY_KEYS.includes(k));
  const lines = [
    `Forslag fra redigeringsappen, sendt av ${author} (${ROLE_TITLES[who.role].toLowerCase()}).`,
    "",
    `- **Sted:** ${plain(name, 80)} (\`${id}\`)`,
    action === "edit" ? `- **Endret i index.md:** ${keys.length ? keys.map((k) => `\`${k}\``).join(", ") : "bare teksten"}` : null,
    action === "edit" && enKeys ? `- **Endret i index.en.md:** ${enKeys.length ? enKeys.map((k) => `\`${k}\``).join(", ") : "bare teksten"}` : null,
    action === "new" ? "- **Nytt sted**, lagret som kladd (`status: draft`). Sjekk posisjonene, retningene og farene før det settes til gjennomgått." : null,
    action === "remove" ? "- **Fjerner stedet** med alle filene i mappen." : null,
    "",
    "## Hva og hvorfor",
    "",
    fenced(summary),
    source ? "\n## Kilde\n\n" + fenced(source) : null,
    "",
    "## Berører vind, luftrom eller sikkerhet?",
    "",
    action === "remove" ? "Ja: stedet forsvinner fra siden." : safety.length ? `Ja: ${safety.map((k) => `\`${k}\``).join(", ")}. Les endringen nøye før fletting.` : "Nei, ifølge feltene som er endret.",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

function prTitle(action, name, summary) {
  const verb = action === "new" ? "Nytt flysted" : action === "remove" ? "Fjern flysted" : "Flysted";
  const s = plain(summary.split("\n")[0], 60);
  return `${verb} ${plain(name, 40)}${s ? `: ${s}` : ""}`.slice(0, 110);
}

// Behandler et forslag. Gir { status, body }.
export async function propose(env, gh, who, input, now = Date.now()) {
  const action = input?.action;
  const id = String(input?.id ?? "");
  if (!["edit", "new", "remove"].includes(action)) return { status: 400, body: { error: "Ukjent handling" } };
  if (!SITE_ID.test(id)) return { status: 400, body: { error: "Ugyldig id: små bokstaver, tall og bindestrek" } };
  const summary = String(input?.summary ?? "").trim();
  if (summary.length < 10 || summary.length > 2000) return { status: 400, body: { error: "Skriv hva du endrer og hvorfor (10–2000 tegn)" } };
  const source = String(input?.source ?? "").trim().slice(0, 1000);
  if (JSON.stringify(input).length > MAX_TEXT) return { status: 413, body: { error: "Forslaget er for stort" } };
  if (action === "remove" && !canApprove(who)) return { status: 403, body: { error: "Bare godkjennere kan fjerne steder" } };
  if ((await proposalsToday(env, who.email, now)) >= MAX_PER_DAY) return { status: 429, body: { error: `Høyst ${MAX_PER_DAY} forslag i døgnet` } };

  const nbFile = await readFile(gh, sitePath(id, "nb"));
  if (action === "new" && (nbFile || (await listDir(gh, `src/sites/${id}`)))) return { status: 409, body: { error: `Det finnes allerede et sted med id «${id}»` } };
  if (action !== "new" && !nbFile) return { status: 404, body: { error: "Stedet finnes ikke på main" } };
  const current = nbFile ? parseSiteFile(nbFile.text) : null;
  if (current && !coversRegion(who, current.data.region)) return { status: 403, body: { error: "Du har ikke tilgang til denne regionen" } };

  let changes, keys = [], enKeys = null, name = current?.data.name ?? id;
  if (action === "remove") {
    if (input?.base?.nb !== nbFile.sha) return { status: 409, body: { error: "Stedet er endret siden du åpnet det. Last det inn på nytt." } };
    changes = (await listDir(gh, `src/sites/${id}`)).map((f) => ({ path: f.path, delete: true }));
  } else {
    const data = enforce(input?.nb?.data, current?.data, who, id);
    if (!coversRegion(who, data.region)) return { status: 403, body: { error: "Du har ikke tilgang til denne regionen" } };
    const errors = validateFrontMatter(data, id);
    const enFile = action === "edit" ? await readFile(gh, sitePath(id, "en")) : null;
    if (action === "edit") {
      if (input?.base?.nb !== nbFile.sha || (input?.base?.en ?? null) !== (enFile?.sha ?? null)) {
        return { status: 409, body: { error: "Stedet er endret siden du åpnet det. Last det inn på nytt, og gjør endringen igjen." } };
      }
    }
    const en = input?.en ? { data: tidyTranslation(input.en.data), body: String(input.en.body ?? "") } : null;
    if (en) errors.push(...translationErrors(en.data));
    if (errors.length) return { status: 422, body: { error: "Forslaget følger ikke reglene for stedsfilene", errors } };
    name = data.name;
    keys = changedKeys(current?.data, data);
    const nbText = formatSiteFile(data, input?.nb?.body ?? "", current?.style ?? NB_STYLE);
    changes = [];
    if (nbText !== nbFile?.text) changes.push({ path: sitePath(id, "nb"), text: nbText });
    const enCurrent = enFile ? parseSiteFile(enFile.text) : null;
    if (en && (enFile || hasContent(en))) {
      const enText = formatSiteFile(en.data, en.body, enCurrent?.style ?? EN_STYLE);
      if (enText !== enFile?.text) {
        changes.push({ path: sitePath(id, "en"), text: enText });
        enKeys = changedKeys(enCurrent?.data, en.data);
      }
    }
    if (!changes.length) return { status: 400, body: { error: "Ingen endringer å sende" } };
  }

  const pr = await createPullRequest(gh, {
    branch: branchName(id, now),
    title: prTitle(action, name, summary),
    body: prBody({ who, action, id, name, keys, enKeys, summary, source }),
    changes,
  });
  const verb = { edit: "endring", new: "nytt sted", remove: "fjerne sted" }[action];
  await audit(env, who.email, `Forslag: ${verb}`, id, pr.url);
  return { status: 200, body: { ok: true, url: pr.url, number: pr.number } };
}

// Et sted slik appen viser det: verdiene og teksten på norsk og engelsk, med sha-ene som base for et forslag.
export async function loadSite(gh, id) {
  if (!SITE_ID.test(id)) return null;
  const nb = await readFile(gh, sitePath(id, "nb"));
  if (!nb) return null;
  const en = await readFile(gh, sitePath(id, "en"));
  const nbParsed = parseSiteFile(nb.text);
  const enParsed = en ? parseSiteFile(en.text) : { data: {}, body: "" };
  return { id, nb: { data: nbParsed.data, body: nbParsed.body }, en: { data: enParsed.data, body: enParsed.body }, base: { nb: nb.sha, en: en?.sha ?? null } };
}
