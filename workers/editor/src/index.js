// Redigeringsappen for flystedene (beslutning 0009, docs/operations.md «Redigeringsappen»). De statiske filene i
// public/ serveres av Cloudflare uten at Workeren kjører; bare /api/* går hit.
//
// Hele appen ligger bak Cloudflare Access. Workeren sjekker JWT-en selv (access.js) og rollen (people.js) for hver
// forespørsel. Endringer blir pull requests (proposals.js, github.js), aldri endringer rett på main.
//
//   GET    /api/me                 hvem som er logget inn, og rollen
//   POST   /api/me                 en eier setter sitt eget navn
//   GET    /api/site?id=…          et sted fra main, for redigering
//   GET    /api/proposals          åpne forslag fra appen
//   POST   /api/proposal           et forslag: endring, nytt sted eller fjerning
//   POST   /api/bulk               et forslag for flere steder: nivå, kategorier, kursplass, region, status
//   GET    /api/people             personene med tilgang (eiere)
//   POST   /api/people             legg til eller endre en person (eiere)
//   DELETE /api/people?email=…     fjern en person (eiere)
//   GET    /api/log                loggen (eiere)

import { accessEmail } from "./access.js";
import { whoIs, listPeople, savePerson, removePerson, recentLog, saveOwnName } from "./people.js";
import { github, githubConfigured, openProposals } from "./github.js";
import { propose, proposeBulk, loadSite } from "./proposals.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
const MAX_BODY = 200_000;
// Et forslag med bilder sendes som multipart: feltet «proposal» (JSON) og høyst 3 bilder på 2 MB som filer. Filene
// leses som binærdata, så Workeren slipper å dekode base64 i JavaScript (gratisplanen gir 10 ms CPU-tid).
const MAX_PROPOSAL_BODY = 7_000_000;

async function readProposal(request) {
  if (!/^multipart\/form-data\b/i.test(request.headers.get("content-type") || "")) return readJson(request);
  const length = Number(request.headers.get("content-length") || 0);
  if (!length || length > MAX_PROPOSAL_BODY) return { error: length ? 413 : 411 };
  let form;
  try { form = await request.formData(); } catch { return { error: 400 }; }
  const text = form.get("proposal");
  if (typeof text !== "string" || text.length > MAX_BODY) return { error: 400 };
  let value;
  try { value = JSON.parse(text); } catch { return { error: 400 }; }
  if (Array.isArray(value?.images)) {
    for (const img of value.images) {
      const file = img && typeof img.file === "string" ? form.get(img.file) : null;
      if (!file || typeof file === "string") return { error: 400 };
      img.bytes = new Uint8Array(await file.arrayBuffer());
      delete img.file;
    }
  }
  return { value };
}

// Bare fra appens egne sider: en annen side kan ikke sende forslag med Access-informasjonskapselen (CSRF).
function sameOrigin(request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

async function readJson(request) {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") || "")) return { error: 415 };
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return { error: 413 };
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: 413 };
  try { return { value: JSON.parse(text) }; } catch { return { error: 400 }; }
}

export async function handle(request, env, now = Date.now()) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/")) return new Response("Not found", { status: 404 });
  if (request.method !== "GET" && !sameOrigin(request)) return json({ error: "Feil opphav" }, 403);

  const who = await whoIs(env, await accessEmail(env, request));
  if (who.error) return json({ error: "Appen er ikke satt opp ennå" }, 503);
  if (!who.role) return json({ error: "Du har ikke tilgang. Be en av eierne legge deg til." }, 403);
  const isOwner = who.role === "owner";

  if (path === "/api/me" && request.method === "GET") {
    return json({ email: who.email, name: who.name, role: who.role, regions: who.regions, github: githubConfigured(env) });
  }
  if (path === "/api/me" && request.method === "POST") {
    if (!isOwner) return json({ error: "Navnet ditt endres av eierne under «Personer»" }, 403);
    const body = await readJson(request);
    if (body.error) return json({ error: "Ugyldig forespørsel" }, body.error);
    const r = await saveOwnName(env, who, body.value);
    return json(r, r.error ? 400 : 200);
  }

  if (path === "/api/people") {
    if (!isOwner) return json({ error: "Bare eierne kan endre hvem som har tilgang" }, 403);
    if (request.method === "GET") return json(await listPeople(env));
    if (request.method === "POST") {
      const body = await readJson(request);
      if (body.error) return json({ error: "Ugyldig forespørsel" }, body.error);
      const r = await savePerson(env, who, body.value);
      return json(r, r.error ? 400 : 200);
    }
    if (request.method === "DELETE") {
      const r = await removePerson(env, who, url.searchParams.get("email"));
      return json(r, r.error ? 400 : 200);
    }
    return json({ error: "Metoden er ikke tillatt" }, 405);
  }
  if (path === "/api/log" && request.method === "GET") {
    if (!isOwner) return json({ error: "Bare eierne kan se loggen" }, 403);
    return json({ log: await recentLog(env) });
  }

  if (!githubConfigured(env)) return json({ error: "Koblingen til GitHub er ikke satt opp ennå" }, 503);
  const gh = await github(env);
  if (path === "/api/site" && request.method === "GET") {
    const site = await loadSite(gh, url.searchParams.get("id") ?? "");
    return site ? json(site) : json({ error: "Stedet finnes ikke" }, 404);
  }
  if (path === "/api/proposals" && request.method === "GET") return json({ proposals: await openProposals(gh) });
  if (path === "/api/proposal" && request.method === "POST") {
    const body = await readProposal(request);
    if (body.error) return json({ error: "Ugyldig forespørsel" }, body.error);
    const r = await propose(env, gh, who, body.value, now);
    return json(r.body, r.status);
  }
  if (path === "/api/bulk" && request.method === "POST") {
    const body = await readJson(request);
    if (body.error) return json({ error: "Ugyldig forespørsel" }, body.error);
    const r = await proposeBulk(env, gh, who, body.value, now);
    return json(r.body, r.status);
  }
  return json({ error: "Ukjent adresse" }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (err) {
      console.error(`editor: ${err.message}`);
      return json({ error: "Noe gikk galt. Prøv igjen, eller meld fra til eierne." }, 500);
    }
  },
};
