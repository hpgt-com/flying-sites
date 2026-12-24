// Stedene, filtrene og tilstanden de andre modulene på forsiden deler.

// Det modulene deler og flere av dem endrer: varselet, det valgte tidspunktet og stedet, og hva listen viser. Hver
// verdi er forklart der den settes først.
export var state = {};

export var FS = window.FlyingSites;
// Logikken uten DOM (home-logic.js): søk, filtre, oppsummering, tekster og hashen.
export var H = window.FlyingSitesHome;
export var sites = FS.readJson("sites-data") || [];
// directions: vindretningene valgt i filterrosen. Et sted treffer når det passer for én av dem.
export var filter = { directions: [], level: "", category: "", q: "" };
export var MOBILE = window.matchMedia("(max-width: 1099px)");

// --- Søk på navn og sted (home-logic.js searchKey) ---
sites.forEach(function (site) {
  site.searchKeys = H.searchKeys(site);
  site.all = { primary: site.primary, possible: site.possible };
});

// Med en kategori valgt gjelder startstedene for den kategorien: SPG på Elgen starter bare NØ–SV, selv om
// PG starter i alle retninger. site.primary/possible byttes ut, så retningsfilteret, vindrosen og
// vindvurderingen bruker de samme retningene. Uten kategori, eller uten egne startsteder, gjelder hele stedet.
export function applyCategory() {
  sites.forEach(function (site) {
    var own = filter.category && site.byCategory && site.byCategory[filter.category];
    site.primary = own ? own.primary : site.all.primary;
    site.possible = own ? own.possible : site.all.possible;
  });
}
state.selectedId = null;
export var markers = {};

// "match", "unknown", "nowind" eller "no" for et sted mot filtrene og forslagsbryteren (home-logic.js matchSite).
state.suggest = false;
export function matches(site, assessment, windAssessed, ignoreSuggest) {
  return H.matchSite(site, filter, { suggest: state.suggest, assessment: assessment, windAssessed: windAssessed, ignoreSuggest: ignoreSuggest });
}
// Grupper som vises for seg nederst i listen og litt dempet i kartet.
export var WEAK = { unknown: true, nowind: true };

// --- Vindvurdering fra METs prognose ---
// Logikken ligger i wind.js. Her velges tidspunktet, og resultatet vises i kartet, listen og kortet.
export var W = window.FlyingSitesWind;
export var RATINGS = W.RATINGS;
export var fc = FS.readJson("forecast-data") || {};
export var rules = fc.rules;
state.forecast = fc.forecast || null;
// Er prognosen for gammel (det planlagte bygget har stoppet, eller siden er lagret i nettleseren),
// slås vindvurderingen av med en forklaring. Alderen sjekkes på nytt før hver vurdering, når du
// kommer tilbake til fanen og hvert minutt, så en fane som står åpen i timevis, ikke viser gamle vurderinger.
state.stale = false;
// Det valgte tidspunktet som timer fra nå ("0", "1" … så langt prognosen rekker), fra tidslinjen. "off" uten
// prognose, eller når den er for gammel.
state.windSlot = state.forecast ? "0" : "off";
state.windIndex = -1; // prognoseindeks for det valgte tidspunktet, settes av assessAll()
export var homeEl = document.querySelector(".home");
