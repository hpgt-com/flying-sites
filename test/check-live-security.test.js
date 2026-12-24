// De faste sikkerhetskontrollene av tjenestene i drift (scripts/check-live-security.mjs), uten nett.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS, closed, headers, notReflected, runCheck, status } from "../scripts/check-live-security.mjs";

const res = (code, h = {}) => new Response(null, { status: code, headers: h });

test("closed: bare innloggingen til Access, 401 og 403 er stengt", () => {
  assert.equal(closed(res(403)), null);
  assert.equal(closed(res(302, { location: "https://hpgt.cloudflareaccess.com/cdn-cgi/access/login/x" })), null);
  assert.match(closed(res(200)), /200/);
  assert.match(closed(res(302, { location: "https://hpgt.cloudflareaccess.com.example.com/" })), /302/);
});

test("status, headers og notReflected sier hva som er galt", () => {
  assert.equal(status(403, 405)(res(405)), null);
  assert.match(status(403)(res(200)), /svarte 200, ventet 403/);
  const nosniff = headers({ "x-content-type-options": /^nosniff$/ });
  assert.equal(nosniff(res(200, { "x-content-type-options": "nosniff" })), null);
  assert.match(nosniff(res(200)), /x-content-type-options/);
  assert.match(notReflected("https://example.com")(res(403, { "access-control-allow-origin": "https://example.com" })), /example\.com/);
});

test("runCheck følger aldri en videresending, og et nettverksutfall er en feil", async () => {
  const check = ["x", "https://x.example/", { method: "POST" }, [status(200)]];
  let init;
  assert.equal(await runCheck(check, async (_, i) => { init = i; return res(200); }), null);
  assert.equal(init.redirect, "manual");
  assert.match(await runCheck(check, async () => { throw new Error("brudd"); }), /brudd/);
});

test("ingen kontroll sender en gyldig «Meld fra»: enten et fremmed opphav eller feil innholdstype", () => {
  const reports = CHECKS.filter(([, url, init]) => url.endsWith("/v1/report") && init.method === "POST");
  assert.ok(reports.length);
  for (const [name, , init] of reports) {
    assert.ok(init.headers.origin !== "https://flysteder.hpgt.com" || init.headers["content-type"] !== "application/json", name);
  }
});
