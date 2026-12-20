// Hvem som kan bruke appen (beslutning 0009). Access slipper bare gjennom den som eier e-postadressen, og her avgjøres
// hva personen kan gjøre:
//
// - eier (hemmeligheten EDITOR_OWNERS, kommaseparert): alt, også å legge til og fjerne personer. Kan ikke fjernes i
//   appen. Mangler hemmeligheten, er appen stengt (503), så en åpen Access-regel aldri slipper inn alle.
// - godkjenner (approver): foreslå endringer og nye steder, sette status og «gjennomgått», og foreslå å fjerne steder.
// - redaktør (editor): foreslå endringer og nye steder. Nye steder er alltid kladd, og status og «gjennomgått» beholdes.
//
// regions begrenser en redaktør eller godkjenner til noen regioner (tom: alle). Alt logges i audit_log.

export const ROLES = ["editor", "approver"];
export const ROLE_TITLES = { owner: "Eier", approver: "Godkjenner", editor: "Redaktør" };

export const normalizeEmail = (value) => {
  const e = String(value ?? "").trim().toLowerCase();
  return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(e) && e.length <= 200 ? e : null;
};
export const parseOwners = (value) => [...new Set(String(value ?? "").split(/[,\s]+/).map(normalizeEmail).filter(Boolean))];
export const parseRegions = (value) => [...new Set((Array.isArray(value) ? value : String(value ?? "").split(","))
  .map((r) => String(r).trim()).filter(Boolean).map((r) => r.slice(0, 80)))].slice(0, 20);

// { email, name, role, regions } for den innloggede, { role: null } uten tilgang, eller { error: 503 }.
export async function whoIs(env, email) {
  const owners = parseOwners(env.EDITOR_OWNERS);
  if (!owners.length || !env.DB) return { error: 503 };
  if (!email) return { role: null };
  if (owners.includes(email)) {
    const own = await env.DB.prepare("SELECT name FROM owner_names WHERE email = ?").bind(email).first().catch(() => null);
    return { email, name: own?.name ?? "", role: "owner", regions: [] };
  }
  const row = await env.DB.prepare("SELECT email, name, role, regions FROM people WHERE email = ?").bind(email).first();
  return row ? { email, name: row.name, role: row.role, regions: parseRegions(row.regions) } : { email, role: null };
}

export const canApprove = (who) => who.role === "owner" || who.role === "approver";
// Om personen kan endre et sted i regionen.
export const coversRegion = (who, region) => !who.regions?.length || who.regions.includes(String(region ?? "").trim());

export async function audit(env, actor, action, subject = null, details = null) {
  await env.DB.prepare("INSERT INTO audit_log (actor, action, subject, details) VALUES (?, ?, ?, ?)")
    .bind(String(actor).slice(0, 200), action, subject, details === null ? null : String(details).slice(0, 2000)).run();
}

export async function listPeople(env) {
  const { results } = await env.DB.prepare("SELECT email, name, role, regions, added_at, added_by FROM people ORDER BY name, email").all();
  const names = await env.DB.prepare("SELECT email, name FROM owner_names").all().then((r) => r.results, () => []);
  const nameOf = Object.fromEntries(names.map((r) => [r.email, r.name]));
  return {
    owners: parseOwners(env.EDITOR_OWNERS).map((email) => ({ email, name: nameOf[email] ?? "" })),
    people: results.map((r) => ({ ...r, regions: parseRegions(r.regions) })),
  };
}

// En eier setter sitt eget navn (de andre får navnet av eierne under «Personer»).
export async function saveOwnName(env, owner, input) {
  const name = String(input?.name ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 80);
  if (!name) return { error: "Skriv navnet, som vises i pull requestene" };
  await env.DB.prepare("INSERT INTO owner_names (email, name) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET name = excluded.name")
    .bind(owner.email, name).run();
  await audit(env, owner.email, "Endret eget navn", owner.email, name);
  return { ok: true, name };
}

// Legger til eller endrer en person. Bare for eiere (sjekkes i index.js).
export async function savePerson(env, owner, input) {
  const email = normalizeEmail(input?.email);
  if (!email) return { error: "Skriv en gyldig e-postadresse" };
  if (parseOwners(env.EDITOR_OWNERS).includes(email)) return { error: "Adressen er eier" };
  if (!ROLES.includes(input?.role)) return { error: "Velg redaktør eller godkjenner" };
  const name = String(input?.name ?? "").trim().slice(0, 80);
  if (!name) return { error: "Skriv navnet, som vises i pull requestene" };
  const regions = parseRegions(input?.regions);
  const old = await env.DB.prepare("SELECT role, regions FROM people WHERE email = ?").bind(email).first();
  await env.DB.prepare(`INSERT INTO people (email, name, role, regions, added_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (email) DO UPDATE SET name = excluded.name, role = excluded.role, regions = excluded.regions`)
    .bind(email, name, input.role, regions.join(","), owner.email).run();
  await audit(env, owner.email, old ? "Endret tilgang" : "La til person", email,
    `${name}: ${ROLE_TITLES[input.role]}${regions.length ? ` (${regions.join(", ")})` : " (alle regioner)"}`);
  return { ok: true };
}

export async function removePerson(env, owner, value) {
  const email = normalizeEmail(value);
  if (!email) return { error: "Ukjent adresse" };
  const row = await env.DB.prepare("DELETE FROM people WHERE email = ? RETURNING email").bind(email).first();
  if (!row) return { error: "Adressen har ikke tilgang" };
  await audit(env, owner.email, "Fjernet person", email, email);
  return { ok: true };
}

export async function recentLog(env, limit = 100) {
  const { results } = await env.DB.prepare("SELECT at, actor, action, subject, details FROM audit_log ORDER BY id DESC LIMIT ?").bind(limit).all();
  return results;
}

// Antall forslag fra personen det siste døgnet, for grensen i proposals.js.
export async function proposalsToday(env, email, now = Date.now()) {
  const since = new Date(now - 86400000).toISOString();
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE actor = ? AND action LIKE 'Forslag:%' AND at > ?").bind(email, since).first();
  return row?.n ?? 0;
}
