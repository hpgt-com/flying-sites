// Etter at siden er publisert til Cloudflare (.github/workflows/deploy.yml): flysteder.hpgt.com må servere nettopp
// bygget som ble lastet opp, med sikkerhetshodene. Kontrollerer noen sider som dekker malene, 404-siden, service
// workeren, security.txt og alle skript og stilark forsiden bruker, byte for byte mot mappen som ble publisert.
// Prøver igjen i MAX_WAIT_MS, siden det tar litt tid før Cloudflare serverer den nye versjonen overalt. Avslutter med 1
// når noe fortsatt er galt, og arbeidsflyten ruller da tilbake. Uten npm-pakker.
//
//   node scripts/site-smoke.mjs <mappe> [grunnadresse]

import fs from "node:fs";
import path from "node:path";
import { extractLinks } from "../lib/link-check.js";
import { headers, status } from "./check-live-security.mjs";

export const MAX_WAIT_MS = 3 * 60000;
const POLL_MS = 10000;

const PAGES = ["index.html", "en/index.html", "flysteder/sollifjellet/index.html", "vaer/index.html", "om/index.html"];
const FILES = ["sw.js", "sitemap.xml", ".well-known/security.txt"];

const securityHeaders = headers({
  "content-security-policy": /require-trusted-types-for 'script'/,
  "x-content-type-options": /^nosniff$/,
  "strict-transport-security": /max-age=\d{7,}/,
});

// Det som skal kontrolleres: [adresse, fil i bygget, kontroller av svaret].
export function targets(dir) {
  const assets = extractLinks(fs.readFileSync(path.join(dir, "index.html"), "utf8")).filter((l) => /^\/assets\/[^?]+\.(js|css)(\?|$)/.test(l));
  if (!assets.length) throw new Error("fant ingen skript eller stilark i forsiden");
  return [
    ...PAGES.map((f) => [`/${f.replace(/index\.html$/, "")}`, f, [status(200), securityHeaders]]),
    ["/finnes-ikke/", "404.html", [status(404), securityHeaders]],
    ...FILES.map((f) => [`/${f}`, f, [status(200)]]),
    ...[...new Set(assets)].map((l) => [l, l.slice(1).split("?")[0], [status(200), headers({ "content-type": /\/(javascript|css)/ })]]),
  ];
}

// null når svaret er som det skal, ellers hva som er galt.
export async function checkTarget(dir, base, [url, file, tests], fetchFn = fetch) {
  try {
    const res = await fetchFn(base + url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15000) });
    const body = Buffer.from(await res.arrayBuffer());
    const problems = tests.map((t) => t(res)).filter(Boolean);
    if (!body.equals(fs.readFileSync(path.join(dir, file)))) problems.push("innholdet er et annet enn i bygget");
    return problems.length ? `${url}: ${problems.join("; ")}` : null;
  } catch (err) {
    return `${url}: ${err.cause?.message ?? err.message}`;
  }
}

async function main([dir, base = "https://flysteder.hpgt.com"]) {
  if (!dir) throw new Error("bruk: node scripts/site-smoke.mjs <mappe> [adresse]");
  const all = targets(dir);
  const start = Date.now();
  let left = all;
  for (;;) {
    const problems = await Promise.all(left.map((t) => checkTarget(dir, base, t)));
    left = left.filter((_, i) => problems[i]);
    if (!left.length) break;
    console.log(`${new Date().toISOString()} ${problems.filter(Boolean).join("\n  ")}`);
    if (Date.now() - start > MAX_WAIT_MS) throw new Error(`${left.length} av ${all.length} adresser er fortsatt ikke som i bygget`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  console.log(`${base} serverer det nye bygget: ${all.length} adresser er kontrollert.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((err) => { console.error(`::error::${err.message}`); process.exit(1); });
}
