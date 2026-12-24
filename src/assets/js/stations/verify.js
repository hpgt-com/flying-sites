// Hvor godt varselet traff, fra datatjenesten.
import { isNum, make, text } from "./base.js";
import { signed, value } from "./data.js";

// --- Hvor godt prognosen traff (verifiseringen i datatjenesten) ---
// Under så mange timer sier tallene lite, så bare hvor langt innsamlingen har kommet, vises.
var VERIFY_MIN_HOURS = 24;
function verifyStrength(v) {
  if (Math.abs(v) < 0.3) return text("stations.vAbout");
  return text(v > 0 ? "stations.vStronger" : "stations.vWeaker", { v: value(Math.abs(v)) });
}
// «1,2 °C varmere enn varslet», «0,8 hPa lavere enn varslet», eller omtrent som varslet innenfor en halv enhet.
function verifyDiff(v, more, less) {
  if (Math.abs(v) < 0.5) return text("stations.vAbout");
  return text(v > 0 ? more : less, { v: value(Math.abs(v)) });
}
// Linjene for oppsummeringen av ett sted (workers/data/src/sources/verify.js), som ren tekst: [] uten en.
export function verifyLines(s, days) {
  if (!s || !isNum(s.hours)) return [];
  if (s.hours < VERIFY_MIN_HOURS) return [text("stations.vCollecting", { n: s.hours, min: VERIFY_MIN_HOURS })];
  var lines = [text("stations.vMean", { days: days, hours: s.hours, strength: verifyStrength(s.bias), mae: value(s.mae) })];
  if (isNum(s.gustBias)) lines.push(text("stations.vGust", { strength: verifyStrength(s.gustBias) }));
  if (isNum(s.dirHit)) lines.push(text("stations.vDir", { pct: Math.round(s.dirHit * 100) }));
  // Temperaturen og trykket, der stasjonen måler dem (Heia begge, de fleste stasjoner ingen av dem).
  if (isNum(s.tempBias) && isNum(s.tempMae) && s.tempHours >= VERIFY_MIN_HOURS) lines.push(text("stations.vTemp", { strength: verifyDiff(s.tempBias, "stations.vWarmer", "stations.vColder"), mae: value(s.tempMae) }));
  if (isNum(s.pressureBias) && isNum(s.pressureMae) && s.pressureHours >= VERIFY_MIN_HOURS) lines.push(text("stations.vPressure", { strength: verifyDiff(s.pressureBias, "stations.vHigher", "stations.vLower"), mae: value(s.pressureMae) }));
  var worst = Object.keys(s.sectors || {}).sort(function (a, b) { return Math.abs(s.sectors[b].bias) - Math.abs(s.sectors[a].bias); })[0];
  if (worst && Math.abs(s.sectors[worst].bias) >= 1) lines.push(text("stations.vSector", { dir: globalThis.FlyingSites.DIRECTION_LABELS[worst], v: signed(s.sectors[worst].bias) }));
  return lines;
}
// En blokk med overskriften og linjene for `siteId`, eller null når datatjenesten ikke har noe for det. nearName:
// navnet på stasjonen når den står i nærheten og ikke på stedet, sagt under overskriften.
export function verifyBlock(data, siteId, nearName) {
  var s = data && data.sites && data.sites[siteId];
  var lines = verifyLines(s, data && data.days);
  if (!lines.length) return null;
  if (nearName) lines.unshift(text("stations.vNear", { name: nearName }));
  var box = make("div", "station-verify");
  box.appendChild(make("strong", "station-verify__title", text("stations.vTitle")));
  lines.forEach(function (l) { box.appendChild(make("span", null, l)); });
  // Hva tallene betyr, sammenbrettet.
  var help = make("details", "help-fold");
  help.appendChild(make("summary", null, text("help.howToRead")));
  help.appendChild(make("p", null, text("stations.vExplain")));
  box.appendChild(help);
  return box;
}
// Henter verifiseringen én gang (den endres to ganger i timen), og kaller done(data) når den har riktig form.
var verifyCache = {};
export function loadVerification(url, done) {
  if (!url || typeof fetch !== "function") return;
  if (!verifyCache[url]) {
    verifyCache[url] = fetch(url, { credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && d.dataset === "verification" && d.sites && typeof d.sites === "object" ? d : null; })
      .catch(function () { return null; });
  }
  verifyCache[url].then(function (d) { if (d) done(d); });
}

// Oppføringen til stasjonen for et flysted i nærheten ({ site, km }), eller null.
export function nearOf(item, siteId) {
  var list = Array.isArray(item.near) ? item.near : [];
  for (var k = 0; k < list.length; k++) if (list[k] && list[k].site === siteId && isNum(list[k].km)) return list[k];
  return null;
}
