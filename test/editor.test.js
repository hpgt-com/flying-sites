// Tester for redigeringsappen (workers/editor, beslutning 0009): tilgangen (Access og rollene), forslagene som blir
// pull requests, og at reglene og filformatet er de samme som i bygget. GitHub, D1 og Access er stand-ins i minnet.
// Kjør med `npm test`.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handle } from "../workers/editor/src/index.js";
import { enforce, tidyTranslation, changedKeys } from "../workers/editor/src/proposals.js";
import { parseSiteFile, formatSiteFile } from "../lib/site-yaml.js";
import sharp from "sharp";
import { cleanJpeg, creditFor as uploadCredit } from "../workers/editor/src/images.js";
import { readCredit } from "../lib/photo-credit.js";

const TEAM = "hpgt.cloudflareaccess.com";
const AUD = "test-aud";
const OWNER = "eier@example.org";

// --- Access: et nøkkelpar og JWT-er signert med det ---
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
async function jwt(email, { aud = AUD, exp = Math.floor(Date.now() / 1000) + 600 } = {}) {
  const head = b64({ alg: "RS256", kid: "k1" }), body = b64({ email, aud: [aud], iss: `https://${TEAM}`, exp });
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(sig).toString("base64url")}`;
}

// --- D1 på node:sqlite ---
function d1() {
  const db = new DatabaseSync(":memory:");
  for (const f of fs.readdirSync("workers/editor/migrations").sort()) db.exec(fs.readFileSync(`workers/editor/migrations/${f}`, "utf8"));
  const prepare = (sql) => {
    let args = [];
    const stmt = {
      bind: (...a) => { args = a; return stmt; },
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => db.prepare(sql).run(...args),
    };
    return stmt;
  };
  return { prepare, db };
}

// --- GitHub: et repo i minnet med main, grener og pull requests ---
function fakeGitHub(files) {
  const repo = { files: new Map(Object.entries(files)), blobs: new Map(), trees: new Map(), commits: new Map(), refs: new Map([["heads/main", "c0"]]), pulls: [] };
  repo.commits.set("c0", { tree: "t0" });
  repo.trees.set("t0", new Map(repo.files));
  let n = 0;
  const sha = (text) => `sha-${Buffer.from(text).toString("base64url").slice(0, 12)}-${text.length}`;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.host === TEAM) return json({ keys: [jwk] });
    if (url.pathname.endsWith("/access_tokens")) return json({ token: "t" });
    const p = url.pathname.replace("/repos/hpgt-com/flying-sites", "");
    const main = repo.trees.get(repo.commits.get(repo.refs.get("heads/main")).tree);
    if (method === "GET" && p.startsWith("/contents/")) {
      const path = decodeURIComponent(p.slice("/contents/".length));
      if (main.has(path)) return json({ type: "file", path, sha: sha(main.get(path)), content: Buffer.from(main.get(path)).toString("base64") });
      const inDir = [...main.keys()].filter((f) => f.startsWith(path + "/") && !f.slice(path.length + 1).includes("/"));
      return inDir.length ? json(inDir.map((f) => ({ type: "file", path: f, sha: sha(main.get(f)) }))) : json({}, 404);
    }
    if (method === "GET" && p === "/git/ref/heads/main") return json({ object: { sha: repo.refs.get("heads/main") } });
    if (method === "GET" && p.startsWith("/git/commits/")) return json({ tree: { sha: repo.commits.get(p.split("/").pop()).tree } });
    if (method === "POST" && p === "/git/blobs") { const s = `b${++n}`; repo.blobs.set(s, Buffer.from(body.content, "base64")); return json({ sha: s }); }
    if (method === "POST" && p === "/git/trees") {
      const t = new Map(repo.trees.get(body.base_tree));
      for (const e of body.tree) { if (e.sha === null) t.delete(e.path); else t.set(e.path, e.content ?? repo.blobs.get(e.sha)); }
      const s = `t${++n}`; repo.trees.set(s, t); return json({ sha: s });
    }
    if (method === "POST" && p === "/git/commits") { const s = `c${++n}`; repo.commits.set(s, { tree: body.tree, message: body.message }); return json({ sha: s }); }
    if (method === "POST" && p === "/git/refs") { repo.refs.set(body.ref.replace("refs/", ""), body.sha); return json({}); }
    if (method === "POST" && p === "/pulls") {
      const pr = { number: 100 + repo.pulls.length, ...body, html_url: `https://github.com/hpgt-com/flying-sites/pull/${100 + repo.pulls.length}`, head: { ref: body.head } };
      repo.pulls.push(pr); return json(pr);
    }
    if (method === "GET" && p === "/pulls") return json(repo.pulls);
    return json({ message: `ukjent ${method} ${p}` }, 500);
  };
  // Filene på grenen til en pull request.
  const branchFiles = (pr) => repo.trees.get(repo.commits.get(repo.refs.get(`heads/${pr.head.ref}`)).tree);
  return { repo, fetch, branchFiles, sha };
}

const SOLLI = fs.readFileSync("src/sites/sollifjellet/index.md", "utf8");
const SOLLI_EN = fs.readFileSync("src/sites/sollifjellet/index.en.md", "utf8");

function setup({ owners = OWNER, files } = {}) {
  const gh = fakeGitHub(files ?? { "src/sites/sollifjellet/index.md": SOLLI, "src/sites/sollifjellet/index.en.md": SOLLI_EN, "src/sites/sollifjellet/sollifjellet-route.gpx": "<gpx/>" });
  globalThis.fetch = gh.fetch;
  const DB = d1();
  const env = { DB, EDITOR_OWNERS: owners, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, SITES_REPO: "hpgt-com/flying-sites", GH_APP_ID: "1", GH_APP_INSTALLATION_ID: "2", GITHUB_APP_PRIVATE_KEY: "x" };
  return { env, gh, DB };
}
// Signeringen av app-JWT-en til GitHub er testet i competition; her byttes nøkkelen ut med en som virker.
const appKey = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const PEM = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey("pkcs8", appKey.privateKey)).toString("base64")}\n-----END PRIVATE KEY-----`;

async function call(env, method, path, { email, body, origin = "https://flysteder-admin.hpgt.com", token } = {}) {
  const headers = { "content-type": "application/json" };
  if (email) headers["cf-access-jwt-assertion"] = token ?? (await jwt(email));
  if (origin) headers.origin = origin;
  const res = await handle(new Request(`https://flysteder-admin.hpgt.com${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), { ...env, GITHUB_APP_PRIVATE_KEY: PEM });
  return { status: res.status, body: await res.json() };
}
// Et forslag med bilder, som appen sender det: multipart med JSON i «proposal» og bildene som filer.
async function callWithImages(env, email, proposal, files) {
  const form = new FormData();
  form.append("proposal", JSON.stringify({ ...proposal, images: proposal.images.map((img, i) => ({ ...img, file: `image${i}` })) }));
  files.forEach((f, i) => form.append(`image${i}`, new Blob([f], { type: "image/jpeg" }), `image${i}.jpg`));
  const draft = new Request("https://x/", { method: "POST", body: form });
  const bytes = await draft.arrayBuffer();
  const headers = { "content-type": draft.headers.get("content-type"), "content-length": String(bytes.byteLength), origin: "https://flysteder-admin.hpgt.com", "cf-access-jwt-assertion": await jwt(email) };
  const res = await handle(new Request("https://flysteder-admin.hpgt.com/api/proposal", { method: "POST", headers, body: bytes }), { ...env, GITHUB_APP_PRIVATE_KEY: PEM });
  return { status: res.status, body: await res.json() };
}
const addPerson = (env, email, role, regions = "") => env.DB.db.prepare("INSERT INTO people (email, name, role, regions, added_by) VALUES (?, ?, ?, ?, ?)").run(email, "Kari Pilot", role, regions, OWNER);

test("site-yaml skriver alle stedsfilene tilbake likt (utenom tall som 3.0)", () => {
  let same = 0, total = 0;
  for (const id of fs.readdirSync("src/sites").filter((d) => fs.statSync(`src/sites/${d}`).isDirectory())) {
    for (const f of fs.readdirSync(`src/sites/${id}`).filter((f) => /^index(\.[a-z]+)?\.md$/.test(f))) {
      const text = fs.readFileSync(`src/sites/${id}/${f}`, "utf8");
      const { data, body, style } = parseSiteFile(text);
      const out = formatSiteFile(data, body, style);
      total++;
      if (out === text) same++;
      else assert.deepEqual(parseSiteFile(out).data, data, `${id}/${f} gir de samme verdiene`);
    }
  }
  assert.ok(total > 100);
  assert.ok(same >= total - 2, `${same} av ${total} skrives tilbake likt`);
});

test("site-yaml setter tekster som ellers ville blitt lest som noe annet, i anførselstegn", () => {
  const data = { name: "true", id: "x", region: "123", note: "null", d: "2026-10-06", list: ["N", "yes", "0x10"] };
  const text = formatSiteFile(data, "Tekst");
  assert.deepEqual(parseSiteFile(text).data, data);
  assert.match(text, /^d: '2026-10-06'$/m);
  // Retningene står uten anførselstegn, som i filene.
  assert.match(formatSiteFile({ name: "A", list: ["N", "NE"] }), /^- N\n- NE$/m);
});

test("appen er stengt uten eiere, og uten gyldig innlogging fra Access", async () => {
  const { env } = setup({ owners: "" });
  assert.equal((await call(env, "GET", "/api/me", { email: OWNER })).status, 503);
  const ok = setup();
  assert.equal((await call(ok.env, "GET", "/api/me")).status, 403, "uten JWT");
  assert.equal((await call(ok.env, "GET", "/api/me", { email: OWNER, token: await jwt(OWNER, { aud: "annen-app" }) })).status, 403, "feil AUD");
  assert.equal((await call(ok.env, "GET", "/api/me", { email: OWNER, token: await jwt(OWNER, { exp: 1 }) })).status, 403, "utløpt");
  assert.equal((await call(ok.env, "GET", "/api/me", { email: "fremmed@example.org" })).status, 403, "ikke lagt til");
  const me = await call(ok.env, "GET", "/api/me", { email: OWNER });
  assert.equal(me.status, 200);
  assert.equal(me.body.role, "owner");
});

test("bare eierne kan endre hvem som har tilgang, og det logges", async () => {
  const { env } = setup();
  addPerson(env, "red@example.org", "editor");
  assert.equal((await call(env, "POST", "/api/people", { email: "red@example.org", body: { email: "ny@example.org", name: "Ny", role: "approver" } })).status, 403);
  assert.equal((await call(env, "POST", "/api/people", { email: OWNER, body: { email: "ny@example.org", name: "Ny Pilot", role: "approver", regions: "Andøya" } })).status, 200);
  const list = await call(env, "GET", "/api/people", { email: OWNER });
  assert.deepEqual(list.body.people.find((p) => p.email === "ny@example.org").regions, ["Andøya"]);
  assert.equal((await call(env, "POST", "/api/people", { email: OWNER, body: { email: OWNER, name: "x", role: "editor" } })).status, 400, "eiere står i hemmeligheten");
  assert.equal((await call(env, "POST", "/api/people", { email: OWNER, origin: "https://evil.example", body: { email: "a@b.no", name: "A", role: "editor" } })).status, 403, "annet opphav");
  assert.equal((await call(env, "DELETE", "/api/people?email=ny@example.org", { email: OWNER })).status, 200);
  const log = await call(env, "GET", "/api/log", { email: OWNER });
  assert.deepEqual(log.body.log.map((r) => r.action), ["Fjernet person", "La til person"]);
});

test("en redaktør foreslår en endring: pull request med bare det som er endret, uten e-postadressen", async () => {
  const { env, gh } = setup();
  addPerson(env, "red@example.org", "editor");
  const site = await call(env, "GET", "/api/site?id=sollifjellet", { email: "red@example.org" });
  assert.equal(site.status, 200);
  const { nb, en, base } = site.body;
  nb.data.hazards = [...(nb.data.hazards ?? []), { title: "Ny kraftlinje", text: "Over landingen fra 2027." }];
  nb.data.status = "draft"; // en redaktør kan ikke endre status
  nb.data.airspace = []; // luftrommet kommer fra arbeidsflyten
  en.data.hazards = [...(en.data.hazards ?? []), { title: "New power line", text: "" }];
  const r = await call(env, "POST", "/api/proposal", { email: "red@example.org", body: { action: "edit", id: "sollifjellet", base, nb, en, summary: "Ny kraftlinje over landingen, sett på befaring @someone" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pr = gh.repo.pulls[0];
  assert.match(pr.head.ref, /^rediger\/sollifjellet-\d{14}-[0-9a-f]{6}$/);
  assert.doesNotMatch(pr.body + pr.title, /red@example\.org/);
  assert.doesNotMatch(pr.title, /@/);
  assert.match(pr.body, /~~~text\nNy kraftlinje over landingen, sett på befaring @someone\n~~~/);
  assert.match(pr.body, /Ja: `hazards`/);
  const files = gh.branchFiles(pr);
  const after = parseSiteFile(files.get("src/sites/sollifjellet/index.md")).data;
  const before = parseSiteFile(SOLLI).data;
  assert.deepEqual(changedKeys(before, after), ["hazards"]);
  assert.equal(after.status, before.status);
  assert.deepEqual(after.airspace, before.airspace);
  assert.match(files.get("src/sites/sollifjellet/index.en.md"), /title: New power line\n(?! {4}text)/);
  assert.equal(files.get("src/sites/sollifjellet/sollifjellet-route.gpx"), "<gpx/>");
  // Bare linjene for den nye faren er lagt til i index.md.
  const added = files.get("src/sites/sollifjellet/index.md").split("\n").filter((l) => !SOLLI.split("\n").includes(l));
  assert.deepEqual(added, ["- title: Ny kraftlinje", "  text: Over landingen fra 2027."]);
});

test("forslag som bryter reglene, kommer for sent eller er uten endringer, avvises", async () => {
  const { env, gh } = setup();
  addPerson(env, "red@example.org", "editor");
  const { body: site } = await call(env, "GET", "/api/site?id=sollifjellet", { email: "red@example.org" });
  const send = (nb, base = site.base, extra = {}) => call(env, "POST", "/api/proposal", { email: "red@example.org", body: { action: "edit", id: "sollifjellet", base, nb, en: site.en, summary: "Retter retningene etter befaring", ...extra } });

  const bad = structuredClone(site.nb);
  bad.data.wind_directions.primary = ["N", "NNE"];
  bad.data.colour = "blue";
  const r = await send(bad);
  assert.equal(r.status, 422);
  assert.ok(r.body.errors.some((e) => /NNE/.test(e)) && r.body.errors.some((e) => /colour/.test(e)), r.body.errors.join("; "));

  assert.equal((await send(site.nb)).status, 400, "ingen endringer");
  assert.equal((await send(site.nb, { nb: "gammel", en: site.base.en })).status, 409, "endret på main i mellomtiden");
  assert.equal((await send(site.nb, site.base, { summary: "kort" })).status, 400);
  assert.equal(gh.repo.pulls.length, 0);
});

test("regionene og rollene håndheves i Workeren", async () => {
  const { env, gh } = setup();
  addPerson(env, "andoy@example.org", "editor", "Andøya");
  addPerson(env, "god@example.org", "approver");
  const { body: site } = await call(env, "GET", "/api/site?id=sollifjellet", { email: "god@example.org" });
  const nb = structuredClone(site.nb);
  nb.data.season = "Hele året, også om natta med flomlys";
  assert.equal((await call(env, "POST", "/api/proposal", { email: "andoy@example.org", body: { action: "edit", id: "sollifjellet", base: site.base, nb, en: site.en, summary: "Sesongen er hele året" } })).status, 403);
  assert.equal((await call(env, "POST", "/api/proposal", { email: "andoy@example.org", body: { action: "remove", id: "sollifjellet", base: site.base, summary: "Ikke i bruk lenger" } })).status, 403);

  // En godkjenner kan sette status og fjerne steder.
  nb.data.status = "draft";
  delete nb.data.reviewed;
  const r = await call(env, "POST", "/api/proposal", { email: "god@example.org", body: { action: "edit", id: "sollifjellet", base: site.base, nb, en: site.en, summary: "Tilbake til kladd til flomlyset er avklart" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(parseSiteFile(gh.branchFiles(gh.repo.pulls[0]).get("src/sites/sollifjellet/index.md")).data.status, "draft");
  const rm = await call(env, "POST", "/api/proposal", { email: "god@example.org", body: { action: "remove", id: "sollifjellet", base: site.base, summary: "Stedet er stengt av grunneieren" } });
  assert.equal(rm.status, 200);
  const files = gh.branchFiles(gh.repo.pulls[1]);
  assert.equal([...files.keys()].filter((f) => f.startsWith("src/sites/sollifjellet/")).length, 0);
  assert.match(gh.repo.pulls[1].title, /^Fjern flysted Sollifjellet/);
});

test("et nytt sted blir en kladd i sin egen mappe, og id-en kan ikke tas to ganger", async () => {
  const { env, gh } = setup();
  addPerson(env, "red@example.org", "editor");
  const nb = { data: { name: "Stokken", id: "stokken", status: "reviewed", reviewed: { by: "Meg", date: "2027-01-01" }, region: "Andøya", municipality: "Andøy",
    wind_directions: { primary: ["W"], possible: [] }, launch: { lat: 69.1, lon: 15.9, source: "manual" } }, body: "Kort om Stokken.\n\n## Start\n" };
  const r = await call(env, "POST", "/api/proposal", { email: "red@example.org", body: { action: "new", id: "stokken", nb, en: { data: { season: "" }, body: "" }, summary: "Nytt sted fra Flightlog, sjekket på kart" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const files = gh.branchFiles(gh.repo.pulls[0]);
  const text = files.get("src/sites/stokken/index.md");
  assert.equal(parseSiteFile(text).data.status, "draft");
  assert.equal(parseSiteFile(text).data.reviewed, undefined);
  assert.ok(!files.has("src/sites/stokken/index.en.md"), "ingen tom oversettelse");
  assert.match(text, /^---\nname: Stokken\nid: stokken\nstatus: draft\n/);
  const again = await call(env, "POST", "/api/proposal", { email: "red@example.org", body: { action: "new", id: "sollifjellet", nb: { ...nb, data: { ...nb.data, id: "sollifjellet" } }, summary: "Et sted til med samme id" } });
  assert.equal(again.status, 409);
  assert.equal((await call(env, "POST", "/api/proposal", { email: "red@example.org", body: { action: "new", id: "../x", nb, summary: "Ugyldig id for mappen" } })).status, 400);
});

test("flere steder: ett forslag, bare feltene som endres, og stopp når main er endret", async () => {
  const ABERG = fs.readFileSync("src/sites/abergsaksla/index.md", "utf8");
  const { env, gh } = setup({ files: { "src/sites/sollifjellet/index.md": SOLLI, "src/sites/abergsaksla/index.md": ABERG } });
  addPerson(env, "red@example.org", "editor");
  addPerson(env, "andoy@example.org", "editor", "Andøya");
  addPerson(env, "god@example.org", "approver");
  const solli = parseSiteFile(SOLLI).data, aberg = parseSiteFile(ABERG).data;
  const changes = [
    { id: "sollifjellet", set: { level: "PP3", categories: ["PG", "SPG"] }, expect: { level: solli.level ?? null, categories: solli.categories ?? null } },
    { id: "abergsaksla", set: { level: "PP3" }, expect: { level: aberg.level ?? null } },
  ];
  const send = (email, body) => call(env, "POST", "/api/bulk", { email, body: { summary: "Nivå etter klubbmøtet 2026", ...body } });

  // Feil felt, status uten å være godkjenner, og en region man ikke har.
  assert.equal((await send("red@example.org", { changes: [{ id: "sollifjellet", set: { name: "X" }, expect: { name: "Sollifjellet" } }] })).status, 400);
  assert.equal((await send("red@example.org", { changes: [{ id: "sollifjellet", set: { status: "draft" }, expect: { status: "reviewed" } }] })).status, 403);
  assert.equal((await send("andoy@example.org", { changes })).status, 403);
  assert.equal((await send("red@example.org", { changes: [{ id: "sollifjellet", set: { level: "PP9" }, expect: { level: solli.level ?? null } }] })).status, 422);
  // Verdien appen viste, er ikke den på main lenger: ingenting sendes, og de nye verdiene kommer tilbake.
  const stale = await send("red@example.org", { changes: [{ ...changes[0], expect: { level: "PP1", categories: solli.categories ?? null } }] });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.conflicts[0].current.level, solli.level ?? null);
  assert.equal(gh.repo.pulls.length, 0);

  const r = await send("red@example.org", { changes });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.count, 2);
  const pr = gh.repo.pulls[0];
  assert.match(pr.head.ref, /^rediger\/flere-steder-\d{14}-[0-9a-f]{6}$/);
  assert.match(pr.title, /^Flysteder \(2\): Nivå etter klubbmøtet 2026/);
  assert.match(pr.body, /\| Sollifjellet \(`sollifjellet`\) \| .*level: PP2 → PP3/);
  assert.match(pr.body, /Ja: `level`/);
  const files = gh.branchFiles(pr);
  for (const [path, text] of [["src/sites/sollifjellet/index.md", SOLLI], ["src/sites/abergsaksla/index.md", ABERG]]) {
    const before = parseSiteFile(text).data, after = parseSiteFile(files.get(path)).data;
    assert.equal(after.level, "PP3");
    assert.ok(changedKeys(before, after).every((k) => ["level", "categories"].includes(k)), path);
  }

  // En godkjenner kan sette status; «gjennomgått» får navn og dato.
  const g = await send("god@example.org", { changes: [{ id: "abergsaksla", set: { status: "reviewed" }, expect: { status: aberg.status } }] });
  if (aberg.status === "reviewed") assert.equal(g.status, 400);
  else {
    assert.equal(g.status, 200, JSON.stringify(g.body));
    const after = parseSiteFile(gh.branchFiles(gh.repo.pulls[1]).get("src/sites/abergsaksla/index.md")).data;
    assert.equal(after.reviewed.by, "Kari Pilot");
    assert.match(String(after.reviewed.date), /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("«gjennomgått av» er alltid den som er logget inn, og en eier uten navn kan ikke sette det", async () => {
  const { env, gh } = setup();
  addPerson(env, "god@example.org", "approver");
  addPerson(env, "red@example.org", "editor");
  const { body: site } = await call(env, "GET", "/api/site?id=sollifjellet", { email: "god@example.org" });
  const send = (email, reviewed) => {
    const nb = structuredClone(site.nb);
    nb.data.status = "reviewed";
    nb.data.reviewed = reviewed;
    return call(env, "POST", "/api/proposal", { email, body: { action: "edit", id: "sollifjellet", base: site.base, nb, en: site.en, summary: "Gjennomgått etter befaring i dag" } });
  };
  const today = new Date().toISOString().slice(0, 10);
  // Nettleseren sender et annet navn og en annen dato: Workeren setter den som er logget inn, og dagens dato.
  const r = await send("god@example.org", { by: "Noen andre", date: "2020-01-01" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const after = parseSiteFile(gh.branchFiles(gh.repo.pulls[0]).get("src/sites/sollifjellet/index.md")).data;
  assert.deepEqual({ by: after.reviewed.by, date: String(after.reviewed.date) }, { by: "Kari Pilot", date: today });

  // En eier uten navn får ikke sette «gjennomgått», så e-postadressen aldri havner i repoet.
  assert.equal((await send(OWNER, { by: "", date: today })).status, 400);
  assert.equal((await call(env, "POST", "/api/bulk", { email: OWNER, body: { summary: "Gjennomgått etter befaring", changes: [{ id: "sollifjellet", set: { status: "reviewed" }, expect: { status: "draft" } }] } })).status, 400);
  assert.equal((await call(env, "POST", "/api/me", { email: "red@example.org", body: { name: "Meg selv" } })).status, 403, "bare eiere setter sitt eget navn");
  assert.equal((await call(env, "POST", "/api/me", { email: OWNER, body: { name: "Ola Eier" } })).status, 200);
  assert.equal((await call(env, "GET", "/api/me", { email: OWNER })).body.name, "Ola Eier");
  assert.equal((await call(env, "GET", "/api/people", { email: OWNER })).body.owners[0].name, "Ola Eier");
  const o = await send(OWNER, { by: "", date: today });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const files = gh.branchFiles(gh.repo.pulls.at(-1));
  assert.equal(parseSiteFile(files.get("src/sites/sollifjellet/index.md")).data.reviewed.by, "Ola Eier");
  assert.doesNotMatch(files.get("src/sites/sollifjellet/index.md") + gh.repo.pulls.at(-1).body, /@example\.org/);
});

test("hjelperne: felt appen ikke endrer, og oversettelser uten tomme felt", () => {
  const current = { airspace: [{ name: "TMA" }], access: { parking_text: "P", routes: [{ file: "a-route.gpx" }] }, status: "reviewed", reviewed: { by: "A", date: "2026-01-01" } };
  const out = enforce({ name: "A", access: { parking_text: "Ny", routes: [] }, status: "draft" }, current, { role: "editor" }, "a");
  assert.deepEqual(out.airspace, current.airspace);
  assert.deepEqual(out.access, { parking_text: "Ny", routes: [{ file: "a-route.gpx" }] });
  assert.equal(out.status, "reviewed");
  assert.deepEqual(out.reviewed, current.reviewed);
  assert.deepEqual(tidyTranslation({ hazards: [{ title: "" }, { title: "B", text: "" }, {}], access: { route_text: "" }, season: "" }), { hazards: [{}, { title: "B" }] });
});

// --- Bilder ---

// En JPEG fra et kamera: EXIF med GPS og kameraets navn på fotografen.
const cameraJpeg = (width = 400, height = 300) => sharp({ create: { width, height, channels: 3, background: "#4a7" } })
  .withExif({ IFD0: { Artist: "Kameraeier", Copyright: "Noen andre" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "68/1 47/1 0/1" } })
  .jpeg().toBuffer();

test("bilder: metadataene, også GPS, fjernes, og fotografen og lisensen skrives inn", async () => {
  const raw = await cameraJpeg();
  assert.ok((await sharp(raw).metadata()).exif, "testbildet skal ha EXIF");
  const { bytes, width, height } = cleanJpeg(raw, uploadCredit("Øystein Wergeland"));
  assert.deepEqual([width, height], [400, 300]);
  const meta = await sharp(Buffer.from(bytes)).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(meta.width, 400);
  assert.doesNotMatch(Buffer.from(bytes).toString("latin1"), /Exif\0\0|GPS|Kameraeier/);
  assert.deepEqual(readCredit(meta), { creator: "Øystein Wergeland", copyright: "© Øystein Wergeland · CC BY-NC 4.0" });
  // Standardfotografen får hele teksten og nettstedet fra photoCredit.json.
  const own = readCredit(await sharp(Buffer.from(cleanJpeg(raw, uploadCredit("Kristoffer D. Hofstad")).bytes)).metadata());
  assert.equal(own.url, "https://hofstad.net");
  assert.throws(() => cleanJpeg(Buffer.from("GIF89a"), uploadCredit("X Y")), /ikke en JPEG/);
});

test("bilder: metadata mellom skanningene og etter slutten av bildet fjernes", async () => {
  const raw = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#4a7" } }).jpeg({ progressive: true }).toBuffer();
  const text = Buffer.from("GPSLatitude 68.79");
  const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0, text.length + 2]), text]);
  // En kommentar rett før den siste skanningen, og data etter EOI (som videoen i et levende bilde).
  const at = raw.lastIndexOf(Buffer.from([0xff, 0xda]));
  const dirty = Buffer.concat([raw.subarray(0, at), comment, raw.subarray(at), Buffer.from("MotionPhoto "), text]);
  const { bytes, width, height } = cleanJpeg(dirty, uploadCredit("X Y"));
  assert.deepEqual([width, height], [400, 300]);
  assert.doesNotMatch(Buffer.from(bytes).toString("latin1"), /GPS|MotionPhoto/);
  assert.deepEqual([...bytes.slice(-2)], [0xff, 0xd9]);
  assert.equal((await sharp(Buffer.from(bytes)).raw().toBuffer()).length, 400 * 300 * 3);
});

test("bilder: for store bilder avvises", async () => {
  assert.throws(() => cleanJpeg(Buffer.alloc(0)), /ikke en JPEG/);
  const big = await sharp({ create: { width: 3000, height: 200, channels: 3, background: "#000" } }).jpeg().toBuffer();
  assert.throws(() => cleanJpeg(big, uploadCredit("X Y")), /3000 × 200 px/);
});

test("bilder i et forslag: renset, navngitt etter neste ledige nummer, og i samme pull request", async () => {
  const { env, gh } = setup({ files: {
    "src/sites/sollifjellet/index.md": SOLLI, "src/sites/sollifjellet/index.en.md": SOLLI_EN,
    "src/sites/sollifjellet/sollifjellet-takeoff-se-2.jpg": "x", "src/sites/sollifjellet/sollifjellet-overview-1.jpg": "x",
  } });
  addPerson(env, "red@example.org", "editor");
  const site = await call(env, "GET", "/api/site?id=sollifjellet", { email: "red@example.org" });
  assert.deepEqual(site.body.images.map((i) => i.path.split("/").pop()), ["sollifjellet-overview-1.jpg", "sollifjellet-takeoff-se-2.jpg"]);
  const jpeg = await cameraJpeg();
  const body = { action: "edit", id: "sollifjellet", base: site.body.base, nb: site.body.nb, en: site.body.en, summary: "Nye bilder fra befaringen",
    images: [{ kind: "takeoff", direction: "NW", photographer: "Kari Pilot" }, { kind: "landing-spg", photographer: "Ola <b>Nordmann</b>" }] };
  const R = "red@example.org";

  let r = await callWithImages(env, R, body, [jpeg, jpeg]);
  assert.equal(r.status, 422);
  assert.match(r.body.error, /lisensen/);
  r = await callWithImages(env, R, { ...body, images_license: true, images: [{ ...body.images[0], direction: "XX" }] }, [jpeg]);
  assert.match(r.body.error, /retning/);
  r = await callWithImages(env, R, { ...body, images_license: true, images: [body.images[0]] }, [Buffer.from("tekst")]);
  assert.match(r.body.error, /ikke en JPEG/);
  // Uten filen bildet viser til, eller med bildet i JSON, avvises det.
  r = await call(env, "POST", "/api/proposal", { email: R, body: { ...body, images_license: true } });
  assert.match(r.body.error, /mangler/);

  r = await callWithImages(env, R, { ...body, images_license: true }, [jpeg, jpeg]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pr = gh.repo.pulls[0];
  const files = gh.branchFiles(pr);
  // Bare bildene er nye; stedsfilene er uendret.
  assert.equal(files.get("src/sites/sollifjellet/index.md"), SOLLI);
  const a = files.get("src/sites/sollifjellet/sollifjellet-takeoff-nw-3.jpg");
  const b = files.get("src/sites/sollifjellet/sollifjellet-landing-spg-1.jpg");
  assert.ok(Buffer.isBuffer(a) && Buffer.isBuffer(b));
  assert.equal(readCredit(await sharp(a).metadata()).creator, "Kari Pilot");
  assert.equal(readCredit(await sharp(b).metadata()).creator, "Ola bNordmann/b");
  assert.equal((await sharp(b).metadata()).exif, undefined);
  assert.match(pr.body, /Nye bilder:.*sollifjellet-takeoff-nw-3\.jpg.*start mot NW.*foto Kari Pilot/);
  assert.match(pr.body, /Lisens:.*CC BY-NC 4\.0/);
  assert.doesNotMatch(pr.body, /Endret i index\.md/);
});
