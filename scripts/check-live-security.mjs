// Faste sikkerhetskontroller av tjenestene i drift (.github/workflows/zap.yml, månedlig): innloggingen til
// redigeringsappen og bildene fra «Meld fra», datatjenesten og siden. Bare enkle forespørsler, én om gangen, og aldri en
// gyldig «Meld fra»: den lager en offentlig sak. Avslutter med 1 når en kontroll feiler. Uten npm-pakker.
//
//   node scripts/check-live-security.mjs

const EDITOR = "https://flysteder-admin.hpgt.com";
const DATA = "https://data.hpgt.com";
const SITE = "https://flysteder.hpgt.com";
const LOGIN = "https://hpgt.cloudflareaccess.com/";
const IMAGE = `/v1/report-images/${"0".repeat(32)}/1.jpg`;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
// Et token med riktig form, men uten gyldig signatur.
const FORGED = `${b64({ alg: "RS256", kid: "x", typ: "JWT" })}.${b64({ email: "eier@example.com", exp: 4102444800 })}.${"A".repeat(342)}`;
const forged = { "cf-access-jwt-assertion": FORGED, cookie: `CF_Authorization=${FORGED}` };

// En kontroll gir null når svaret er som det skal, ellers hva som er galt.
export const closed = (res) => {
  if (res.status === 401 || res.status === 403) return null;
  if (res.status === 302 && (res.headers.get("location") ?? "").startsWith(LOGIN)) return null;
  return `svarte ${res.status} i stedet for å be om innlogging`;
};
export const status = (...codes) => (res) => (codes.includes(res.status) ? null : `svarte ${res.status}, ventet ${codes.join(" eller ")}`);
export const headers = (expected) => (res) => {
  const wrong = Object.entries(expected).filter(([name, re]) => !re.test(res.headers.get(name) ?? "")).map(([name]) => name);
  return wrong.length ? `mangler eller har feil ${wrong.join(", ")}` : null;
};
export const notReflected = (origin) => (res) => (res.headers.get("access-control-allow-origin") === origin ? `tillater opphavet ${origin}` : null);

const JSON_BODY = { "content-type": "application/json" };
const EVIL = "https://example.com";
const HSTS = /max-age=\d{7,}/;

// [navn, adresse, { method, headers, body }, kontroller]
export const CHECKS = [
  ["Redigeringsappen: forsiden", `${EDITOR}/`, {}, [closed]],
  ["Redigeringsappen: hvem er jeg", `${EDITOR}/api/me`, {}, [closed]],
  ["Redigeringsappen: personene", `${EDITOR}/api/people`, {}, [closed]],
  ["Redigeringsappen: personene med forfalsket token", `${EDITOR}/api/people`, { headers: forged }, [closed]],
  ["Redigeringsappen: omskrevet sti", `${EDITOR}/%61pi/me`, { headers: forged }, [closed]],
  ["Redigeringsappen: forslag uten innlogging", `${EDITOR}/api/proposal`, { method: "POST", headers: JSON_BODY, body: "{}" }, [closed]],
  ["Bildene fra «Meld fra»", `${DATA}${IMAGE}`, {}, [closed]],
  ["Bildene fra «Meld fra» med forfalsket token", `${DATA}${IMAGE}`, { headers: forged }, [closed]],
  ["Bildene fra «Meld fra»: omskrevet sti", `${DATA}${IMAGE.replace("report-images", "report%2Dimages")}`, { headers: forged },
    [(res) => (res.status === 404 ? null : closed(res))]],
  ["Datatjenesten: sikkerhetshodene", `${DATA}/v1/status.json`, {}, [status(200), headers({
    "content-security-policy": /default-src 'none'/, "x-content-type-options": /^nosniff$/, "strict-transport-security": HSTS })]],
  ["Datatjenesten: ukjent adresse", `${DATA}/v1/finnes-ikke`, {}, [status(404)]],
  ["Datatjenesten: sletting", `${DATA}/v1/forecast.json`, { method: "DELETE" }, [status(403, 405)]],
  ["«Meld fra»: fremmed opphav", `${DATA}/v1/report`, { method: "POST", headers: { ...JSON_BODY, origin: EVIL }, body: "{}" }, [status(403), notReflected(EVIL)]],
  ["«Meld fra»: feil innholdstype", `${DATA}/v1/report`, { method: "POST", headers: { "content-type": "text/plain", origin: SITE }, body: "x" }, [status(415)]],
  ["«Meld fra»: bilde uten signatur", `${DATA}/v1/report-image`, { method: "PUT", headers: { "content-type": "image/jpeg", origin: SITE }, body: "x" }, [status(403)]],
  ["CSP-rapporter: bare POST", `${DATA}/v1/csp-report`, {}, [status(405)]],
  ["Datatjenesten: workers.dev er av", "https://data.hpgt.workers.dev/v1/status.json", {}, [status(404)]],
  ["Redigeringsappen: workers.dev er av", "https://flysteder-editor.hpgt.workers.dev/api/me", {}, [status(404)]],
  ["Siden: sikkerhetshodene", `${SITE}/`, {}, [status(200), headers({
    "content-security-policy": /require-trusted-types-for 'script'/, "x-content-type-options": /^nosniff$/, "strict-transport-security": HSTS })]],
  ["Siden: Git-filer", `${SITE}/.git/config`, {}, [status(404)]],
  ["Siden: miljøfiler", `${SITE}/.env`, {}, [status(404)]],
];

export async function runCheck([, url, init, tests], fetchFn = fetch) {
  let res;
  try {
    res = await fetchFn(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(20000) });
    await res.body?.cancel();
  } catch (err) {
    return `ikke noe svar: ${err.cause?.message ?? err.message}`;
  }
  return tests.map((t) => t(res)).filter(Boolean).join("; ") || null;
}

async function main() {
  let failed = 0;
  for (const check of CHECKS) {
    let problem = await runCheck(check);
    // Et nettverksutfall skal ikke åpne en sak: prøv én gang til.
    if (problem) { await new Promise((resolve) => setTimeout(resolve, 5000)); problem = await runCheck(check); }
    if (problem) failed++;
    console.log(problem ? `::error::${check[0]}: ${problem}` : `ok  ${check[0]}`);
  }
  console.log(`${CHECKS.length - failed} av ${CHECKS.length} kontroller er i orden.`);
  if (failed) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
