// Hva sidene gjør i en nettleser, sjekket på det bygde nettstedet i Chromium (Playwright). Kjøres etter bygging:
//
//   npm run build && npm run check:behaviour
//
// Hvert scenario er noe som har gått i stykker før, eller som betyr mest når det gjør det: værstasjonene og pilotene
// på kartet blir der Leaflet setter dem når kartet zoomes (de gled bort på mobil, 19.10.2026), laget «Piloter i lufta»
// tegner pilotene, sidene virker når datatjenesten er nede, «Meld fra» sjekker og sender skjemaet, og en flystedsside
// som er åpnet før, virker uten nett. Datatjenesten og Turnstile besvares her (test/fixtures/), og alle andre
// forespørsler til andre verter blokkeres, så sjekken trenger ikke nett og gir samme resultat hver gang.
// CHROMIUM_PATH: en Chromium som alt er installert (ellers den fra `npx playwright install chromium`).

import fs from "node:fs";
import { chromium, devices } from "playwright";
import { firstView } from "../lib/home-map.js";
import { readSites } from "../lib/site-files.js";
import siteData from "../src/_data/site.js";
import { serveSite } from "./site-server.mjs";

const DATA = "https://data.hpgt.com";
// Startene i hjemmeregionen, som kartet på forsiden åpner over.
const HOME_POINTS = readSites().filter((s) => s.data.region === siteData.homeRegion).map((s) => s.data.launch);
// Et bilde på 1 × 1 piksel.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const MOBILE = { ...devices["Pixel 7"], colorScheme: "light" };

// Stasjonene slik datatjenesten ga dem, flyttet til nå så ingen er for gamle til å vises.
function stationsNow(now = Date.now()) {
  const d = JSON.parse(fs.readFileSync("test/fixtures/stations.json", "utf8"));
  const newest = Math.max(...d.items.map((i) => Date.parse(i.time ?? 0)));
  const shift = (t) => new Date(Date.parse(t) + now - 60000 - newest).toISOString();
  for (const i of d.items) {
    if (i.time) i.time = shift(i.time);
    for (const r of i.history) r[0] = shift(r[0]);
  }
  return { ...d, fetched: new Date(now).toISOString() };
}

// Tre paraglidere over Heia, med de nyeste posisjonene nå.
function liveNow() {
  const at = (s) => new Date(Date.now() - s * 1000).toISOString();
  const items = [1, 2, 3].map((n) => ({
    id: `dd000${n}`, name: n === 3 ? null : `Pilot ${n}`, lat: 68.759 + n * 0.004, lon: 16.51 + n * 0.006, alt: 700 + n * 80,
    track: 90 * n, speed: 9.5, climb: n - 1.5, type: 7, time: at(5 * n),
    trail: [[68.755 + n * 0.004, 16.5 + n * 0.006, 0.5], [68.757 + n * 0.004, 16.505 + n * 0.006, 1.2], [68.759 + n * 0.004, 16.51 + n * 0.006, n - 1.5]],
  }));
  return { dataset: "live", source: "Open Glider Network", license: "ODbL, Open Glider Network", fetched: at(0), items };
}

// Et prognosenett (/v1/grid.json, /v1/grid-wide.json) over hjemmeregionen fra inneværende time, i 30 timer: land
// med termikk inne i landet, sjø i vest, vind fra sørvest som øker mot nord, regn i ett hjørne.
// Flyloggen: en talt tur fra Heia med fem posisjoner, og en bil fra før 27.10.2026 beholdt som ikke talt,
// som siden utelater.
function flightLogNow() {
  const start = Date.now() - 3 * 3600000;
  const t = (m) => new Date(start + m * 60000).toISOString();
  const heia = [[t(0), 68.7589, 16.5103, 480, 8, 1.2], [t(2), 68.7620, 16.5050, 700, 9, 1.5], [t(4), 68.7680, 16.4980, 950, 10, 0.8], [t(6), 68.7720, 16.4900, 900, 11, -0.5], [t(8), 68.7760, 16.4830, 640, 9, -1.2]];
  const car = [[t(60), 68.5600, 17.5000, 60, 14, 0], [t(62), 68.5750, 17.4700, 55, 20, 0]];
  // To til fra Heia samtidig, så dagen har tre turer å bla mellom, og én alene for lenge siden.
  const shift = (pts, dm, dlon, dalt) => pts.map((p) => [new Date(Date.parse(p[0]) + dm * 60000).toISOString(), p[1], p[2] + dlon, p[3] + dalt, p[4], p[5]]);
  const old = shift(heia, -200 * 1440, 0, 0);
  return { dataset: "flight-log", source: "OGN", license: "ODbL", fetched: new Date().toISOString(), flights: [
    { id: "a1b2c3d4e5f6", day: t(5).slice(0, 10), site: "heia", start: t(5), end: t(13), minutes: 9, maxAlt: 1010, maxDist: 2.5, maxSpeed: 12, counted: true, points: shift(heia, 5, 0.004, 60) },
    { id: "b2c3d4e5f6a7", day: t(3).slice(0, 10), site: "heia", start: t(3), end: t(11), minutes: 9, maxAlt: 900, maxDist: 2.0, maxSpeed: 10, counted: true, points: shift(heia, 3, -0.004, -50) },
    { id: "f1e2d3c4b5a6", day: t(0).slice(0, 10), site: "heia", start: t(0), end: t(8), minutes: 10, maxAlt: 950, maxDist: 2.3, maxSpeed: 11, counted: true, points: heia },
    { id: "0a1b2c3d4e5f", day: t(60).slice(0, 10), site: "haugfjellet", start: t(60), end: t(62), minutes: 4, maxAlt: 60, maxDist: 2.1, maxSpeed: 20, counted: false, points: car },
    { id: "c3d4e5f6a7b8", day: old[0][0].slice(0, 10), site: "heia", start: old[0][0], end: old[4][0], minutes: 10, maxAlt: 950, maxDist: 2.3, maxSpeed: 11, counted: true, points: old },
  ] };
}
// Summene for turene: tre turer fra Heia, én av dem i dag, så flystedssiden viser boksen med turer.
function flightsNow() {
  const today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7);
  return { dataset: "flights", source: "OGN", license: "ODbL", fetched: new Date().toISOString(), since: "2026-08-01", sites: {
    heia: { flights: 3, days: 2, pilots: 2, minutes: 60, maxDist: 2.3, maxAlt: 950, last: today, months: { [month]: { flights: 3, days: 2, pilots: 2, minutes: 60 } }, recent: { [today]: { flights: 1, minutes: 10 } } },
  } };
}
function gridNow(name) {
  const wide = name === "grid-wide", dLat = wide ? 0.2 : 0.1, dLon = wide ? 0.5 : 0.25;
  const lat0 = wide ? 67.8 : 68.4, lon0 = wide ? 14 : 15.5, rows = 9, cols = 9;
  const hour0 = Math.floor(Date.now() / 3600000) * 3600;
  const times = Array.from({ length: 30 }, (_, k) => hour0 + k * 3600);
  const n = rows * cols, elev = [], values = { T: [], Td: [], ws: [], wd: [], ws9: [], wd9: [], blh: [], cl: [], pr: [], sw: [] };
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    elev.push(c < 2 ? 0 : 100 + c * 60);
    const each = (f) => times.map((t, k) => f(k));
    values.T.push(each((k) => 10 + c * 0.5 - (k % 24 > 12 ? 4 : 0)));
    values.Td.push(each(() => 4));
    values.ws.push(each(() => 2 + r * 0.6));
    values.wd.push(each(() => 225));
    values.ws9.push(each(() => 4 + r * 1.5));
    values.wd9.push(each(() => 240));
    values.blh.push(each(() => 400 + c * 150));
    values.cl.push(each(() => (r === 0 && c < 3 ? 90 : 10)));
    values.pr.push(each(() => (r > 6 && c > 6 ? 1.4 : 0)));
    values.sw.push(each(() => 550));
  }
  return { dataset: name, source: "Open-Meteo", license: "CC BY 4.0, Open-Meteo", fetched: new Date().toISOString(), lat0, lon0, dLat, dLon, rows, cols, times, elev, values };
}

// Varselet fra MET slik datatjenesten gir det, fra inneværende time, så forsiden har en tidslinje også når den er
// bygd uten (sjekken av PR-er hopper over den): svak sørvest på Heia, uten vindkast i stegene på 6 timer.
function forecastNow(at = Date.now(), dir = 225) {
  const hour0 = Math.floor(at / 3600000) * 3600000;
  // Hver time i 57 timer, så hver 6. time opp til fem døgn, slik MET gir det (lib/weather/met.js).
  const ms = Array.from({ length: 57 }, (_, k) => hour0 + k * 3600000);
  const six = Math.ceil((ms.at(-1) + 3600000) / 21600000) * 21600000;
  for (let t = six; t < hour0 + 120 * 3600000; t += 21600000) ms.push(t);
  const times = ms.map((t) => new Date(t).toISOString().replace(".000", ""));
  const now = new Date(at).toISOString();
  return { dataset: "forecast", license: "CC BY 4.0, MET Norway", product: "locationforecast", fetched: now, updated: now, source: "MET Norway",
    times, sites: { heia: times.map((t, k) => [dir, 3, k < 57 ? 5 : null, 0]) }, past: {} };
}

// Vinden over Heia fra kl. 21 norsk vintertid i 24 timer, med termikk og skybase midt i høydene der tallene står.
function windgramNow(at) {
  const times = Array.from({ length: 24 }, (_, k) => at + k * 3600000), heights = [475, 500, 750, 1000, 1250, 1500, 1750, 2000, 2250, 2500];
  const each = (v) => times.map(() => v);
  return { dataset: "windgram", source: "Open-Meteo", fetched: new Date(at).toISOString(), sites: { heia: { times, heights, launch: 475, elevation: 450,
    cells: each(heights.map(() => [45, 4])), blh: each(1600), cloudBase: each(1250), rain: each(0), clouds: each([10, 0, 0]), sun: each(100), gust: each(6) } } };
}

// Svarene utenfra: datatjenesten (stasjoner og piloter fra fixtures, resten som «ingen data ennå», så sidene bruker
// det som er bygd inn, eller alt 503 når den er nede), Turnstile som en erstatning som godkjenner med en gang, og ikke noe mer.
async function answer(context, origin, { down = false, reports = [], forecast = false, windgram = null, now } = {}) {
  await context.route("**/*", async (route) => {
    const req = route.request();
    // Sammenlignes etter opphav, ikke som tekst: «https://data.hpgt.com.example» er en annen vert.
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.origin === DATA && url.pathname === "/v1/report") {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST" } });
      reports.push(JSON.parse(req.postData() ?? "{}"));
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true, issue: 200, url: "https://github.com/hpgt-com/flying-sites/issues/200" }) });
    }
    if (url.origin === DATA) {
      const path = url.pathname;
      const body = down ? null : path === "/v1/stations.json" ? stationsNow(now) : path === "/v1/live.json" ? liveNow()
        : path === "/v1/forecast.json" && forecast ? (forecast === true ? forecastNow() : forecast) : path === "/v1/windgram.json" ? windgram : path === "/v1/grid.json" ? gridNow("grid") : path === "/v1/grid-wide.json" ? gridNow("grid-wide")
        : path === "/v1/flight-log.json" ? flightLogNow() : path === "/v1/flights.json" ? flightsNow() : null;
      return route.fulfill({ status: body ? 200 : 503, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body ?? { error: "no data yet" }) });
    }
    if (url.origin === "https://challenges.cloudflare.com" && url.pathname.startsWith("/turnstile/")) {
      return route.fulfill({ contentType: "text/javascript", body: "window.turnstile = { render: function (el, o) { setTimeout(function () { o.callback('test-token'); }, 10); return 'w1'; }, reset: function () {} };" });
    }
    return route.abort();
  });
}

// Feil som kastes på siden. Mislykket lasting fra blokkerte verter og 503-svarene er ventet og telles ikke.
function watchErrors(page, errors) {
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
}

// Hver markør på kartet der Leaflet har satt den: boksen på skjermen i posisjonen i transform (pluss margen til
// ikonets ankerpunkt), innenfor én piksel. Gir markørene som ikke er det.
function misplaced(page) {
  return page.evaluate(() => [...document.querySelectorAll(".leaflet-marker-pane > .leaflet-marker-icon")].flatMap((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return [];
    const m = new DOMMatrixReadOnly(cs.transform === "none" ? undefined : cs.transform);
    const pane = el.parentElement.getBoundingClientRect(), box = el.getBoundingClientRect();
    const dx = box.left - (pane.left + m.m41 + parseFloat(cs.marginLeft || 0));
    const dy = box.top - (pane.top + m.m42 + parseFloat(cs.marginTop || 0));
    return Math.abs(dx) > 1 || Math.abs(dy) > 1 ? [`${el.className.split(" ").find((c) => c.endsWith("-marker")) ?? "marker"} ${cs.position} (${Math.round(dx)}, ${Math.round(dy)})`] : [];
  }));
}

// Avkrysningsboksen for et lag i lagvelgeren på kartet, etter hele teksten («Prognose: termikk» er ikke
// «Prognose: termikktopp …»).
function layerBox(page, label) {
  return page.locator(".leaflet-control-layers-overlays label").filter({ has: page.getByText(label, { exact: true }) }).locator("input");
}
// Slår på et lag, hvis det er av.
async function layerOn(page, label) {
  const box = layerBox(page, label);
  if (!(await box.isChecked())) await box.evaluate((el) => el.click());
}

async function zoom(page, dir) {
  await page.locator(dir > 0 ? ".leaflet-control-zoom-in" : ".leaflet-control-zoom-out").first().click();
  await page.waitForTimeout(700);
}

// 15. desember kl. 21 norsk tid, den neste som kommer, så varselet fra bygget aldri er nyere enn det her: natt i Harstad.
function darkEvening() {
  const year = new Date().getUTCFullYear(), at = Date.UTC(year, 11, 15, 20);
  return at > Date.now() ? at : Date.UTC(year + 1, 11, 15, 20);
}

const scenarios = {
  async "Forsiden på mobil: det første kartbildet fra bygget ligger der flisene kommer, og er borte når de er lastet"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin, { forecast: true });
    // Flisene kommer først når de slippes fram, som på et tregt nett.
    let release;
    const slow = new Promise((resolve) => { release = resolve; });
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const wanted = [];
    await context.route("https://cache.kartverket.no/**", async (route) => {
      wanted.push(route.request().url());
      await slow;
      await route.fulfill({ contentType: "image/png", body: png }).catch(() => {});
    });
    const page = await context.newPage();
    const errors = [], problems = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
    await page.locator("#home-map .leaflet-tile").first().waitFor({ state: "attached", timeout: 15000 });
    const first = await page.evaluate(async () => {
      const img = document.querySelector(".first-map img");
      if (!img) return null;
      await img.decode().catch(() => {});
      const box = img.getBoundingClientRect(), map = document.getElementById("home-map").getBoundingClientRect();
      // Flisen og pikselen i den midt i kartet, fra Leaflets egne fliser.
      const x = map.left + map.width / 2, y = map.top + map.height / 2;
      const tile = [...document.querySelectorAll("#home-map .leaflet-tile")].find((t) => { const b = t.getBoundingClientRect(); return b.left <= x && b.right > x && b.top <= y && b.bottom > y; });
      const b = tile.getBoundingClientRect(), m = tile.src.match(/webmercator\/(\d+)\/(\d+)\/(\d+)/);
      return { loaded: img.naturalWidth > 0, dx: box.left + box.width / 2 - x, dy: box.top + box.height / 2 - y, zoom: Number(m[1]),
        shown: Number(document.querySelector(".first-map").dataset.zoom), covers: box.left <= map.left && box.right >= map.right,
        x: Number(m[3]) * 256 + x - b.left, y: Number(m[2]) * 256 + y - b.top };
    });
    if (!first) problems.push("ikke noe kartbilde mens flisene lastes");
    else {
      if (!first.loaded) problems.push("kartbildet ble ikke lastet");
      if (!first.covers) problems.push("kartbildet dekker ikke bredden");
      if (Math.abs(first.dx) > 1 || Math.abs(first.dy) > 1) problems.push(`kartbildet ligger ikke midt i kartet (${first.dx}, ${first.dy})`);
      const view = firstView(HOME_POINTS);
      if (first.zoom !== view.zoom || first.shown !== view.zoom) problems.push(`kartet er på zoom ${first.zoom}, bildet på ${first.shown}`);
      if (Math.abs(first.x - view.x) > 1.5 || Math.abs(first.y - view.y) > 1.5) problems.push(`Leaflet viser et annet utsnitt enn bildet (${Math.round(first.x - view.x)}, ${Math.round(first.y - view.y)} px)`);
    }
    release();
    await page.locator(".first-map").waitFor({ state: "detached", timeout: 10000 }).catch(() => problems.push("kartbildet ble liggende etter at flisene var lastet"));
    if (!wanted.length) problems.push("ingen fliser ble hentet");
    await context.close();

    // Forstørres kartet før flisene er kommet, er bildet på feil sted og skal bort.
    const zoomed = await browser.newContext(MOBILE);
    await answer(zoomed, origin);
    await zoomed.route("https://cache.kartverket.no/**", () => {});
    const other = await zoomed.newPage();
    watchErrors(other, errors);
    await other.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
    await other.locator(".leaflet-control-zoom-in").first().click();
    await other.locator(".first-map").waitFor({ state: "detached", timeout: 5000 }).catch(() => problems.push("kartbildet ble liggende da kartet ble zoomet"));
    await zoomed.close();
    return [...problems, ...errors];
  },
  async "Når det er mørkt: forsiden og stedssiden sier når det neste gang kan passe, og knappen flytter tidslinjen dit"(browser, origin) {
    const at = darkEvening();
    const context = await browser.newContext(MOBILE);
    await answer(context, origin, { forecast: forecastNow(at, 45), windgram: windgramNow(at) });
    const page = await context.newPage();
    const errors = [], problems = [];
    watchErrors(page, errors);
    await page.clock.install({ time: at + 60000 });
    await page.goto(`${origin}/`, { waitUntil: "load" });
    await page.locator("#next-window").waitFor({ timeout: 15000 }).catch(() => problems.push("ingen boks om neste vindu"));
    const text = await page.locator("#next-window-text").textContent();
    if (!/^Mørkt nå\. Neste mulige vindu: Heia i morgen kl\. \d\d\.\d\d–\d\d\.\d\d, kan passe\.$/.test(text)) problems.push(`teksten er «${text}»`);
    const pill = await page.locator("#map-status").textContent();
    if (!/Mørkt.*kan passe i morgen/.test(pill)) problems.push(`pillen på kartet sier «${pill.trim()}»`);
    const row = await page.locator('#results-list li[data-id="heia"] .results__windows').textContent();
    if (!/^I morgen: .*kan passe.*061218$/.test(row)) problems.push(`raden til Heia sier «${row}»`);
    // Boksen står under kartet og søket, ikke over tittelen (rekkefølgen på mobil settes i CSS).
    const [box, map] = await Promise.all(["#next-window", "#home-map-wrap"].map((s) => page.locator(s).boundingBox()));
    if (box && map && box.y < map.y + map.height) problems.push("boksen ligger ikke under kartet");
    await page.locator("#next-window-show").click();
    if (await page.locator("#next-window").isVisible()) problems.push("boksen ble stående etter at tidslinjen ble flyttet");
    if (!/1 kan passe/.test(await page.locator("#map-status").textContent())) problems.push("tidslinjen ble ikke flyttet til vinduet");
    if ((await page.evaluate(() => document.activeElement.id)) !== "timeline-range") problems.push("fokuset fulgte ikke med til tidslinjen");

    await page.goto(`${origin}/flysteder/heia/`, { waitUntil: "load" });
    await page.locator('.block--now[data-rating="dark"]').waitFor({ timeout: 15000 }).catch(() => problems.push("stedssiden er ikke mørk"));
    const site = await page.locator("#site-wind").textContent();
    if (!/Neste mulige vindu: /.test(site)) problems.push(`stedssiden sier «${site}»`);

    // «Vind over starten»: dagen ved midnatt, lys og natt, og ingen sky oppå tallene (den dekket dem, 24.12.2026).
    await page.locator(".now-details summary").first().click();
    await page.locator("#windgram-grid .windgram__svg").waitFor({ timeout: 15000 }).catch(() => problems.push("ingen «Vind over starten»"));
    const wg = await page.evaluate(() => {
      const all = (sel) => [...document.querySelectorAll(`#windgram-grid .windgram__svg ${sel}`)];
      const boxes = (sel) => all(sel).map((el) => el.getBoundingClientRect());
      const clouds = boxes(".windgram__cloudbase"), numbers = boxes(".windgram__value, .windgram__arrow");
      return { midnight: all(".windgram__midnight").length, light: all(".windgram__light").length, dark: all(".windgram__dark").length, clouds: clouds.length,
        covered: clouds.filter((c) => numbers.some((n) => c.left < n.right && n.left < c.right && c.top < n.bottom && n.top < c.bottom)).length };
    });
    if (wg.midnight !== 1) problems.push(`${wg.midnight} døgnskiller i «Vind over starten»`);
    if (!wg.light || !wg.dark) problems.push(`lys/natt: ${wg.light}/${wg.dark} timer`);
    if (!wg.clouds || wg.covered) problems.push(`${wg.covered} av ${wg.clouds} skyer dekker tall`);
    await context.close();
    return [...problems, ...errors];
  },

  async "Stedssiden: «Vinden nå» tegnes også når målingene kommer før skriptet, som fra forsiden (24.12.2026)"(browser, origin) {
    const problems = [], errors = [];
    // En mørk kveld og midt på dagen om sommeren: begge har flyvinduer i varselet, som tegnes ulikt.
    for (const at of [darkEvening(), Date.UTC(new Date().getUTCFullYear() + 1, 6, 10, 10)]) {
      const hour = new Date(at).toISOString(), forecast = forecastNow(at, 45);
      const context = await browser.newContext(MOBILE);
      await answer(context, origin, { forecast, now: at });
      // Varselet bygd inn i siden, som i drift, og skriptet etter at målingene er kommet.
      await context.route(`${origin}/flysteder/heia/`, async (route) => {
        const res = await route.fetch();
        const html = (await res.text()).replace(/(<script type="application\/json" id="site-wind-data">)(.*?)(<\/script>)/s, (m, a, json, b) =>
          a + JSON.stringify({ ...JSON.parse(json), fetched: forecast.fetched, updated: forecast.updated, times: forecast.times, series: forecast.sites.heia }) + b);
        return route.fulfill({ response: res, body: html });
      });
      const page = await context.newPage();
      const measured = page.waitForResponse((r) => r.url().includes("/v1/stations.json"));
      await context.route("**/assets/js/site-wind.js*", async (route) => { await measured; await new Promise((ok) => setTimeout(ok, 300)); return route.continue(); });
      watchErrors(page, errors);
      await page.clock.install({ time: at + 60000 });
      await page.goto(`${origin}/flysteder/heia/`, { waitUntil: "load" });
      await page.locator("#hour-cards li").first().waitFor({ timeout: 5000 }).catch(() => problems.push(`${hour}: timekortene ble ikke tegnet`));
      if (!(await page.locator("#site-wind").isVisible())) problems.push(`${hour}: «Vinden nå» er tom`);
      await context.close();
    }
    return [...problems, ...errors];
  },

  async "Kartet: værstasjoner og piloter står der Leaflet setter dem, også etter zoom (mobil)"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/`, { waitUntil: "load" });
    await page.locator(".station-marker").first().waitFor({ state: "attached", timeout: 15000 });
    await layerOn(page, "Piloter i lufta");
    await page.locator(".live-marker").first().waitFor({ state: "attached", timeout: 15000 });
    const problems = [];
    for (const step of [0, 1, 1, -1, -1, -1]) {
      if (step) await zoom(page, step);
      const off = await misplaced(page);
      if (off.length) problems.push(`etter zoom ${step}: ${off.slice(0, 5).join("; ")}${off.length > 5 ? ` og ${off.length - 5} til` : ""}`);
    }
    const counts = await page.evaluate(() => ({ stations: document.querySelectorAll(".station-marker").length, live: document.querySelectorAll(".live-marker").length }));
    await context.close();
    if (counts.stations < 5) problems.push(`bare ${counts.stations} stasjoner på kartet`);
    return [...problems, ...errors];
  },

  async "Forsiden: skriptet for «Prognose» hentes først når laget slås på, og laget tegnes da"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    const scripts = [];
    page.on("request", (req) => { if (req.resourceType() === "script") scripts.push(new URL(req.url()).pathname); });
    await page.goto(`${origin}/`, { waitUntil: "load" });
    await page.locator(".station-marker").first().waitFor({ state: "attached", timeout: 15000 });
    const problems = [];
    const lazy = (name) => scripts.filter((p) => p.endsWith(`/assets/js/${name}`)).length;
    if (lazy("forecast-layer.js") || lazy("live.js")) problems.push("forecast-layer.js eller live.js ble hentet før laget ble slått på");
    await layerOn(page, "Prognose: termikk");
    await page.locator(".fc-legend").first().waitFor({ state: "attached", timeout: 15000 });
    await page.waitForTimeout(500);
    if (lazy("forecast-layer.js") !== 1) problems.push(`forecast-layer.js hentet ${lazy("forecast-layer.js")} ganger etter at laget ble slått på`);
    if (lazy("live.js")) problems.push("live.js ble hentet uten at «Piloter i lufta» var slått på");
    const legend = await page.evaluate(() => ({ legend: document.querySelectorAll(".fc-legend").length, checked: document.querySelector(".leaflet-control-layers-overlays input:checked") !== null }));
    if (legend.legend !== 1) problems.push(`${legend.legend} forklaringer for prognosen`);
    await context.close();
    return [...problems, ...errors];
  },

  async "Kartlagene: luftrom og kraftlinjer tegnes når de slås på, og radaren sier fra når den ikke svarer"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [], problems = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/`, { waitUntil: "load" });
    const paths = () => page.locator("#home-map .leaflet-overlay-pane path").count();
    const { map: texts } = JSON.parse(fs.readFileSync("src/_i18n/nb.json", "utf8")).js;
    await layerOn(page, texts.airspaceTma);
    await page.waitForFunction(() => document.querySelector("#home-map .leaflet-overlay-pane path"), null, { timeout: 10000 }).catch(() => problems.push("luftrommet ble ikke tegnet"));
    if (!/openAIP/.test(await page.locator(".map-attribution").textContent())) problems.push("luftrommet er ikke kreditert");
    await layerBox(page, texts.airspaceTma).evaluate((el) => el.click());
    if (await paths()) problems.push("luftrommet ble stående da laget ble slått av");

    await layerOn(page, texts.layerObstacles);
    await page.getByText(texts.obstaclesZoom, { exact: true }).waitFor({ timeout: 5000 }).catch(() => problems.push("ingen beskjed om å zoome inn for kraftlinjene"));
    for (let i = 0; i < 3; i++) await zoom(page, 1);
    await page.waitForFunction(() => document.querySelector("#home-map .leaflet-overlay-pane path"), null, { timeout: 10000 }).catch(() => problems.push("kraftlinjene ble ikke tegnet"));

    await layerOn(page, texts.layerRadar);
    const radar = page.locator(".radar-status");
    await radar.getByRole("button", { name: texts.retry }).waitFor({ timeout: 10000 }).catch(() => problems.push("radaren sier ikke fra når den ikke svarer"));
    await context.close();
    return [...problems, ...errors];
  },
  async "Forsiden: kartet og filtrene er som før når man kommer tilbake fra en stedsside"(browser, origin) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    const problems = [];
    // Zoomen kartet har, slik home.js tar vare på den i økten etter hver flytting (selve flisene hentes ikke her).
    const savedZoom = () => page.evaluate(() => { try { return JSON.parse(sessionStorage.getItem("fs-home-view") || "null")?.zoom ?? null; } catch { return null; } });
    await page.goto(`${origin}/#direction=S`, { waitUntil: "load" });
    await page.locator(".station-marker").first().waitFor({ state: "attached", timeout: 15000 });
    await page.waitForTimeout(500);
    const start = await savedZoom();
    await zoom(page, 1);
    await zoom(page, 1);
    await page.waitForTimeout(800);
    const before = await savedZoom();
    if (!(before > start)) problems.push(`zoomet ikke inn (${start} → ${before})`);
    // Til en flystedsside med lenken i raden, og tilbake med «‹ Alle flysteder».
    const row = page.locator("#results-list li:not([hidden])").first();
    await row.locator("button.results__item").click();
    // Å velge raden kan flytte kartet til stedet (ligger det utenfor kartet, zoomer det inn dit). Det er kartet slik
    // det er når man går, som skal komme tilbake.
    await page.waitForTimeout(800);
    const left = await savedZoom();
    await row.locator("a.results__open").evaluate((a) => a.click());
    await page.locator(".hero__back").waitFor({ timeout: 10000 });
    await page.locator(".hero__back").click();
    await page.locator(".station-marker").first().waitFor({ state: "attached", timeout: 15000 });
    await page.waitForTimeout(800);
    const after = await savedZoom();
    if (after !== left) problems.push(`kartet kom tilbake på zoom ${after}, ikke ${left}`);
    if (!/direction=S/.test(page.url())) problems.push(`filteret er borte etter tilbake (${page.url()})`);
    await context.close();
    return [...problems, ...errors];
  },

  async "«Piloter i lufta»: pilotene og forklaringen vises når laget slås på, og forsvinner når det slås av"(browser, origin) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/flysteder/heia/`, { waitUntil: "load" });
    const problems = [];
    if (await page.locator(".live-marker").count()) problems.push("piloter vises før laget er slått på");
    await layerOn(page, "Piloter i lufta");
    await page.locator(".live-marker").nth(2).waitFor({ state: "attached", timeout: 15000 }).catch(() => problems.push("ikke tre piloter på kartet"));
    if (!(await page.locator(".live-legend").count())) problems.push("ingen forklaring på stigning og synk");
    await page.locator(".leaflet-control-layers-overlays label", { hasText: "Piloter i lufta" }).locator("input").evaluate((el) => el.click());
    await page.waitForTimeout(300);
    if (await page.locator(".live-marker").count()) problems.push("pilotene ble stående etter at laget ble slått av");
    await context.close();
    return [...problems, ...errors];
  },

  async "«Prognose»: termikk, topp, vind og forklaringen vises, følger tidslinjen, og forsvinner når lagene slås av"(browser, origin) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await answer(context, origin, { forecast: true });
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/`, { waitUntil: "load" });
    const problems = [];
    await page.locator("#timeline-range").waitFor({ timeout: 15000 }).catch(() => problems.push("ingen tidslinje"));
    for (const label of ["Prognose: termikk", "Prognose: termikktopp og skybase", "Prognose: vind"]) await layerOn(page, label);
    await page.locator(".fc-barb").first().waitFor({ state: "attached", timeout: 15000 }).catch(() => problems.push("ingen vindfjær på kartet"));
    if (!(await page.locator(".leaflet-overlay-pane canvas").count())) problems.push("ingen termikkruter på kartet");
    if (!(await page.locator(".fc-top").count())) problems.push("ingen termikktopp på kartet");
    if (!(await page.locator(".fc-legend .fc-legend__bar").count())) problems.push("ingen skala for termikken");
    const before = await page.locator(".fc-legend__status").textContent();
    // Noen timer fram i tidslinjen: tiden i tegnforklaringen følger med.
    await page.locator("#timeline-range").evaluate((el) => { el.value = "3"; el.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.waitForTimeout(200);
    const after = await page.locator(".fc-legend__status").textContent();
    if (before === after) problems.push(`prognosen fulgte ikke tidslinjen (${after})`);
    // Vindpilene ved bakken er svakere enn i 750 m: tallene endres.
    const at750 = await page.locator(".fc-speed").allTextContents();
    await page.locator(".fc-legend [data-level=ground]").click();
    const atGround = await page.locator(".fc-speed").allTextContents();
    if (at750.join() === atGround.join()) problems.push("vind ved bakken viser det samme som 750 m");
    // Med temperaturen også på holder tallene seg unna vindpilene og hverandre (de overlappet, 21.10.2026).
    await layerOn(page, "Prognose: temperatur");
    await page.waitForTimeout(200);
    const overlaps = await page.evaluate(() => {
      const boxes = (sel) => [...document.querySelectorAll(sel)].map((el) => el.getBoundingClientRect());
      const texts = boxes(".fc-speed, .fc-top, .fc-temp"), barbs = boxes(".fc-barb__line");
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      let n = 0;
      texts.forEach((t, i) => { barbs.forEach((b) => { if (hit(t, b)) n++; }); texts.slice(i + 1).forEach((u) => { if (hit(t, u)) n++; }); });
      return { n, texts: texts.length };
    });
    if (!overlaps.texts) problems.push("ingen temperatur på kartet");
    if (overlaps.n) problems.push(`${overlaps.n} tall ligger oppå vindfjær eller andre tall`);
    await zoom(page, 1);
    const off = await misplaced(page);
    if (off.length) problems.push(`etter zoom: ${off.slice(0, 5).join("; ")}`);
    // Et trykk i kartet gir tallene for nærmeste punkt.
    // Der ingenting annet ligger over: ikke et flysted, en kontroll eller tidslinjen.
    const spot = await page.evaluate(() => {
      const box = document.querySelector("#home-map").getBoundingClientRect();
      for (let fy = 0.3; fy < 0.8; fy += 0.05) for (let fx = 0.2; fx < 0.8; fx += 0.05) {
        const x = box.left + box.width * fx, y = box.top + box.height * fy, el = document.elementFromPoint(x, y);
        if (el && (el.matches("canvas, .leaflet-container, .leaflet-tile") || el.closest(".fc-label"))) return { x, y };
      }
      return null;
    });
    if (spot) await page.mouse.click(spot.x, spot.y);
    await page.locator(".fc-popup").waitFor({ timeout: 3000 }).catch(() => problems.push("ingen tall når kartet trykkes"));
    for (const label of ["Prognose: termikk", "Prognose: termikktopp og skybase", "Prognose: vind", "Prognose: temperatur"]) {
      await layerBox(page, label).evaluate((el) => el.click());
    }
    await page.waitForTimeout(300);
    if (await page.locator(".fc-barb, .fc-top, .fc-temp, .fc-speed, .fc-legend").count()) problems.push("prognosen ble stående etter at lagene ble slått av");
    await context.close();
    return [...problems, ...errors];
  },

  async "Tidslinjen: fem dager fram, 6-timersverdiene stripete og nådd med piltastene"(browser, origin) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await answer(context, origin, { forecast: true });
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/`, { waitUntil: "load" });
    const problems = [];
    const range = page.locator("#timeline-range");
    await range.waitFor({ timeout: 15000 }).catch(() => problems.push("ingen tidslinje"));
    const max = Number(await range.getAttribute("max"));
    if (!(max >= 110)) problems.push(`tidslinjen går bare ${max} timer fram`);
    if (!(await page.locator(".timeline__coarse").count())) problems.push("de grove 6-timersverdiene er ikke markert");
    // Til siste time, så ett steg videre med piltasten: videre til første steg på 6 timer, og tilbake.
    await range.evaluate((el) => { el.value = "56"; el.dispatchEvent(new Event("input", { bubbles: true })); });
    await range.focus();
    await page.keyboard.press("ArrowRight");
    const on = Number(await range.inputValue());
    if (!(on > 56 && on <= 62)) problems.push(`piltasten fra siste time ga ${on}, ikke første 6-timersverdi`);
    if (!(await page.locator("#forecast-status").textContent()).includes("hver 6. time")) problems.push("ingen merknad om grovt varsel");
    await page.keyboard.press("ArrowRight");
    if (Number(await range.inputValue()) !== on + 6) problems.push("piltasten flyttet ikke 6 timer i den grove delen");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    if (Number(await range.inputValue()) !== 56) problems.push("tilbake med piltastene kom ikke til siste time");
    await context.close();
    return [...problems, ...errors];
  },

  async "Flyaktivitet: «Siste turer» viser én rad per dag (ikke bilturer), man blar mellom dagens turer på kartet, og stedssiden lenker til dagen"(browser, origin) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    const problems = [];
    await page.goto(`${origin}/flyaktivitet/`, { waitUntil: "load" });
    await page.locator("#activity-log:not([hidden])").waitFor({ timeout: 5000 }).catch(() => problems.push("«Siste turer» kom ikke"));
    const rows = page.locator("#activity-log tbody tr");
    if ((await rows.count()) !== 2) problems.push(`${await rows.count()} rader i «Siste turer», ventet 2 dager`);
    if ((await rows.first().locator("td").first().textContent()) !== "3") problems.push("dagen viser ikke tre turer (bilturen skal ikke telles)");
    // Dagen: alle tre på ett kart, med tre kurver; pekeren markerer hvor de var.
    await rows.first().click();
    const card = page.locator(".activity-log-detail"), info = card.locator(".activity-day-info"), curve = card.locator("svg.activity-curve");
    await card.locator(".activity-log-map.leaflet-container").waitFor({ timeout: 5000 }).catch(() => problems.push("dagen fikk ikke kart"));
    const day = new URL(page.url()).hash;
    if (!/^#dag-\d{4}-\d{2}-\d{2}$/.test(day)) problems.push(`adressen følger ikke dagen: ${page.url()}`);
    if (!(await page.evaluate(() => document.activeElement?.matches(".activity-log-detail h3")))) problems.push("fokuset fulgte ikke med til dagen");
    if ((await card.locator(".activity-log-map").getAttribute("role")) === "img") problems.push("turkartet er merket som et bilde, men har knapper");
    if ((await card.locator("path.activity-curve__day").count()) !== 3) problems.push("dagen har ikke tre høydekurver");
    const point = async () => {
      await curve.scrollIntoViewIfNeeded();
      const box = await curve.boundingBox();
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5);
      return curve.locator(".activity-curve__label").last().textContent();
    };
    const inAir = await point();
    if (!/i lufta/.test(inAir || "")) problems.push(`dagskurven viser ikke hvor mange som var i lufta: ${inAir}`);
    // Blaingen: neste tur i tid på det samme kartet, rundt til alle igjen, og fokuset blir på knappen.
    const next = card.locator(".activity-day-pager button", { hasText: "Neste tur" });
    await page.evaluate(() => { document.querySelector(".activity-log-map").dataset.same = "ja"; });
    for (const [n, id] of [[1, "f1e2d3c4b5a6"], [2, "b2c3d4e5f6a7"], [3, "a1b2c3d4e5f6"]]) {
      await next.click();
      if (!(await info.textContent()).startsWith(`Tur ${n} av 3:`)) problems.push(`«Neste tur» viste ikke tur ${n}: ${await info.textContent()}`);
      if (new URL(page.url()).hash !== `#tur-${id}`) problems.push(`adressen følger ikke turen: ${page.url()}`);
    }
    if (!(await page.evaluate(() => document.activeElement?.closest(".activity-day-pager")))) problems.push("fokuset ble ikke på knappen da turen ble byttet");
    if (!(await page.locator(".activity-log-map[data-same]").count())) problems.push("kartet ble laget på nytt da turen ble byttet");
    const height = await point();
    if (!/moh/.test(height || "")) problems.push(`høydekurven viser ikke høyden: ${height}`);
    await next.click();
    if (new URL(page.url()).hash !== day) problems.push("etter den siste turen vises ikke alle igjen");
    // En dag med én tur viser turen direkte, uten knapper for å bla.
    await rows.nth(1).click();
    await page.locator("#tur-c3d4e5f6a7b8 .activity-log-map.leaflet-container").waitFor({ timeout: 5000 }).catch(() => problems.push("dagen med én tur åpnet ikke turen"));
    if (await card.locator(".activity-day-pager").count()) problems.push("dagen med én tur har knapper for å bla");
    await card.locator("button", { hasText: "Lukk" }).click();
    if (!(await page.evaluate(() => document.activeElement?.matches("#activity-log tbody tr:nth-child(2) button")))) problems.push("«Lukk» gikk ikke tilbake til raden");
    // Lenkene fra flystedssiden: dagen når den har flere turer, turen når det var én. En lenke til en tur åpner den.
    await page.goto(`${origin}/flysteder/heia/`, { waitUntil: "load" });
    const links = page.locator(".flights-recent a");
    await links.first().waitFor({ timeout: 5000 }).catch(() => problems.push("stedssiden har ingen «Siste turer herfra»"));
    const hrefs = await links.evaluateAll((list) => list.map((a) => a.pathname + a.hash));
    if (hrefs.join() !== `/flyaktivitet/${day},/flyaktivitet/#tur-c3d4e5f6a7b8`) problems.push(`lenkene fra stedssiden går til ${hrefs}`);
    await page.goto(`${origin}/flyaktivitet/#tur-b2c3d4e5f6a7`, { waitUntil: "load" });
    await page.locator("#tur-b2c3d4e5f6a7 .activity-log-map.leaflet-container").waitFor({ timeout: 5000 }).catch(() => problems.push("lenken åpnet ikke turen"));
    await context.close();
    return [...problems, ...errors];
  },

  async "Telefon: siden ruller når fingeren starter på en kurve, og handlingsfeltet dekker ikke en liggende skjerm (24.12.2026)"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin);
    const page = await context.newPage();
    const errors = [], problems = [];
    watchErrors(page, errors);
    const cdp = await context.newCDPSession(page);
    // Et drag nedover med ekte berøring fra midten av elementet. Gir hvor langt siden rullet opp (kurven på Flyaktivitet
    // ligger nederst, så den andre veien er det ikke mer å rulle).
    async function dragDown(locator) {
      await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(300);
      const box = await locator.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      const before = await page.evaluate(() => window.scrollY);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + i * 20 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(500);
      return before - (await page.evaluate(() => window.scrollY));
    }
    await page.goto(`${origin}/flysteder/heia/`, { waitUntil: "load" });
    await page.locator("#elevation-profile").evaluate((el) => { el.closest("details").open = true; });
    // Kartet og kurven settes opp når de nærmer seg skjermen.
    await page.locator(".profile__graph").scrollIntoViewIfNeeded();
    await page.locator(".profile__graph .profile__cursor").waitFor({ state: "attached", timeout: 5000 }).catch(() => problems.push("høydeprofilen ble ikke tegnet"));
    if ((await dragDown(page.locator(".profile__graph"))) < 50) problems.push("siden ruller ikke når fingeren starter på høydeprofilen");
    const slider = page.locator(".profile__slider");
    if (!/km.*moh.*%/.test((await slider.getAttribute("aria-valuetext")) ?? "")) problems.push("glideren for ruten sier ikke avstand, høyde og stigning");
    if (!(await page.locator(".action-bar").isVisible())) problems.push("handlingsfeltet mangler på en stående skjerm");
    await page.setViewportSize({ width: 844, height: 390 });
    if (await page.locator(".action-bar").isVisible()) problems.push("handlingsfeltet dekker en liggende skjerm");
    await page.setViewportSize(MOBILE.viewport);
    await page.goto(`${origin}/flyaktivitet/`, { waitUntil: "load" });
    await page.locator("#activity-log tbody tr").first().click();
    await page.locator("svg.activity-curve").waitFor({ timeout: 5000 }).catch(() => problems.push("dagen fikk ikke høydekurver"));
    if ((await dragDown(page.locator("svg.activity-curve"))) < 50) problems.push("siden ruller ikke når fingeren starter på høydekurven");
    await context.close();
    return [...problems, ...errors];
  },

  async "Forsidekartet på telefon: knappene har navn for skjermlesere, hele krediteringen vises, og en stasjon uten måling dekker ikke flystedene (25.12.2026)"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin, { forecast: true });
    const page = await context.newPage();
    const errors = [], problems = [];
    watchErrors(page, errors);
    // Heia uten måling, som når stasjonen er stille.
    await page.route(`${DATA}/v1/stations.json`, (route) => {
      const d = stationsNow();
      Object.assign(d.items.find((s) => s.id === 490), { wind: null, temperature: null });
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(d) });
    });
    await page.goto(`${origin}/`, { waitUntil: "load" });
    await page.locator(".station-marker").first().waitFor({ state: "attached", timeout: 15000 });
    const markers = page.locator("#home-map .leaflet-marker-icon");
    const names = await markers.evaluateAll((els) => els.map((el) => el.querySelector(".visually-hidden")?.textContent || el.title || el.textContent.trim()));
    const bare = names.filter((n) => !/\p{L}{3}/u.test(n));
    if (bare.length) problems.push(`${bare.length} av ${names.length} markører har bare et tall som navn: ${bare.slice(0, 5).join(" | ")}`);
    if (!(await page.locator("#home-map .site-cluster .visually-hidden", { hasText: /\d+ flysteder/ }).count())) problems.push("ingen klynge sier hvor mange flysteder den har");
    for (const name of ["Zoom inn", "Zoom ut", "Kartlag"]) {
      if (!(await page.locator("#home-map").getByRole("button", { name, exact: true }).count())) problems.push(`knappen «${name}» mangler`);
    }
    // Krediteringen under kartet vises hele på en smal telefon, og en stasjon uten måling ligger ikke over flystedene.
    await page.setViewportSize({ width: 390, height: 760 });
    if (await page.locator(".map-attribution").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) problems.push("krediteringen under kartet er kuttet");
    if ((await page.locator("#home-map .station-marker__dial").allTextContents()).includes("–")) problems.push("en stasjon uten måling vises på det utzoomede kartet");
    // Fullskjerm, zoomet inn til navnene vises: krediteringen er synlig, og ingen navn dekker en rose eller et annet navn.
    await page.getByRole("button", { name: "Vis kartet i fullskjerm" }).click();
    for (let i = 0; i < 6 && !(await page.locator("#home-map.map--names").count()); i++) await zoom(page, 1);
    await page.waitForTimeout(1000);
    const names2 = await page.evaluate(() => {
      const credit = document.querySelector(".map-attribution"), c = credit.getBoundingClientRect();
      const boxes = (sel) => [...document.querySelectorAll(`#home-map ${sel}`)].filter((el) => getComputedStyle(el).visibility !== "hidden" && el.offsetWidth).map((el) => ({ el, r: el.getBoundingClientRect() }));
      const names = boxes(".rose-marker__name"), all = names.concat(boxes(".rose-marker__ring"));
      const hit = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
      return { credit: credit.contains(document.elementFromPoint(c.left + 60, c.top + 8)), shown: names.length,
        over: names.filter((n) => all.some((o) => o.el !== n.el && !(o.el.parentElement === n.el.parentElement) && hit(n.r, o.r))).map((n) => n.el.textContent) };
    });
    if (!names2.credit) problems.push("krediteringen er skjult i fullskjerm");
    if (!names2.shown) problems.push("ingen stedsnavn vises på det zoomede kartet");
    if (names2.over.length) problems.push(`navn som dekker en rose eller et navn: ${names2.over.slice(0, 5).join(" | ")}`);
    if (!/\d/.test((await page.locator("#timeline-range").getAttribute("aria-valuetext")) ?? "")) problems.push("tidslinjen sier ikke tidspunktet");
    await context.close();
    return [...problems, ...errors];
  },

  async "Sidene virker når datatjenesten er nede"(browser, origin) {
    const context = await browser.newContext(MOBILE);
    await answer(context, origin, { down: true });
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    const problems = [];
    for (const url of ["/", "/flysteder/heia/", "/vaer/", "/flyaktivitet/"]) {
      await page.goto(`${origin}${url}`, { waitUntil: "load" });
      await page.waitForTimeout(1500);
      if (!(await page.locator("h1").first().isVisible())) problems.push(`${url}: ingen overskrift`);
    }
    // Kartet på flystedssiden settes opp når det kommer nær skjermen.
    await page.goto(`${origin}/flysteder/heia/`, { waitUntil: "load" });
    await page.locator("#site-map").scrollIntoViewIfNeeded();
    await page.locator("#site-map.leaflet-container").waitFor({ timeout: 5000 }).catch(() => problems.push("stedssiden har ikke kart"));
    // «Piloter i lufta» sier fra når pilotene ikke kan hentes, i stedet for å vise et tomt kart.
    await layerOn(page, "Piloter i lufta");
    await page.locator(".live-status:not([hidden])").waitFor({ timeout: 5000 }).catch(() => problems.push("«Piloter i lufta» sier ikke fra når datatjenesten er nede"));
    if (!(await page.locator(".live-status [data-retry]").count())) problems.push("ingen «Prøv igjen» for piloter i lufta");
    await context.close();
    return [...problems, ...errors];
  },

  async "«Meld fra»: for kort tekst stoppes, en gyldig melding sendes med Turnstile-svaret og lenker til saken"(browser, origin) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const reports = [];
    await answer(context, origin, { reports });
    const page = await context.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(`${origin}/meld-fra/`, { waitUntil: "load" });
    const problems = [];
    const form = page.locator("#report-form");
    // «Velg bilder»: stor nok for en finger, åpner bildevelgeren, og stoppes ved tre bilder (iPhone, 25.12.2026).
    const pick = form.locator(".report__pick"), files = form.locator("#report-files");
    if (((await pick.boundingBox())?.height ?? 0) < 44) problems.push("«Velg bilder» er lavere enn 44 px");
    const chooser = page.waitForEvent("filechooser", { timeout: 3000 }).catch(() => null);
    await pick.click();
    if (!(await chooser)) problems.push("«Velg bilder» åpner ikke bildevelgeren");
    await files.setInputFiles([1, 2, 3].map((n) => ({ name: `bilde${n}.png`, mimeType: "image/png", buffer: PIXEL })));
    await form.locator(".report__thumb:not([hidden])").nth(2).waitFor({ timeout: 3000 }).catch(() => problems.push("de valgte bildene har ikke miniatyr"));
    if ((await form.locator(".report__image").count()) !== 3 || !(await files.isDisabled())) problems.push("tre valgte bilder ga ikke tre kort og en stengt velger");
    for (let n = 0; n < 3; n++) await form.locator(".report__remove").first().click();
    await files.setInputFiles({ name: "rart.heic", mimeType: "image/heic", buffer: Buffer.from("x") });
    await page.locator(".report__status--error", { hasText: "rart.heic" }).waitFor({ timeout: 3000 }).catch(() => problems.push("et bilde som ikke kan leses, ga ingen beskjed"));
    await form.locator(".report__remove").first().click();
    if (await files.isDisabled()) problems.push("velgeren er stengt etter at bildene er fjernet");
    await form.locator("textarea[name=message]").fill("kort");
    await form.locator(".report__send").click();
    if (!(await page.locator(".report__status--error").count())) problems.push("for kort tekst ga ingen feilmelding");
    if (reports.length) problems.push("for kort tekst ble sendt");
    await page.waitForTimeout(200);
    await form.locator("textarea[name=message]").fill("Det er kommet en ny vaier over landingen ved Heia.");
    await form.locator(".report__send").click();
    await page.locator(".report__status--ok a").waitFor({ timeout: 5000 }).catch(() => problems.push("ingen takk med lenke til saken"));
    const sent = reports[0];
    if (!sent) problems.push("ingenting ble sendt");
    else {
      if (sent.token !== "test-token") problems.push(`Turnstile-svaret ble ikke sendt med (${sent.token})`);
      if (!sent.message?.includes("vaier")) problems.push("meldingen mangler i det som ble sendt");
      if (!sent.kind) problems.push("typen mangler i det som ble sendt");
    }
    const href = await page.locator(".report__status--ok a").getAttribute("href").catch(() => null);
    if (href && href !== "https://github.com/hpgt-com/flying-sites/issues/200") problems.push(`lenken går til ${href}`);
    await context.close();
    return [...problems, ...errors];
  },
};

// Til sist, siden den stopper serveren: en flystedsside som er åpnet én gang, vises fra service workeren når
// nettet er borte.
async function offline(browser, server) {
  const context = await browser.newContext(MOBILE);
  await answer(context, server.origin);
  const page = await context.newPage();
  const errors = [];
  watchErrors(page, errors);
  const problems = [];
  await page.goto(`${server.origin}/flysteder/heia/`, { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Service workeren tar over siden, og siden lagres ved neste besøk.
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(async () => (await caches.keys()).length > 0 && (await Promise.all((await caches.keys()).map(async (k) => (await caches.open(k)).match(location.href)))).some(Boolean), null, { timeout: 15000 })
    .catch(() => problems.push("stedssiden ble ikke lagret"));
  if (server.live) await context.setOffline(true);
  else await server.stop();
  await page.reload({ waitUntil: "load" }).catch((e) => problems.push(`siden lastet ikke uten nett: ${e.message.split("\n")[0]}`));
  if (!(await page.locator("#site-name").isVisible().catch(() => false))) problems.push("ingen overskrift uten nett");
  await page.locator("#offline-saved:not([hidden])").waitFor({ timeout: 6000 }).catch(() => problems.push("«Lagret på enheten» vises ikke uten nett"));
  await context.close();
  return [...problems, ...errors];
}

const server = await serveSite();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let failed = 0;
async function run(name, fn) {
  let problems;
  try { problems = await fn(); } catch (err) { problems = [err.message.split("\n")[0]]; }
  if (problems.length) failed++;
  console[problems.length ? "error" : "log"](`${problems.length ? "FEIL" : "ok  "} ${name}`);
  for (const p of problems) console.error(`     ${p}`);
}
try {
  for (const [name, fn] of Object.entries(scenarios)) await run(name, () => fn(browser, server.origin));
  await run("Uten nett: en stedsside som er åpnet før, vises fra enheten med «Lagret på enheten»", () => offline(browser, server));
} finally {
  await browser.close();
  await server.stop().catch(() => {});
}
if (failed) {
  console.error(`\n${failed} av ${Object.keys(scenarios).length + 1} scenarier feilet.`);
  process.exit(1);
}
console.log(`\nAlle ${Object.keys(scenarios).length + 1} scenarier virker.`);
