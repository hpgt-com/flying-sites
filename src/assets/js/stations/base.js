// Det de andre modulene bygger på: tekstene, tallsjekken og elementene.

var SVG_NS = "http://www.w3.org/2000/svg";

export var text = function (key, vars) {
  var FS = globalThis.FlyingSites;
  return FS && FS.t ? FS.t(key, vars) : key;
};
export function useText(fn) { text = fn; }
export var W = function () { return globalThis.FlyingSitesWind; };

export var isNum = function (v) { return typeof v === "number" && Number.isFinite(v); };
export var okNum = function (v) { return v === null || isNum(v); };

// --- Tegning ---
export function make(tag, cls, content) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (content != null) n.textContent = content;
  return n;
}
export function svgEl(tag, attrs, parent) {
  var n = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
  if (parent) parent.appendChild(n);
  return n;
}
