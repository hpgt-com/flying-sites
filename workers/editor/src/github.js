// Pull requests til flying-sites med GitHub-appen «HPGT Flying Sites Editor» (docs/operations.md). Appen har bare
// Contents og Pull requests (skrive) på dette ene repoet, og for hvert kall bes GitHub om et token som varer én time.
// Etter mønsteret i konkurranse.hpgt.com (hpgt-com/competition, src/worker/github.js).
//
//   GH_APP_ID, GH_APP_INSTALLATION_ID, SITES_REPO   ikke hemmelige, variabler i wrangler.toml
//   GITHUB_APP_PRIVATE_KEY                         .pem-fila fra GitHub, som hemmelighet på Workeren

const API = "https://api.github.com";
const HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "hpgt-flysteder-editor" };
export const BRANCH_PREFIX = "rediger/";

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const utf8 = (s) => new TextEncoder().encode(s);
const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));

function der(tag, content) {
  const n = content.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  return Uint8Array.from([tag, ...len, ...content]);
}

// GitHub gir nøkkelen som PKCS#1. WebCrypto vil ha PKCS#8, så den pakkes inn.
export function pkcs8(pem) {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const raw = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  if (!/BEGIN RSA PRIVATE KEY/.test(pem)) return raw;
  const rsaOid = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  return der(0x30, [0x02, 0x01, 0x00, ...der(0x30, rsaOid), ...der(0x04, [...raw])]);
}

export async function appJwt(appId, pem, now = Date.now()) {
  const key = await crypto.subtle.importKey("pkcs8", pkcs8(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const t = Math.floor(now / 1000);
  const header = b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(utf8(JSON.stringify({ iat: t - 60, exp: t + 540, iss: String(appId) })));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8(`${header}.${claims}`));
  return `${header}.${claims}.${b64url(sig)}`;
}

export const githubConfigured = (env) => !!(env.GH_APP_ID && env.GH_APP_INSTALLATION_ID && env.GITHUB_APP_PRIVATE_KEY && env.SITES_REPO);

async function token(env) {
  const jwt = await appJwt(env.GH_APP_ID, env.GITHUB_APP_PRIVATE_KEY);
  const r = await fetch(`${env.GITHUB_API || API}/app/installations/${encodeURIComponent(env.GH_APP_INSTALLATION_ID)}/access_tokens`, {
    method: "POST",
    headers: { ...HEADERS, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ repositories: [env.SITES_REPO.split("/")[1]], permissions: { contents: "write", pull_requests: "write" } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`GitHub (token) svarte ${r.status}`);
  return (await r.json()).token;
}

// En klient for repoet: gh(method, path, body). GET som gir 404, gir null.
export async function github(env) {
  const tok = await token(env);
  const base = `${env.GITHUB_API || API}/repos/${env.SITES_REPO}`;
  return async (method, path, body) => {
    const r = await fetch(`${base}${path}`, {
      method,
      headers: { ...HEADERS, Authorization: `Bearer ${tok}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 404 && method === "GET") return null;
    if (!r.ok) throw new Error(`GitHub (${method} ${path.split("?")[0]}) svarte ${r.status}`);
    return r.status === 204 ? null : r.json();
  };
}

// { text, sha } for en fil på main, eller null.
export async function readFile(gh, path) {
  const file = await gh("GET", `/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=main`);
  if (!file || Array.isArray(file) || file.type !== "file") return null;
  return { text: fromBase64(file.content), sha: file.sha };
}

// Filene i en mappe på main: [{ path, sha }], eller null når mappen ikke finnes.
export async function listDir(gh, path) {
  const list = await gh("GET", `/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=main`);
  return Array.isArray(list) ? list.filter((f) => f.type === "file").map((f) => ({ path: f.path, sha: f.sha })) : null;
}

// Én commit på en ny gren fra main, og en pull request. changes: [{ path, text }], [{ path, base64 }] (bilder) eller
// [{ path, delete: true }].
// Gir { url, number }.
export async function createPullRequest(gh, { branch, title, body, changes }) {
  const main = await gh("GET", "/git/ref/heads/main");
  const baseCommit = await gh("GET", `/git/commits/${main.object.sha}`);
  // Teksten står direkte i treet (UTF-8), så et forslag for mange steder ikke trenger ett kall per fil. Bilder må
  // lastes opp som blob først, siden treet bare tar tekst.
  const tree = [];
  for (const c of changes) {
    if (c.delete) tree.push({ path: c.path, mode: "100644", type: "blob", sha: null });
    else if (c.base64 !== undefined) {
      const blob = await gh("POST", "/git/blobs", { content: c.base64, encoding: "base64" });
      tree.push({ path: c.path, mode: "100644", type: "blob", sha: blob.sha });
    } else tree.push({ path: c.path, mode: "100644", type: "blob", content: c.text });
  }
  const newTree = await gh("POST", "/git/trees", { base_tree: baseCommit.tree.sha, tree });
  const commit = await gh("POST", "/git/commits", { message: title, tree: newTree.sha, parents: [main.object.sha] });
  await gh("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
  const pr = await gh("POST", "/pulls", { title, head: branch, base: "main", body, maintainer_can_modify: true });
  return { url: pr.html_url, number: pr.number };
}

// De åpne forslagene fra appen: [{ number, title, url, branch, created }].
export async function openProposals(gh) {
  const list = (await gh("GET", "/pulls?state=open&per_page=100")) ?? [];
  return list.filter((p) => p.head?.ref?.startsWith(BRANCH_PREFIX))
    .map((p) => ({ number: p.number, title: p.title, url: p.html_url, branch: p.head.ref, created: p.created_at }));
}
