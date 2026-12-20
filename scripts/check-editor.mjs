// Sjekk av redigeringsappen (workers/editor/public) i Chromium (Playwright), uten nett: sidene serveres herfra med CSP-en
// fra _headers (også Trusted Types), og /api/* og kartflisene besvares av skriptet. Et sted åpnes fra filene i repoet,
// en godkjenner legger til en vindretning og en fare og sender, og forslaget skal bare endre det som ble endret. Også
// menyen, merkingen av endringer, varselet om startretninger som mangler i vindrosen, spørsmålet før man går fra endringer
// og opplasting av bilder.
// Til slutt axe-core. Kjøres etter `node scripts/build-editor.mjs`.
//
//   npm run check:editor
//   CHROMIUM_PATH: en Chromium som alt er installert (ellers den fra `npx playwright install chromium`).

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import sharp from "sharp";
import { loadSite, changedKeys } from "../workers/editor/src/proposals.js";
import { parseSiteFile } from "../lib/site-yaml.js";

const ROOT = "workers/editor/public";
const ID = "sollifjellet";
if (!fs.existsSync(`${ROOT}/sites.json`)) {
  console.error("Kjør `node scripts/build-editor.mjs` først.");
  process.exit(1);
}
const siteIndex = JSON.parse(fs.readFileSync(`${ROOT}/sites.json`, "utf8"));
const csp = fs.readFileSync(`${ROOT}/_headers`, "utf8").match(/Content-Security-Policy: (.*)/)[1];
const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6XhJqQAAAAASUVORK5CYII=", "base64");

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://x").pathname;
  const file = path.join(ROOT, path.normalize(pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-security-policy": csp });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

// GitHub-stand-in: filene i repoet som «main».
const fromRepo = async (method, p) => {
  const file = decodeURIComponent(p.replace("/contents/", "").replace("?ref=main", ""));
  if (!fs.existsSync(file)) return null;
  if (fs.statSync(file).isDirectory()) return fs.readdirSync(file).map((f) => ({ type: "file", path: `${file}/${f}`, sha: `sha-${file}/${f}` }));
  return { type: "file", sha: `sha-${file}`, content: fs.readFileSync(file).toString("base64") };
};
const site = await loadSite(fromRepo, ID);
const before = parseSiteFile(fs.readFileSync(`src/sites/${ID}/index.md`, "utf8")).data;

const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log(`${ok ? "✓" : "✗"} ${what}`); };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function run({ bypassCSP }) {
  const context = await browser.newContext({ bypassCSP, viewport: { width: 1100, height: 900 } });
  const page = await context.newPage();
  const errors = [], sent = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === origin && u.pathname === "/api/me") return route.fulfill({ json: { email: "god@example.org", name: "Kari", role: "approver", regions: [], github: true } });
    if (u.origin === origin && u.pathname === "/api/proposals") return route.fulfill({ json: { proposals: [] } });
    if (u.origin === origin && u.pathname === "/api/site") return route.fulfill({ json: site });
    if (u.origin === origin && u.pathname === "/api/bulk") {
      sent.push(JSON.parse(route.request().postData()));
      return route.fulfill({ json: { ok: true, url: "https://github.com/hpgt-com/flying-sites/pull/2", number: 2, count: 2 } });
    }
    if (u.origin === origin && u.pathname === "/api/proposal") {
      const type = route.request().headers()["content-type"] ?? "";
      if (!type.startsWith("multipart/")) sent.push(JSON.parse(route.request().postData()));
      else {
        // Med bilder: JSON i «proposal» og bildene som filer.
        const form = await new Request("http://x/", { method: "POST", headers: { "content-type": type }, body: route.request().postDataBuffer() }).formData();
        const p = JSON.parse(form.get("proposal"));
        for (const img of p.images) img.bytes = Buffer.from(await form.get(img.file).arrayBuffer());
        sent.push(p);
      }
      return route.fulfill({ json: { ok: true, url: "https://github.com/hpgt-com/flying-sites/pull/1", number: 1 } });
    }
    if (u.origin === origin) return route.continue();
    if (u.host === "cache.kartverket.no" || u.host === "raw.githubusercontent.com") return route.fulfill({ contentType: "image/png", body: PNG });
    return route.abort();
  });
  await page.goto(`${origin}/`);
  await page.waitForSelector(".sites li");
  await page.click(`a[href="#/sted/${ID}"]`);
  await page.waitForSelector(".section-nav [data-to]");
  return { page, errors, sent, context };
}

// Med CSP og Trusted Types slik de er i drift.
{
  const { page, errors, sent, context } = await run({ bypassCSP: false });
  check(await page.locator(".pin").count() === 1 + (before.landings?.length ?? 0) + (before.parking?.length ?? 0), "kartet viser start, landinger og parkering");
  check(await page.locator(".section-nav [data-to]").count() === 8 && !(await page.locator(".card--changed").count()) && await page.locator(".sendbar button").isDisabled(),
    "menyen finnes, og ingenting er merket som endret før noe er endret");
  await page.locator(".rose svg path").nth(6).click(); // vest: ingen → hovedretning
  await page.waitForTimeout(100);
  check(await page.locator("#topp.card--changed").count() === 1 && /Endret: Toppen/.test(await page.locator(".sendbar__text").innerText()),
    "toppen (med vindrosen) merkes som endret, og linjen nederst sier det");
  check(await page.locator(".section-nav a.is-changed[data-to=topp]").count() === 1, "menyen merker delen som er endret");
  await page.locator(".section-nav [data-to=adkomst]").click();
  await page.waitForTimeout(200);
  check(await page.locator(".section-nav [data-to=adkomst][aria-current=true]").count() === 1 && (await page.locator("#adkomst").boundingBox()).y < 200,
    "menyen hopper til delen og viser at man er der");
  // Forhåndsvisningen: stedssiden med nettstedets stilark.
  if ((await page.locator(".preview-toggle").getAttribute("aria-pressed")) !== "true") await page.locator(".preview-toggle").click();
  const pv = { shown: await page.locator(".preview").isVisible(), name: await page.locator(".preview h1").innerText(), primary: await page.locator(".preview .rose .sector--primary").count() };
  check(pv.shown && pv.name === before.name && pv.primary === (before.wind_directions?.primary?.length ?? 0) + 1,
    `forhåndsvisningen viser stedssiden, med vest som ny hovedretning i rosen (${JSON.stringify(pv)})`);
  await page.locator(".preview-toggle").click();
  check(!(await page.locator(".preview").isVisible()), "forhåndsvisningen kan slås av");
  await page.locator(".section-nav [data-to=start]").click();
  await page.locator("#start .item .item__toggle").first().click();
  // En start som passer for en retning vindrosen ikke har: varselet, og knappen legger den til som mulig.
  const NAMES = { N: "N", NE: "NØ", E: "Ø", SE: "SØ", S: "S", SW: "SV", W: "V", NW: "NV" };
  const inRose = [...(before.wind_directions?.primary ?? []), ...(before.wind_directions?.possible ?? []), "W"];
  const fresh = Object.keys(NAMES).find((d) => !inRose.includes(d) && !(before.launches?.[0]?.directions ?? []).includes(d));
  const chip = page.locator("#start .item").first().locator(".chip", { hasText: new RegExp(`^${NAMES[fresh]}$`) });
  await chip.click();
  await page.waitForTimeout(100);
  const warning = page.locator("#start .status--info:not([hidden])");
  const warned = (await warning.count()) === 1 && (await warning.innerText()).includes(NAMES[fresh]);
  if (warned) await warning.locator("button").click();
  check(warned && (await page.locator("#start .status--info[hidden]").count()) === 1, `en startretning som mangler i vindrosen (${NAMES[fresh]}), varsles og kan legges til`);
  await chip.click(); // av igjen; retningen står nå som mulig i rosen
  // Endringene lagres i nettleseren: gå fra stedet og tilbake, og de er der fortsatt.
  let asked = false;
  page.once("dialog", (d) => { asked = true; d.dismiss(); });
  await page.click(".top__nav a[href='#/']");
  await page.waitForSelector(".sites li");
  await page.click(`a[href="#/sted/${ID}"]`);
  await page.waitForSelector(".section-nav [data-to]");
  await page.waitForTimeout(200);
  check(!asked && await page.locator(".draft-note").count() === 1 && await page.locator(".section-nav a.is-changed[data-to=topp]").count() === 1,
    "endringene som ikke er sendt, lagres i nettleseren og hentes fram når man åpner stedet igjen");
  await page.locator(".section-nav [data-to=farer]").click();
  await page.click("text=Legg til fare");
  const hazard = page.locator("#farer .item").last();
  await hazard.locator("input").first().fill("Ny kraftlinje");
  await hazard.locator("textarea").first().fill("Over landingen.");
  await page.locator(".section-nav [data-to=send]").click();
  check(/Toppen/.test(await page.locator(".review").innerText()) && /Før du starter/.test(await page.locator(".review").innerText()), "gjennomgangen viser delene som er endret");
  check(/^Endret toppen, før du starter: $/.test(await page.locator("label:has-text('Hva endrer du, og hvorfor?') textarea").inputValue()), "oppsummeringen er fylt inn med delene som er endret");
  await page.locator("label:has-text('Hva endrer du, og hvorfor?') textarea").fill("Vest er også mulig, og en ny kraftlinje.");
  check(!/(^|\n)null(\n|$)/.test(await page.locator("main").innerText()), "ingen «null» på siden");
  await page.click("text=Send til gjennomgang");
  await page.waitForSelector("#send .status--ok", { timeout: 10000 });
  const p = sent[0];
  check(p?.action === "edit" && p.base.nb === site.base.nb, "forslaget sendes som en endring med base fra main");
  check(JSON.stringify(changedKeys(before, p?.nb.data)) === JSON.stringify(["wind_directions", "hazards"]), `bare vindretningene og farene er endret (${changedKeys(before, p?.nb.data).join(", ")})`);
  check(p?.nb.data.wind_directions.possible.includes(fresh), `${NAMES[fresh]} er lagt til som mulig i vindrosen`);
  // Merkingen nullstilles i neste skjermoppdatering, så det ventes på den (tregere maskiner i CI).
  const cleared = await page.waitForFunction(() => !document.querySelector(".card--changed"), null, { timeout: 5000 }).then(() => true, () => false);
  check(cleared, "etter sending er ingenting merket som endret");
  check(p?.nb.data.wind_directions.primary.includes("W"), "vest er lagt til som hovedretning");
  check(JSON.stringify(p?.nb.data.reviewed) === JSON.stringify(before.reviewed), "«gjennomgått» er ikke endret når godkjenneren ikke rørte den");
  check(errors.length === 0, `ingen feil i konsollen${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await context.close();
}

// Et nytt sted: klikk i kartet, og kommunen, regionen og høydene hentes fra Kartverket (her svarer testen for Kartverket).
{
  const { page, errors, context } = await run({ bypassCSP: false });
  await page.route("https://ws.geonorge.no/**", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.includes("kommuneinfo")) return route.fulfill({ json: { kommunenavn: "Kvæfjord", kommunenummer: "5510" } });
    return route.fulfill({ json: { punkter: [{ z: 412.4 }] } });
  });
  await page.click(".top__nav a[href='#/nytt']");
  await page.waitForSelector("#start .map");
  await page.locator(".section-nav [data-to=start]").click();
  const box = await page.locator("#start .map").boundingBox();
  await page.mouse.click(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20);
  await page.waitForTimeout(800);
  const facts = await page.locator("#topp .auto").innerText();
  check(/Kvæfjord kommune/.test(facts) && /start 412 moh\./.test(facts) && /Harstad og Kvæfjord \(fra kommunen\)/.test(facts) && !(await page.locator("#topp label:has-text('Kommune')").count()),
    `et nytt sted får kommunen, regionen og høyden fra kartet, uten felt for dem (${facts.replace(/\s+/g, " ")})`);
  check(errors.length === 0, `ingen feil i konsollen for et nytt sted${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await context.close();
}

// Bilder: et stort bilde skaleres ned i nettleseren og sendes med forslaget, med type, retning, fotograf og lisens.
{
  const { page, errors, sent, context } = await run({ bypassCSP: false });
  await page.locator(".section-nav [data-to=bilder]").click();
  check(await page.locator("#bilder .thumbs li").count() === site.images.length, `bildene som ligger på main, vises (${site.images.length})`);
  const big = await sharp({ create: { width: 3200, height: 2400, channels: 3, background: "#5a8" } }).jpeg().toBuffer();
  await page.locator("#bilder input[type=file]").setInputFiles({ name: "DSC0001.jpg", mimeType: "image/jpeg", buffer: big });
  await page.waitForSelector("#bilder .upload");
  check(/2560 × 1920 px/.test(await page.locator("#bilder .upload").innerText()) && await page.locator("#bilder.card--changed").count() === 1,
    "et stort bilde skaleres ned til 2560 px, og «Bilder» merkes som endret");
  await page.locator("#bilder .upload select").first().selectOption("takeoff");
  await page.locator("#bilder .upload select").nth(1).selectOption("NW");
  await page.locator("#bilder .upload-license input").check();
  await page.locator(".section-nav [data-to=send]").click();
  await page.locator("label:has-text('Hva endrer du, og hvorfor?') textarea").fill("Nytt bilde av starten mot nordvest.");
  await page.click("text=Send til gjennomgang");
  await page.waitForSelector("#send .status--ok", { timeout: 10000 });
  const img = sent.at(-1)?.images?.[0];
  const meta = img?.bytes ? await sharp(img.bytes).metadata() : {};
  check(img && img.kind === "takeoff" && img.direction === "NW" && img.photographer === "Kari" && sent.at(-1).images_license === true
    && meta.format === "jpeg" && meta.width === 2560 && changedKeys(before, sent.at(-1).nb.data).length === 0,
    "bildet sendes som JPEG med type, retning, fotograf og lisens, uten andre endringer");
  check(await page.locator("#bilder .upload").count() === 0, "bildene er tatt ut av skjemaet etter sending");
  check(errors.length === 0, `ingen feil i konsollen for bilder${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await context.close();
}

// Flere steder: velg to, sett nivå og legg til en kategori, og bare de feltene sendes, med verdiene tabellen viste.
{
  const { page, errors, sent, context } = await run({ bypassCSP: false });
  await page.click(".top__nav a[href='#/flere']");
  await page.waitForSelector(".bulk__table tbody tr[data-id]");
  const ids = await page.locator(".bulk__table tbody tr[data-id]").evaluateAll((rs) => rs.slice(0, 2).map((r) => r.dataset.id));
  for (const id of ids) await page.locator(`tr[data-id="${id}"] .bulk__pick input`).check();
  await page.selectOption("select[aria-label='Sett nivå']", "PP3");
  await page.selectOption("select[aria-label='Legg til kategori']", "SPG");
  await page.click("text=Bruk på valgte");
  check((await page.locator(".bulk__review li").count()) === 2 && /Endret på 2 steder/.test(await page.locator(".sendbar__text").innerText()),
    "«Sett for valgte» endrer de to valgte stedene og viser dem i listen og nederst");
  await page.locator("#bulk-send .actions button").click();
  await page.waitForSelector("#bulk-send .status--ok");
  const b = sent.at(-1);
  const rows = Object.fromEntries(siteIndex.sites.map((x) => [x.id, x]));
  check(b && b.changes.length === 2 && b.changes.every((c) => c.set.level === "PP3" && c.set.categories.includes("SPG")
    && c.expect.level === rows[c.id].level && JSON.stringify(c.expect.categories) === JSON.stringify(rows[c.id].categories)
    && Object.keys(c.set).every((k) => ["level", "categories"].includes(k))) && /Endret nivå og kategorier på 2 steder/.test(b.summary),
    "forslaget for flere steder sender bare nivå og kategorier, med verdiene som sto i tabellen");
  check(errors.length === 0, `ingen feil i konsollen for flere steder${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await context.close();
}

// axe-core, sprøytet inn utenfra (derfor uten CSP).
{
  const { page, context } = await run({ bypassCSP: true });
  await page.evaluate(axeSource);
  // Den første oppføringen i hver liste er åpen, og forhåndsvisningen er slått på.
  for (const sid of await page.locator(".section-nav [data-to]").evaluateAll((bs) => bs.map((b) => b.dataset.to))) {
    const toggle = page.locator(`#${sid} .item__toggle[aria-expanded=false]`).first();
    if (await toggle.count()) await toggle.click();
  }
  if ((await page.locator(".preview-toggle").getAttribute("aria-pressed")) !== "true") await page.locator(".preview-toggle").click();
  await page.waitForTimeout(300);
  const found = new Set();
  const { violations } = await page.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }));
  for (const v of violations) found.add(`${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
  check(found.size === 0, `ingen brudd fra axe, med forhåndsvisningen${found.size ? `: ${[...found].join(", ")}` : ""}`);
  await page.click(".top__nav a[href='#/flere']");
  await page.waitForSelector(".bulk__table tbody tr[data-id]");
  await page.locator(".bulk__table tbody .bulk__pick input").first().check();
  await page.selectOption("select[aria-label='Sett nivå']", "PP3");
  await page.click("text=Bruk på valgte");
  const bulkFound = new Set();
  const bulkAxe = await page.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }));
  for (const v of bulkAxe.violations) bulkFound.add(`${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
  check(bulkFound.size === 0, `ingen brudd fra axe på «Endre flere steder»${bulkFound.size ? `: ${[...bulkFound].join(", ")}` : ""}`);
  await context.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} sjekk(er) feilet.`);
  process.exit(1);
}
console.log("\nRedigeringsappen virker.");
