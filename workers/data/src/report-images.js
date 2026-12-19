// Bilder til «Meld fra om endring» (report.js). Nettleseren skalerer bildet ned og tegner det på nytt som JPEG før det
// sendes (src/assets/js/report.js), så GPS og andre metadata aldri forlater telefonen og originalen aldri lagres.
// Workeren fjerner metadata en gang til (stripJpeg), i tilfelle skriptet ble omgått, og legger bildet i en egen privat
// R2-bøtte (env.REPORT_IMAGES, hpgt-report-images) under PREFIX. Bøtta har ingen API-tokens og er ikke med i
// sikkerhetskopien, og bildene slettes etter KEEP_DAYS dager (pruneImages en gang i døgnet, og en livssyklusregel på
// bøtta som reserve).
//
// - PUT /v1/report-image?r=…&n=…&exp=…&sig=…: ett bilde, med en signatur rapporten fikk (uploadsFor), som bare gjelder
//   den rapporten og det nummeret i UPLOAD_MINUTES minutter. Ingen ny Turnstile-sjekk: rapporten har allerede bestått.
// - GET /v1/report-images/<rapport>/<n>.jpg: bare for redaktørene, bak Cloudflare Access. Workeren sjekker i tillegg
//   JWT-en Access setter (accessIdentity), og at e-postadressen står i REPORT_IMAGE_VIEWERS, så bildene aldri er åpne
//   selv om Access-regelen mangler eller slipper inn for mange.
//
// Slått på når REPORT_UPLOAD_SECRET og REPORT_IMAGE_VIEWERS (hemmeligheter), ACCESS_TEAM_DOMAIN og ACCESS_AUD
// (variabler) er satt og bøtta finnes (imagesEnabled). Ellers avvises bilder, og sidene viser ikke feltet
// (reportImages i src/_data/site.js).

export const PREFIX = "report-images/";
export const MAX_IMAGES = 3;
// Bildet slik nettleseren sender det: høyst MAX_EDGE px på den lengste siden, som JPEG. Et bilde fra skriptet er langt
// under grensen.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_EDGE = 2400;
export const UPLOAD_MINUTES = 15;
export const KEEP_DAYS = 90;
// Hva bildet viser, etter de samme navnene som bildene til stedene (docs/site-files.md «Bilder»), pluss det som ikke
// blir et bilde på siden, men hjelper redaktøren (adkomst, fare, annet).
export const IMAGE_KINDS = ["overview", "takeoff", "landing", "access", "hazard", "other"];
export const IMAGE_KIND_TITLES = { overview: "Oversikt eller fra lufta", takeoff: "Start", landing: "Landing", access: "Parkering og adkomst",
  hazard: "Fare eller hindring", other: "Annet" };
// Filnavnet bildet får på stedet, for de typene som blir bilder der (docs/site-files.md).
export const IMAGE_FILE_KINDS = { overview: "overview", takeoff: "takeoff", landing: "landing" };
export const MAX_PHOTOGRAPHER = 80;

export const imagesEnabled = (env) => !!(env.REPORT_UPLOAD_SECRET && env.REPORT_IMAGE_VIEWERS && env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD && env.REPORT_IMAGES);
// Redaktørene som kan se bildene: kommaseparerte e-postadresser i hemmeligheten REPORT_IMAGE_VIEWERS (ikke i repoet).
export const imageViewers = (env) => String(env.REPORT_IMAGE_VIEWERS ?? "").split(/[,\s]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));

const REPORT_ID = /^[0-9a-f]{32}$/;
const enc = new TextEncoder();

// En ny, tilfeldig id for en rapport med bilder. Den er nøkkelen i R2 og kan ikke gjettes.
export function newReportId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Adressene nettleseren laster opp bildene til, ett per bilde: [{ n, url }] (url relativ til datatjenesten).
export async function uploadsFor(env, id, count, now = Date.now()) {
  const exp = Math.floor(now / 1000) + UPLOAD_MINUTES * 60;
  const out = [];
  for (let n = 1; n <= count; n++) {
    const sig = await hmac(env.REPORT_UPLOAD_SECRET, `${id}.${n}.${exp}`);
    out.push({ n, url: `/v1/report-image?r=${id}&n=${n}&exp=${exp}&sig=${sig}` });
  }
  return out;
}

// Om signaturen i adressen gjelder: { id, n } eller null.
export async function checkUpload(env, url, now = Date.now()) {
  const p = url.searchParams;
  const id = p.get("r") || "", n = Number(p.get("n")), exp = Number(p.get("exp")), sig = p.get("sig") || "";
  if (!REPORT_ID.test(id) || !Number.isInteger(n) || n < 1 || n > MAX_IMAGES || !Number.isInteger(exp) || !/^[0-9a-f]{64}$/.test(sig)) return null;
  if (exp * 1000 < now) return null;
  const want = await hmac(env.REPORT_UPLOAD_SECRET, `${id}.${n}.${exp}`);
  // Sammenlignet tegn for tegn uten å stoppe ved første forskjell.
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? { id, n } : null;
}

// JPEG uten metadata: segmentene APP1–APP15 (Exif med GPS, XMP, ICC, Photoshop) og kommentarer (COM) fjernes, også
// mellom skanningene i en progressiv JPEG, og alt etter slutten (EOI), der noen telefoner legger video eller andre
// data. Resten (APP0/JFIF, tabellene, rammen og bildedataene) kopieres som det er. Kaster en feil når filen ikke er en
// gyldig JPEG eller ikke slutter med EOI.
export function stripJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("not-jpeg");
  const parts = [bytes.subarray(0, 2)];
  let i = 2;
  for (;;) {
    if (i + 1 >= bytes.length || bytes[i] !== 0xff) throw new Error("bad-jpeg");
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; } // utfylling
    if (marker === 0xd9) { parts.push(bytes.subarray(i, i + 2)); break; } // EOI: resten kastes
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { parts.push(bytes.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > bytes.length) throw new Error("bad-jpeg");
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2 || i + 2 + len > bytes.length) throw new Error("bad-jpeg");
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) parts.push(bytes.subarray(i, i + 2 + len));
    i += 2 + len;
    if (marker === 0xda) {
      // Bildedataene etter SOS går til neste markør som ikke er 0xFF00 (et 0xFF i dataene) eller RST0–7.
      const start = i;
      while (i + 1 < bytes.length && !(bytes[i] === 0xff && bytes[i + 1] !== 0x00 && !(bytes[i + 1] >= 0xd0 && bytes[i + 1] <= 0xd7))) i++;
      if (i + 1 >= bytes.length) throw new Error("bad-jpeg");
      parts.push(bytes.subarray(start, i));
    }
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Innholdet i en forespørsel som bytes, eller null når det er større enn max. Leser strømmen og stopper over grensen,
// også når Content-Length mangler.
export async function readBytes(request, max) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return all;
}

// Bredden og høyden i rammehodet (SOF0–SOF15 utenom DHT, JPG og DAC), eller null.
export function jpegSize(bytes) {
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    if (marker === 0xda) return null;
    i += 2 + len;
  }
  return null;
}

// Svaret på PUT /v1/report-image: { status, body }.
export async function handleImageUpload(request, env, now = Date.now()) {
  if (!imagesEnabled(env)) return { status: 503, body: { error: "not-configured" } };
  const upload = await checkUpload(env, new URL(request.url), now);
  if (!upload) return { status: 403, body: { error: "upload" } };
  if (!/^image\/jpeg\b/i.test(request.headers.get("content-type") || "")) return { status: 415, body: { error: "type" } };
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES) return { status: 413, body: { error: "size" } };
  const buf = await readBytes(request, MAX_IMAGE_BYTES).catch(() => null);
  if (!buf?.length) return { status: 413, body: { error: "size" } };
  let clean;
  try { clean = stripJpeg(buf); } catch { return { status: 415, body: { error: "type" } }; }
  const size = jpegSize(clean);
  if (!size || size.width > MAX_EDGE || size.height > MAX_EDGE) return { status: 413, body: { error: "size" } };
  const key = `${PREFIX}${upload.id}/${upload.n}.jpg`;
  // Hvert bilde lastes opp én gang: put med If-None-Match: * gir null når nøkkelen finnes.
  const stored = await env.REPORT_IMAGES.put(key, clean, { onlyIf: new Headers({ "if-none-match": "*" }), httpMetadata: { contentType: "image/jpeg" } });
  if (!stored) return { status: 409, body: { error: "exists" } };
  return { status: 200, body: { ok: true } };
}

// GET /v1/report-images/<rapport>/<n>.jpg for en redaktør bak Access: Response.
export async function handleImageGet(request, env, pathname) {
  const headers = { "x-content-type-options": "nosniff", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'", "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=31536000; includeSubDomains" };
  if (!imagesEnabled(env)) return new Response("Not configured", { status: 503, headers });
  const m = /^\/v1\/report-images\/([0-9a-f]{32})\/([1-9])\.jpg$/.exec(pathname);
  if (!m) return new Response("Not found", { status: 404, headers });
  const who = await accessIdentity(env, request);
  if (who.error || !imageViewers(env).includes(who.email)) return new Response("Forbidden", { status: 403, headers });
  const obj = await env.REPORT_IMAGES.get(`${PREFIX}${m[1]}/${m[2]}.jpg`);
  if (!obj) return new Response("Not found", { status: 404, headers });
  return new Response(obj.body, { headers: { ...headers, "content-type": "image/jpeg" } });
}

// Sletter bildene som er eldre enn KEEP_DAYS dager. En gang i døgnet (index.js).
export async function pruneImages(env, now = Date.now()) {
  if (!env.REPORT_IMAGES) return 0;
  const before = now - KEEP_DAYS * 86400000;
  let cursor, removed = 0;
  do {
    const list = await env.REPORT_IMAGES.list({ prefix: PREFIX, cursor, limit: 1000 });
    const old = list.objects.filter((o) => o.uploaded && o.uploaded.getTime() < before).map((o) => o.key);
    if (old.length) { await env.REPORT_IMAGES.delete(old); removed += old.length; }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return removed;
}

// --- Cloudflare Access ---
// Som i konkurranse.hpgt.com (hpgt-com/competition, src/worker/access.js): JWT-en i Cf-Access-Jwt-Assertion
// kontrolleres mot nøklene til teamet (RS256), utstederen, målgruppen (ACCESS_AUD) og utløpet.

const JWKS_TTL_MS = 3600_000;
let jwksCache = { url: "", at: 0, keys: [] };
const b64urlToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

export async function verifyJwt(token, { jwks, issuer, audience, now = Date.now() }) {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3) throw new Error("format");
  const header = decodeJson(parts[0]);
  if (header.alg !== "RS256") throw new Error("alg");
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`)))) throw new Error("signature");
  const payload = decodeJson(parts[1]);
  if (payload.iss !== issuer) throw new Error("iss");
  if (!(Array.isArray(payload.aud) ? payload.aud : [payload.aud]).includes(audience)) throw new Error("aud");
  const t = Math.floor(now / 1000);
  if (typeof payload.exp !== "number" || payload.exp < t) throw new Error("exp");
  if (typeof payload.nbf === "number" && payload.nbf > t + 60) throw new Error("nbf");
  return payload;
}

async function teamKeys(teamDomain) {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  if (jwksCache.url === url && Date.now() - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("jwks");
  const keys = (await res.json()).keys ?? [];
  jwksCache = { url, at: Date.now(), keys };
  return keys;
}

// { email } for en innlogget redaktør, ellers { error: 403 }.
export async function accessIdentity(env, request) {
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return { error: 403 };
  try {
    const payload = await verifyJwt(token, { jwks: await teamKeys(env.ACCESS_TEAM_DOMAIN), issuer: `https://${env.ACCESS_TEAM_DOMAIN}`, audience: env.ACCESS_AUD });
    return typeof payload.email === "string" && payload.email ? { email: payload.email.toLowerCase() } : { error: 403 };
  } catch {
    return { error: 403 };
  }
}
