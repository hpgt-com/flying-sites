// Tilstanden i adressen.
import { H, filter, sites, state } from "./state.js";
import { saveView } from "./map.js";
import { resetCard } from "./card.js";
import { setDirections, setFilter, setSuggest } from "./filters.js";
import { setSearch } from "./search.js";
import { setWind } from "./timeline.js";
import { update } from "./update.js";

// --- Tilstand i adressen ---
// Filtre, søk, vindtid og valgt sted lagres i adressen (#direction=W,NW&level=PP3&wind=3&q=solli&site=sollifjellet),
// så tilbakeknappen og delte lenker gir samme visning. replaceState, så hvert klikk ikke blir et steg i historikken.
export function writeHash() {
  var hash = H.hashFor({ filter: filter, windSlot: state.windSlot, windOn: !!(state.forecast && !state.stale), suggest: state.suggest, site: state.selectedId });
  history.replaceState(null, "", hash ? "#" + hash : location.pathname + location.search);
  saveView();
}

export function readHash() {
  var state = H.parseHash(location.hash);
  setDirections(state.directions);
  setFilter("level", state.level);
  setFilter("category", state.category);
  setWind(state.wind);
  setSuggest(state.suggest);
  setSearch(state.q);
  state.selectedId = sites.some(function (s) { return s.id === state.site; }) ? state.site : null;
  if (!state.selectedId) {
    resetCard();
  }
  update();
  writeHash(); // fjerner ukjente verdier fra adressen
}

window.addEventListener("hashchange", readHash);
