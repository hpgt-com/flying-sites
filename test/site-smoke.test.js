// Tester for kontrollen etter publisering av siden (scripts/site-smoke.mjs). Kjør med `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { targets, checkTarget } from "../scripts/site-smoke.mjs";

const HEADERS = { "content-security-policy": "default-src 'none'; require-trusted-types-for 'script'", "x-content-type-options": "nosniff", "strict-transport-security": "max-age=31536000" };

function site() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-"));
  fs.writeFileSync(path.join(dir, "index.html"), '<link rel="stylesheet" href="/assets/css/styles.css?v=1"><script src="/assets/js/home.js?v=2"></script><a href="/om/">Om</a>');
  return dir;
}
const at = (dir, url) => targets(dir).find(([u]) => u === url);

test("kontrollerer sidene, 404-siden og skriptene og stilarkene forsiden bruker", () => {
  const urls = targets(site()).map(([u]) => u);
  for (const u of ["/", "/en/", "/finnes-ikke/", "/sw.js", "/assets/css/styles.css?v=1", "/assets/js/home.js?v=2"]) assert.ok(urls.includes(u), u);
});

test("godtar bare det samme innholdet som i bygget, med sikkerhetshodene", async () => {
  const dir = site();
  const html = fs.readFileSync(path.join(dir, "index.html"));
  const check = (body, init) => checkTarget(dir, "https://x", at(dir, "/"), async () => new Response(body, init));
  assert.equal(await check(html, { headers: HEADERS }), null);
  assert.match(await check("gammel side", { headers: HEADERS }), /innholdet er et annet/);
  assert.match(await check(html, { headers: { ...HEADERS, "content-security-policy": "" } }), /content-security-policy/);
  assert.match(await check(html, { status: 500, headers: HEADERS }), /svarte 500/);
  assert.match(await checkTarget(dir, "https://x", at(dir, "/"), async () => { throw new Error("nede"); }), /nede/);
});

test("hver arbeidsflyt som melder utfallet, tar med alle jobbene sine", () => {
  const dir = new URL("../.github/workflows/", import.meta.url);
  for (const file of fs.readdirSync(dir)) {
    const text = fs.readFileSync(new URL(file, dir), "utf8");
    if (!text.includes("uses: $/.github/workflows/report.yml")) continue;
    const jobs = [...text.slice(text.indexOf("\njobs:")).matchAll(/^ {2}([a-z][a-z0-9_-]*):$/gm)].map((m) => m[1]);
    const needs = text.match(/^ {2}alert:\n {4}needs: \[([^\]]+)\]/m)[1].split(", ");
    // Skanningen med ZAP stopper aldri, og testen av app-tokenet kjøres for hånd.
    assert.deepEqual(needs.sort(), jobs.filter((j) => !["alert", "zap", "test-app-token"].includes(j)).sort(), file);
  }
});
