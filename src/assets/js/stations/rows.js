// Vurderingen av en stasjon, og radene på værsiden og i Vær-fanen.
import { W, isNum, make, text } from "./base.js";
import { SHOW_MINUTES, ageMinutes, ageText, agoText, altitudeText, change, character, dirText, groups, isOld, signed, stationUrl, value } from "./data.js";
import { compass, launchText, siteInfo } from "./compass.js";

// --- Vurdering og tabellrader (værsiden og Vær-fanen) ---
// Vindreglene (src/_data/windRules.json), som siden gir: forsiden fra prognosedataene sine, værsiden
// fra sine egne.
var rules = null;
export function useRules(r) { rules = r || null; }
// Symbolet i hver vurderingsbrikke, så vurderingen ikke hviler på farge alene (som på forsiden).
var ICONS = { ok: "✓", maybe: "?", high: "!", no: "×" };

export function hasWind(item, now) { return !isOld(item, now) && !!item.wind && isNum(item.wind.speed); }
// Om vinden skal vises i tall, ferske og dempet gamle, til den er SHOW_MINUTES gammel. Ellers en strek.
export function showsWind(item, now) {
  var age = ageMinutes(item, now);
  return age !== null && age <= SHOW_MINUTES && !!item.wind && isNum(item.wind.speed);
}
// id-en til kortet for en stasjon på værsiden, «stasjon-490».
export function anchor(item) { return "stasjon-" + String(item.id).replace(/[^\w-]/g, ""); }

// En grov vurdering av den målte vinden, med de samme reglene som prognosen (wind.js): for en stasjon på et flysted
// mot startretningene og grensene til stedet; for en stasjon som ikke er det, bare styrken (for mye vind eller for
// kraftige kast), siden den uten startretninger ikke kan si at det kan passe. { rating, reasons } eller null.
export function assess(item, now) {
  if (!rules || !hasWind(item, now)) return null;
  var w = item.wind, site = siteInfo(item.site);
  var wind = { dir: w.dir, speed: w.speed, gust: isNum(w.gust) ? w.gust : null };
  if (site) return W().rateWind({ primary: site.primary || [], possible: site.possible || [], maxWind: site.maxWind == null ? null : site.maxWind, soarMinWind: site.soarMinWind == null ? null : site.soarMinWind }, wind, rules);
  if (!isNum(w.dir)) return null;
  var r = W().rateWind({ primary: globalThis.FlyingSites.DIRECTIONS, possible: [], maxWind: null }, wind, rules);
  return r.rating === "high" ? r : null;
}
export function ratingChip(r) {
  var el = make("span", "rating-chip rating-chip--" + r.rating);
  var icon = make("span", null, ICONS[r.rating]);
  icon.setAttribute("aria-hidden", "true");
  el.append(icon, document.createTextNode(W().RATINGS[r.rating].label));
  return el;
}

// Én stasjon som en rad, en lenke til `href` (kortet): vindrosen til stedet med den målte pilen, navnet,
// vurderingsbrikken, stedet, kilden, høyde og alder, retningen mot startretningene, og til høyre vinden (kast),
// endringen over `minutes` og hvor jevn vinden er. compact (Vær-fanen, omtrent like høy som stedskortene ved siden
// av): endringen uten perioden på skjermen (merknaden under listen oppgir den), så den høyre kolonnen holder seg smal.
export function row(item, now, minutes, href, compact) {
  var li = make("li");
  var a = make("a", "weather-row" + (hasWind(item, now) ? "" : " weather-row--old"));
  a.href = href;
  var site = siteInfo(item.site), w = item.wind || {};
  a.appendChild(compass(showsWind(item, now) ? w.dir : null, site));
  var rating = assess(item, now);
  if (rating) a.setAttribute("data-rating", rating.rating);
  var info = make("span", "weather-row__info");
  info.appendChild(make("strong", "weather-row__name", item.name));
  if (rating) info.appendChild(ratingChip(rating));
  // Kompakt: kilden og høyden overlates til værsiden, og retningen kommer ved siden av brikken (CSS).
  var sub = make("span", "weather-row__sub", (compact ? [site && site.name ? text("stations.site", { name: site.name }) : "", ageText(item, now)]
    : [site && site.name ? text("stations.site", { name: site.name }) : "", item.source || "", altitudeText(item), ageText(item, now)]).filter(Boolean).join(" · "));
  if (!compact) info.appendChild(sub);
  if (showsWind(item, now) && isNum(w.dir)) {
    var where = launchText(w.dir, site);
    info.appendChild(make("span", "weather-row__dir", dirText(w.dir) + (where ? " · " + where : "")));
  }
  if (compact) info.appendChild(sub);
  a.appendChild(info);
  if (showsWind(item, now)) {
    var fresh = hasWind(item, now);
    var ch = fresh ? change(item, minutes) : null, c = character(ch);
    var nums = make("span", "weather-row__nums");
    nums.appendChild(make("strong", "weather-row__wind", value(w.speed) + (isNum(w.gust) ? " (" + value(w.gust) + ")" : "")));
    if (ch && isNum(ch.speed)) {
      var full = text("stations.change", { v: signed(ch.speed), period: text("stations.period_" + minutes) });
      var changeEl = nums.appendChild(make("span", "weather-row__change", compact ? null : full));
      if (compact) {
        var shown = changeEl.appendChild(make("span", null, signed(ch.speed)));
        shown.setAttribute("aria-hidden", "true");
        changeEl.appendChild(make("span", "visually-hidden", full));
      }
    }
    if (c) nums.appendChild(make("span", "weather-row__char", text("stations.char_" + c.kind) + text("stations.trend_" + c.trend)));
    a.appendChild(nums);
  }
  li.appendChild(a);
  return li;
}

// Hvor langt (km) en stasjon er fra det nærmeste startstedet siden kjenner (sites-data), for rekkefølgen i
// tabellene; Infinity når det er ukjent, så de kommer sist.
function nearestKm(item, list) {
  if (!isNum(item.lat) || !isNum(item.lon)) return Infinity;
  return list.reduce(function (best, s) {
    if (!isNum(s.lat) || !isNum(s.lon)) return best;
    var d = Math.hypot((s.lat - item.lat) * 111.32, (s.lon - item.lon) * 111.32 * Math.cos(item.lat * Math.PI / 180));
    return Math.min(best, d);
  }, Infinity);
}

// METs og Trafikverkets stasjoner som hver sin lille sammenbrettede tabell rett etter `after` (radene med klubbens
// stasjoner i Vær-fanen og på værsiden): de er mange, og de sier lite om vinden på startstedene, så de får ingen kort.
// Tabellene fra forrige gang erstattes, og en som var åpen, forblir åpen. En kilde uten stasjoner får ingen tabell.
export function areaTables(after, items, now) {
  var parent = after.parentNode, g = groups(items), last = after;
  ["met", "se"].forEach(function (key) {
    var old = parent.querySelector(".met-stations[data-source=\"" + key + "\"]");
    var table = areaTable(g[key], key, now, !!old && old.open);
    if (old) old.remove();
    if (table) { last.after(table); last = table; }
  });
}

// Én rad per stasjon: navn og høyde, vinden (kast), retningen og når den ble målt. key: "met" eller "se", som velger
// tittelen og merknaden. Null uten stasjoner.
function areaTable(items, key, now, open) {
  var FS = globalThis.FlyingSites, launches = FS && FS.readJson ? FS.readJson("sites-data") || [] : [];
  var met = items.map(function (i) { return { item: i, km: nearestKm(i, launches) }; })
    .sort(function (a, b) { return a.km - b.km; }).map(function (e) { return e.item; });
  if (!met.length) return null;
  var box = make("details", "met-stations");
  box.setAttribute("data-source", key);
  box.open = open;
  box.appendChild(make("summary", null, text("stations." + key + "Title") + " (" + met.length + ")"));
  box.appendChild(make("p", "met-stations__note", text("stations." + key + "Note")));
  var table = box.appendChild(make("table", "met-stations__table"));
  var head = table.appendChild(make("thead")).appendChild(make("tr"));
  ["metStation", "metWind", "metDir", "metTime"].forEach(function (k) { head.appendChild(make("th", null, text("stations." + k))).scope = "col"; });
  var body = table.appendChild(make("tbody"));
  met.forEach(function (item) {
    var tr = body.appendChild(make("tr", hasWind(item, now) ? null : "met-stations__old"));
    var name = tr.appendChild(make("th", null, item.name));
    name.scope = "row";
    var alt = altitudeText(item);
    if (alt) name.appendChild(make("small", null, alt));
    var w = item.wind || {};
    var shows = showsWind(item, now);
    tr.appendChild(make("td", "met-stations__num", shows ? value(w.speed) + (isNum(w.gust) ? " (" + value(w.gust) + ")" : "") : "–"));
    tr.appendChild(make("td", null, shows ? dirText(w.dir) : ""));
    // Klokkeslettet og alderen under, så det er lett å se at en timesmåling er over en time gammel.
    var when = tr.appendChild(make("td", null, item.time ? W().formatClock(Date.parse(item.time)) : ""));
    if (item.time) when.appendChild(make("small", null, agoText(ageMinutes(item, now))));
  });
  return box;
}

// Navnet på stasjonen som en lenke til siden dens hos kilden, i en ny fane, som skjermlesere får beskjed om (slik
// external()-makroen gjør); bare navnet når kilden ikke har en slik side.
export function stationLink(item, cls) {
  var url = stationUrl(item);
  if (!url) return make("span", cls, item.name);
  var a = make("a", cls, item.name);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  a.appendChild(make("span", "visually-hidden", " " + (globalThis.FlyingSites.opensNewTab || "")));
  return a;
}
