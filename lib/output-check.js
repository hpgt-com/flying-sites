// Finner feil fra maler og skript i det bygde nettstedet (_site/): «[object Object]», «undefined» og «NaN» i teksten
// eller attributtene, og plassholdere som aldri ble fylt inn («{{ … }}», «{% … %}», «{name}»). Lenkene og selve
// HTML-en sjekkes av lib/link-check.js og html-validate. Brukes av scripts/check-output.mjs (npm run check:output),
// sjekken av PR-er og byggingen før publisering, så en feil som «[object Object]» i en overskrift aldri går ut.

import fs from "node:fs";
import path from "node:path";
import { htmlFiles, withoutScriptBodies } from "./link-check.js";

// Sjekkes i markeringen uten <script>-blokker: ordbøkene på siden (i18n-data) har «{name}»-plassholdere som
// skriptene fyller inn, og dataene kan inneholde hvilken som helst tekst.
const MARKUP = [
  { pattern: /\[object Object\]/, problem: "[object Object]" },
  { pattern: /\bundefined\b/, problem: "undefined" },
  { pattern: /\bNaN\b/, problem: "NaN" },
  { pattern: /\{\{|\}\}|\{%|%\}/, problem: "Nunjucks-kode som ikke er kjørt" },
  { pattern: /\{[a-zA-Z]+\}/, problem: "plassholder som ikke er fylt ut" },
];
// Sjekkes overalt, også i JSON-en på siden: aldri en fornuftig verdi.
const ANYWHERE = [{ pattern: /\[object Object\]/, problem: "[object Object]" }];

// Feilene på én side, som { problem, text } med litt tekst rundt treffet.
export function findSlips(html) {
  const found = [];
  const look = (text, rules) => {
    for (const { pattern, problem } of rules) {
      const m = text.match(pattern);
      if (m && !found.some((f) => f.problem === problem)) {
        found.push({ problem, text: text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, " ").trim() });
      }
    }
  };
  look(withoutScriptBodies(html), MARKUP);
  look(html, ANYWHERE);
  return found;
}

// Gir en liste med { page, problem, text }. Tom når ingen side har feil.
export function checkOutput(siteDir) {
  return htmlFiles(siteDir).flatMap((page) => {
    const html = fs.readFileSync(path.join(siteDir, page), "utf8");
    return [...findSlips(html), ...findHomeGrowth(html)].map((slip) => ({ page, ...slip }));
  });
}

// Forsiden skal ikke vokse med steder utenfor hjemmeregionen (docs/decisions/0008-scaling-to-all-launches.md): listen
// har bare radene for hjemmeregionen, og varselet i siden bare stedene der. De andre lager home.js fra #sites-data og
// datatjenesten. Gjelder sider med listen (#results-list); andre sider gir ingen funn.
export function findHomeGrowth(html) {
  const list = /<ul[^>]*id="results-list"[^>]*>([\s\S]*?)<\/ul>/.exec(html);
  const region = /data-home-region="([^"]*)"/.exec(html);
  const json = (id) => {
    const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html);
    return m ? JSON.parse(m[1]) : null;
  };
  if (!list || !region) return [];
  const homeRegion = region[1].replace(/&amp;/g, "&");
  const home = new Set((json("sites-data") ?? []).filter((s) => s.region === homeRegion).map((s) => s.id));
  const problems = [];
  const rows = [...list[1].matchAll(/<li data-id="([^"]+)"/g)].map((m) => m[1]);
  const outside = rows.filter((id) => !home.has(id));
  if (outside.length) problems.push({ problem: "rad i listen utenfor hjemmeregionen", text: outside.slice(0, 5).join(", ") });
  const forecastSites = Object.keys(json("forecast-data")?.forecast?.sites ?? {});
  const extra = forecastSites.filter((id) => !home.has(id));
  if (extra.length) problems.push({ problem: "varsel i forsiden utenfor hjemmeregionen", text: extra.slice(0, 5).join(", ") });
  return problems;
}
