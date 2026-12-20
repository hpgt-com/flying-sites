// Cloudflare Access foran hele appen, med Google, Microsoft og engangskode på e-post. Workeren sjekker i tillegg
// JWT-en Access setter i Cf-Access-Jwt-Assertion (RS256 mot nøklene til teamet, utsteder, målgruppe ACCESS_AUD og utløp), så appen aldri er
// åpen selv om Access-regelen mangler eller er feil. Som i konkurranse.hpgt.com (hpgt-com/competition, src/worker/access.js).

const JWKS_TTL_MS = 3600_000;
let jwksCache = { url: "", at: 0, keys: [] };
const enc = new TextEncoder();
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

// E-postadressen til den innloggede, med små bokstaver, eller null.
export async function accessEmail(env, request) {
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  try {
    const payload = await verifyJwt(token, { jwks: await teamKeys(env.ACCESS_TEAM_DOMAIN), issuer: `https://${env.ACCESS_TEAM_DOMAIN}`, audience: env.ACCESS_AUD });
    return typeof payload.email === "string" && payload.email.includes("@") ? payload.email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}
