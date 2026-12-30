// Bygge elementer med DOM-metoder, så ingen tekst tolkes som markup.
import { I18N } from "./text.js";

// --- Bygge elementer ---
// h("p", { class: "muted" }, "tekst", node): et element bygget med DOM-metoder, så ingen tekst tolkes som markup
// (klart for Trusted Types). svg() er det samme i SVG-navnerommet, frag() et fragment.
// Attributter som er null, undefined eller false, utelates; true gir et tomt attributt. Barn kan være strenger
// eller tall (tekst), noder, lister av dem, eller null, false og "" (utelates).
var SVG_NS = "http://www.w3.org/2000/svg";
export function append(parent, children) {
  children.forEach(function (c) {
    if (c == null || c === false || c === "") return;
    if (Array.isArray(c)) append(parent, c);
    else parent.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  });
  return parent;
}
function build(el, attrs, children) {
  Object.keys(attrs || {}).forEach(function (k) {
    var v = attrs[k];
    if (v != null && v !== false) el.setAttribute(k, v === true ? "" : String(v));
  });
  return append(el, children);
}
export function h(tag, attrs) { return build(document.createElement(tag), attrs, Array.prototype.slice.call(arguments, 2)); }
export function svg(tag, attrs) { return build(document.createElementNS(SVG_NS, tag), attrs, Array.prototype.slice.call(arguments, 2)); }
export function frag() { return append(document.createDocumentFragment(), Array.prototype.slice.call(arguments)); }

// L.divIcon uten innerHTML: options.content er en funksjon som gir innholdet i ikonet (en node, et fragment eller
// null), og kalles for hvert nye markørelement, så ingen node deles mellom markører. options.label er det en skjermleser
// får lest opp i stedet for innholdet, når det bare er et tall eller symboler. Andre valg som i L.divIcon.
var NodeIcon = null;
export function divIcon(options) {
  if (!NodeIcon) {
    NodeIcon = L.DivIcon.extend({
      createIcon: function (oldIcon) {
        var div = oldIcon && oldIcon.tagName === "DIV" ? oldIcon : document.createElement("div");
        var content = this.options.content ? this.options.content() : null;
        if (content) div.replaceChildren(content); else div.replaceChildren();
        if (this.options.label) {
          Array.prototype.forEach.call(div.children, function (el) { el.setAttribute("aria-hidden", "true"); });
          div.appendChild(h("span", { class: "visually-hidden" }, this.options.label));
        }
        this._setIconStyles(div, "icon");
        return div;
      },
    });
  }
  return new NodeIcon(options);
}

// Samme merking som external()-makroen i macros.njk, som et fragment.
export function externalMark() {
  return frag(lineIcon(16, 2, "external-icon", ["M7 17L17 7", "M8 7h9v9"]), h("span", { class: "visually-hidden" }, " " + (I18N.opensNewTab || "")));
}

// Bare https-adresser og adresser på dette nettstedet brukes som bildekilder, så et attributt ikke kan peke bildet
// til et annet skjema (javascript:, data:).
export function safeImageUrl(value) {
  if (!value) return "";
  try {
    var url = new URL(value, location.href);
    return url.protocol === "https:" || url.origin === location.origin ? url.href : "";
  } catch (e) {
    return "";
  }
}

// Et strekikon (24 × 24) med én sti per d.
export function lineIcon(size, strokeWidth, cls, paths) {
  return svg("svg", {
    class: cls, width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": strokeWidth,
    "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
  }, paths.map(function (d) { return svg("path", { d: d }); }));
}
