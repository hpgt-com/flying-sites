// Fargemodus og fargeblindvennlige farger.
import { safeImageUrl } from "./dom.js";
import { track } from "./track.js";

// --- Fargemodus ---
// Skriptet i <head> (base.njk) setter data-theme før siden tegnes. Her kobles knappene til, og
// siden følger med når enheten bytter mellom lyst og mørkt mens valget er «Auto».
var THEME_COLORS = { light: "#F3F5F4", dark: "#11191D" };
var darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

export function isDark() { return document.documentElement.getAttribute("data-theme") === "dark"; }

function applyTheme(choice) {
  var root = document.documentElement;
  var theme = choice === "dark" || (choice === "auto" && darkQuery && darkQuery.matches) ? "dark" : "light";
  var changed = root.getAttribute("data-theme") !== theme;
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-theme-choice", choice);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[theme]);
  // Bilder med egen mørk variant, som meteogrammet fra Yr. Den lyse adressen ligger i data-src-light.
  document.querySelectorAll("img[data-src-dark]").forEach(function (img) {
    if (!img.hasAttribute("data-src-light")) img.setAttribute("data-src-light", img.getAttribute("src"));
    var src = safeImageUrl(img.getAttribute(theme === "dark" ? "data-src-dark" : "data-src-light"));
    if (src && img.src !== src) img.src = src;
  });
  document.querySelectorAll(".theme-toggle button").forEach(function (b) {
    b.setAttribute("aria-pressed", String(b.getAttribute("data-theme-choice") === choice));
  });
  if (changed) document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: theme } }));
}

document.querySelectorAll(".theme-toggle").forEach(function (group) {
  group.addEventListener("click", function (ev) {
    var button = ev.target.closest("button[data-theme-choice]");
    if (!button) return;
    var choice = button.getAttribute("data-theme-choice");
    track("setting/theme/" + choice);
    try {
      if (choice === "auto") localStorage.removeItem("theme");
      else localStorage.setItem("theme", choice);
    } catch (e) {
      // privat modus eller blokkert lagring: valget gjelder bare denne siden
    }
    applyTheme(choice);
  });
});
if (darkQuery) {
  var onSystemChange = function () { if (document.documentElement.getAttribute("data-theme-choice") === "auto") applyTheme("auto"); };
  if (darkQuery.addEventListener) darkQuery.addEventListener("change", onSystemChange);
  else if (darkQuery.addListener) darkQuery.addListener(onSystemChange);
}
applyTheme(document.documentElement.getAttribute("data-theme-choice") || "auto");

// --- Fargeblindvennlige farger ---
// Bytter vindvurderingen til blå / gul / rødoransje / grå (Okabe–Ito). Lagres som «cvd» i nettleseren.
function applyCvd(on) {
  var root = document.documentElement;
  if (on) root.setAttribute("data-cvd", "on");
  else root.removeAttribute("data-cvd");
  document.querySelectorAll("[data-cvd-toggle]").forEach(function (b) { b.setAttribute("aria-checked", String(on)); });
}
document.querySelectorAll("[data-cvd-toggle]").forEach(function (button) {
  button.addEventListener("click", function () {
    var on = document.documentElement.getAttribute("data-cvd") !== "on";
    track("setting/colorblind/" + (on ? "on" : "off"));
    try {
      if (on) localStorage.setItem("cvd", "on");
      else localStorage.removeItem("cvd");
    } catch (e) {
      // blokkert lagring: valget gjelder bare denne siden
    }
    applyCvd(on);
  });
});
applyCvd(document.documentElement.getAttribute("data-cvd") === "on");
