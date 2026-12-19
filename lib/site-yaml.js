// Leser og skriver en flystedsfil (src/sites/<id>/index.md og index.<lang>.md): front matter i YAML og teksten under.
// Brukes av redigeringsappen (workers/editor), så en endring der gir en fil som ser ut som de andre: samme
// innrykk og anførselstegn som filen hadde, så pull requesten bare viser det som faktisk er endret.
// Ingen node:-moduler, så Workeren kan bruke den. test/site-yaml.test.js sjekker at alle stedene skrives tilbake likt.

import * as yaml from "js-yaml";

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n?---\r?\n?/;

// { data, body, style } for teksten i en flystedsfil. Kaster en feil når front matter mangler eller er ugyldig.
export function parseSiteFile(text) {
  const m = FRONT_MATTER.exec(String(text ?? ""));
  if (!m) throw new Error("mangler front matter (--- øverst)");
  const data = yaml.load(m[1]) ?? {};
  if (typeof data !== "object" || Array.isArray(data)) throw new Error("front matter er ikke et sett med nøkler");
  return { data, body: String(text).slice(m[0].length), style: styleOf(m[1], data) };
}

// Hvordan filen er skrevet: lister rett under nøkkelen (som index.md) eller med innrykk (som index.en.md), og om
// tekster settes i enkle eller doble anførselstegn når de må. Den varianten som gir filen tilbake uendret, ellers
// den vanligste i filene av samme slag.
function styleOf(source, data) {
  const flat = /^- /m.test(source) || !/^ {2}- /m.test(source);
  for (const quoteStyle of ["single", "double"]) {
    const style = { seqNoIndent: flat, quoteStyle };
    if (dumpYaml(data, style).trim() === source.trim()) return style;
  }
  return { seqNoIndent: flat, quoteStyle: /"/.test(source) && !/'/.test(source) ? "double" : "single" };
}

// Datoer som '2026-09-24' står i anførselstegn i filene (docs/site-files.md), selv om YAML-en ikke krever det.
const quoteDates = (text) => text.replace(/^(\s*(?:- )?[a-z_]+: )(\d{4}-\d{2}-\d{2})$/gm, "$1'$2'");

function dumpYaml(data, style) {
  // Med JSON-skjemaet skrives tekster som N og NE uten anførselstegn, som i filene. Det som ville blitt lest som noe
  // annet enn det var (tall, true, null), settes likevel i anførselstegn, og formatSiteFile sjekker resultatet.
  return quoteDates(yaml.dump(data, { schema: yaml.JSON_SCHEMA, lineWidth: -1, noRefs: true, ...style }));
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Teksten i en flystedsfil fra data og body, i stilen fra parseSiteFile. Kaster en feil hvis YAML-en ikke leses
// tilbake til de samme verdiene, så en fil aldri endres på en måte bygget leser annerledes.
export function formatSiteFile(data, body = "", style = { seqNoIndent: true, quoteStyle: "single" }) {
  let text = dumpYaml(data, style);
  if (!same(yaml.load(text), data)) {
    text = quoteDates(yaml.dump(data, { lineWidth: -1, noRefs: true, ...style }));
    if (!same(yaml.load(text), data)) throw new Error("front matter kan ikke skrives uten å endre verdiene");
  }
  const rest = String(body ?? "").replace(/^\n+/, "");
  return `---\n${text}---\n${rest ? `\n${rest.replace(/\s*$/, "\n")}` : ""}`;
}
