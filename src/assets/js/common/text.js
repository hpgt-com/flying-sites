// Tekster, tall og klokkeslett på sidespråket.

// --- Tekster ---
// Ordboken for sidespråket ligger i #i18n-data (base.njk, fra src/_i18n/<lang>.json): t("home.seeSite"),
// t("home.closeCard", { name: "Elgen" }). tn() velger entall eller flertall: tn("summary.places", 3).
export var I18N = readJson("i18n-data") || { meta: { decimal: ",", clockSep: "." }, directions: { labels: {} }, js: {} };
function fill(text, vars) {
  return String(text == null ? "" : text).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? vars[k] : m; });
}
export function lookup(path) {
  return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, I18N.js);
}
export function t(path, vars) {
  var value = lookup(path);
  return value == null ? path : fill(value, vars);
}
export function tn(path, n, vars) {
  var forms = lookup(path) || {};
  var v = vars || {};
  v.n = n;
  return fill(n === 1 ? forms.one : forms.other, v);
}

// Klokkeslettet i norsk tid med språkets skilletegn, «14.05» eller «14:05», for en ISO-tid eller millisekunder.
var osloClock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Oslo" });
export function clockText(time) {
  return osloClock.format(new Date(time)).replace(":", (I18N.meta && I18N.meta.clockSep) || ".");
}

// Tall med språkets desimaltegn (komma på norsk).
export function formatNumber(n, decimals) {
  return Number(n).toFixed(decimals || 0).replace(".", I18N.meta.decimal);
}

export function readJson(id) {
  var el = document.getElementById(id);
  return el ? JSON.parse(el.textContent) : null;
}
