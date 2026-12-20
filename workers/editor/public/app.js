// Redigeringsappen for flystedene (beslutning 0009). Ren JavaScript uten rammeverk, og all HTML bygges med DOM-metoder,
// aldri fra strenger (Trusted Types i _headers). Alt lagres som et forslag: Workeren (src/proposals.js) sjekker reglene
// og lager en pull request. Feltene følger docs/site-files.md; tekstene på engelsk følger lib/translations.js.
(function () {
  "use strict";

  var main = document.getElementById("main");
  var me = null, index = null, codes = null;
  var map = null;

  // --- Små hjelpere ---

  function h(tag, attrs) {
    var el = document.createElement(tag);
    for (var k in attrs || {}) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { add(el, c); });
    else el.append(child.nodeType ? child : String(child));
  }
  function api(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: "same-origin",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.status = r.status; d.okay = r.ok; return d; });
    });
  }
  var onScrollHandler = null;
  function show() {
    if (map) { map.remove(); map = null; }
    if (onScrollHandler) { window.removeEventListener("scroll", onScrollHandler); onScrollHandler = null; }
    main.classList.remove("main--wide");
    onMainChange = null;
    main.replaceChildren();
    add(main, Array.prototype.slice.call(arguments));
    main.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }
  function status(el, kind, text, list) {
    el.replaceChildren(text, list && list.length ? h("ul", { class: "errors" }, list.map(function (e) { return h("li", null, e); })) : null);
    el.className = "status status--" + kind;
    el.hidden = false;
  }
  var isApprover = function () { return me && (me.role === "owner" || me.role === "approver"); };
  var ROLE = { owner: "eier", approver: "godkjenner", editor: "redaktør" };
  var DIR_NAMES = { N: "N", NE: "NØ", E: "Ø", SE: "SØ", S: "S", SW: "SV", W: "V", NW: "NV" };
  var round = function (n) { return Math.round(n * 1e5) / 1e5; };
  var num = function (v) { return v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); };
  var today = function () { return new Date().toISOString().slice(0, 10); };

  // Et felt koblet til obj[key]. type: text, textarea, md, number, select, checkbox.
  function field(label, obj, key, opt) {
    opt = opt || {};
    var type = opt.type || "text";
    var input;
    var set = function (v) {
      if (v === "" || v === null) { if (opt.keepEmpty) obj[key] = v === null ? null : ""; else delete obj[key]; }
      else obj[key] = v;
      if (opt.onchange) opt.onchange(v);
    };
    if (type === "select") {
      input = h("select", { onchange: function () { set(input.value === "" ? null : input.value); } },
        (opt.options || []).map(function (o) { return h("option", { value: o[0] }, o[1]); }));
      input.value = obj[key] == null ? "" : String(obj[key]);
    } else if (type === "checkbox") {
      input = h("input", { type: "checkbox", checked: !!obj[key], onchange: function () { set(input.checked ? true : opt.falseValue === undefined ? null : opt.falseValue); } });
      return h("label", { class: "field field--row" }, input, h("span", null, label));
    } else if (type === "textarea" || type === "md") {
      input = h("textarea", { class: type === "md" ? "md" : null, value: obj[key] == null ? "" : obj[key], oninput: function () { set(input.value); } });
    } else {
      input = h("input", { type: type, step: opt.step, min: opt.min, max: opt.max, list: opt.list, value: obj[key] == null ? "" : obj[key],
        oninput: function () { set(type === "number" ? num(input.value) : input.value); } });
    }
    if (opt.ref) opt.ref(input);
    // De engelske feltene skjules til man slår på «Vis engelsk» (klassen lang-en), så skjemaet blir halvparten så bredt.
    var isEn = opt.en || /engelsk/i.test(label);
    return h("label", { class: "field" + (isEn ? " lang-en" : "") }, h("span", null, label), input, opt.hint ? h("small", { class: "hint" }, opt.hint) : null);
  }

  // --- Oppstart og meny ---

  function nav() {
    var links = [h("a", { href: "#/" }, "Steder"), h("a", { href: "#/flere" }, "Flere steder"), h("a", { href: "#/nytt" }, "Nytt sted")];
    if (me.role === "owner") links.push(h("a", { href: "#/personer" }, "Personer"), h("a", { href: "#/logg" }, "Logg"));
    links.push(h("a", { href: "/cdn-cgi/access/logout" }, "Logg ut"));
    document.getElementById("nav").replaceChildren.apply(document.getElementById("nav"), links);
    document.getElementById("who").textContent = me.email + " · " + ROLE[me.role] + (me.regions.length ? " (" + me.regions.join(", ") + ")" : "");
  }

  // Ulagrede endringer i skjemaet: spør før man går fra dem (en annen side i appen, eller å lukke fanen).
  var dirty = function () { return false; };
  // Skjemaet som er åpent, får vite om alle endringer i det (én lytter på main, så de ikke hoper seg opp).
  var onMainChange = null;
  ["input", "change", "click"].forEach(function (t) { main.addEventListener(t, function () { if (onMainChange) onMainChange(); }); });
  var lastHash = location.hash;
  window.addEventListener("beforeunload", function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });
  function onHash() {
    if (dirty() && !window.confirm("Du har endringer som ikke er sendt. Vil du gå fra dem?")) { history.replaceState(null, "", lastHash || "#/"); return; }
    dirty = function () { return false; };
    lastHash = location.hash;
    route();
  }

  function route() {
    var hash = location.hash.replace(/^#/, "") || "/";
    var m;
    if (hash === "/") return home();
    if (hash === "/nytt") return editSite(null);
    if (hash === "/flere") return bulk();
    if ((m = /^\/sted\/([a-z0-9-]+)$/.exec(hash))) return editSite(m[1]);
    if (hash === "/personer" && me.role === "owner") return people();
    if (hash === "/logg" && me.role === "owner") return log();
    show(h("p", null, "Fant ikke siden. ", h("a", { href: "#/" }, "Til listen")));
  }

  Promise.all([api("GET", "/api/me"), fetch("sites.json").then(function (r) { return r.json(); })]).then(function (r) {
    if (!r[0].okay) { show(h("h1", null, "Ingen tilgang"), h("p", null, r[0].error || "Prøv igjen senere.")); return; }
    me = r[0]; index = r[1]; codes = index.codes;
    nav();
    if (!me.github) main.before(h("p", { class: "main status status--info" }, "Koblingen til GitHub er ikke satt opp ennå, så forslag kan ikke sendes."));
    window.addEventListener("hashchange", onHash);
    route();
  }).catch(function () { show(h("h1", null, "Appen kunne ikke starte"), h("p", null, "Last siden på nytt.")); });

  // --- Listen ---

  function home() {
    var q = h("input", { type: "search", placeholder: "Søk på navn, region eller kommune", "aria-label": "Søk" });
    var list = h("ul", { class: "sites" });
    var draw = function () {
      var s = q.value.trim().toLowerCase();
      list.replaceChildren.apply(list, index.sites.filter(function (x) {
        return !s || (x.name + " " + x.region + " " + x.municipality + " " + x.id).toLowerCase().indexOf(s) >= 0;
      }).map(function (x) {
        return h("li", null, h("a", { class: "site-row", href: "#/sted/" + x.id },
          h("span", { class: "site-row__name" }, h("strong", null, x.name), h("small", null, [x.municipality, x.region].filter(Boolean).join(" · "))),
          h("span", { class: "badge badge--" + x.status }, x.status === "reviewed" ? "gjennomgått" : "kladd"),
          h("span", { class: "site-row__go", "aria-hidden": "true" }, "›")));
      }));
    };
    q.addEventListener("input", draw);
    draw();
    var open = h("div", null, h("p", { class: "hint" }, "Henter åpne forslag …"));
    show(h("h1", null, "Flysteder"),
      h("section", { class: "card" }, h("h2", null, "Åpne forslag"), open),
      h("section", { class: "card" }, h("h2", null, "Alle steder (" + index.sites.length + ")",
        h("a", { class: "card__link", href: "#/flere" }, "Endre flere steder samtidig")),
        h("p", { class: "hint" }, "Listen er fra siste publisering av appen. Et sted hentes alltid fra main når du åpner det."), q, list));
    api("GET", "/api/proposals").then(function (d) {
      if (!d.okay) { open.replaceChildren(h("p", { class: "hint" }, d.error || "Kunne ikke hente forslagene.")); return; }
      open.replaceChildren(d.proposals.length ? h("ul", null, d.proposals.map(function (p) {
        return h("li", null, h("a", { href: p.url, target: "_blank", rel: "noopener" }, "#" + p.number + " " + p.title));
      })) : h("p", { class: "hint" }, "Ingen åpne forslag."));
    });
  }

  // --- Flere steder ---

  // De samme få feltene på mange steder i ett forslag: nivå, kategorier, kursplass, region og (godkjennere) status.
  // Verdiene i tabellen er fra siste publisering av appen (sites.json), og Workeren sjekker at de fortsatt står på main.
  var BULK_NAMES = { level: "nivå", categories: "kategorier", training_site: "kursplass", region: "region", status: "status" };
  var bulkShow = function (k, v) {
    if (k === "status") return v === "reviewed" ? "gjennomgått" : "kladd";
    if (k === "training_site") return v ? "ja" : "nei";
    if (Array.isArray(v)) return v.length ? v.map(catName).join(", ") : "–";
    return v === null || v === undefined || v === "" ? "–" : String(v);
  };
  function catName(c) { return c === "WINCH" ? "Vinsj" : c; }
  function sameVal(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }

  function bulk() {
    var keys = ["level", "categories", "training_site", "region"].concat(isApprover() ? ["status"] : []);
    var covers = function (x) { return !me.regions.length || me.regions.indexOf(x.region) >= 0; };
    var rows = index.sites.filter(covers).map(function (x) {
      var orig = {};
      keys.forEach(function (k) { orig[k] = x[k] === undefined ? null : x[k]; });
      return { id: x.id, name: x.name, municipality: x.municipality, orig: orig, next: {}, picked: false, el: null };
    });
    var byId = {};
    rows.forEach(function (r) { byId[r.id] = r; });
    var val = function (r, k) { return k in r.next ? r.next[k] : r.orig[k]; };
    var setVal = function (r, k, v) { if (sameVal(v, r.orig[k])) delete r.next[k]; else r.next[k] = v; };
    var edited = function () { return rows.filter(function (r) { return Object.keys(r.next).length; }); };

    // Filtrene.
    var q = h("input", { type: "search", placeholder: "Søk på navn eller kommune", "aria-label": "Søk", oninput: draw });
    var opts = function (list, first) { return [h("option", { value: "" }, first)].concat(list.map(function (o) { return h("option", { value: o[0] }, o[1]); })); };
    var regions = index.regions.filter(function (r) { return !me.regions.length || me.regions.indexOf(r) >= 0; });
    var fRegion = h("select", { "aria-label": "Region", onchange: draw }, opts(regions.map(function (r) { return [r, r]; }), "Alle regioner"));
    var fLevel = h("select", { "aria-label": "Nivå", onchange: draw }, opts([["-", "Uten nivå"]].concat(codes.LEVELS.map(function (l) { return [l, l]; })), "Alle nivåer"));
    var fChanged = h("label", { class: "field--row filter-changed" }, h("input", { type: "checkbox", onchange: draw }), h("span", null, "Bare endrede"));
    var visible = function (r) {
      var s = q.value.trim().toLowerCase();
      if (s && (r.name + " " + r.municipality + " " + r.id).toLowerCase().indexOf(s) < 0) return false;
      if (fRegion.value && val(r, "region") !== fRegion.value) return false;
      if (fLevel.value && (fLevel.value === "-" ? val(r, "level") : val(r, "level") !== fLevel.value)) return false;
      if (fChanged.querySelector("input").checked && !Object.keys(r.next).length) return false;
      return true;
    };

    // Tabellen.
    var all = h("input", { type: "checkbox", "aria-label": "Velg alle som vises", onchange: function () {
      rows.forEach(function (r) { if (visible(r)) r.picked = all.checked; });
      draw();
    } });
    var tbody = h("tbody");
    function cell(r, k) {
      var v = val(r, k), was = r.orig[k], ch = k in r.next;
      var td = h("td", { class: "bulk__cell" + (ch ? " is-changed" : ""), "data-key": k });
      if (k === "level") {
        var sel = h("select", { "aria-label": "Nivå for " + r.name, onchange: function () { setVal(r, "level", sel.value || null); changed(); } },
          opts(codes.LEVELS.map(function (l) { return [l, l]; }), "–"));
        sel.value = v || "";
        td.append(sel);
      } else if (k === "training_site") {
        td.append(h("input", { type: "checkbox", checked: !!v, "aria-label": "Kursplass: " + r.name, onchange: function (e) { setVal(r, "training_site", e.target.checked); changed(); } }));
      } else td.append(k === "status" ? h("span", { class: "badge badge--" + v }, bulkShow(k, v)) : bulkShow(k, v));
      if (ch) td.append(h("small", { class: "bulk__was" }, "var " + bulkShow(k, was)));
      return td;
    }
    function draw() {
      var shown = rows.filter(visible);
      tbody.replaceChildren.apply(tbody, shown.map(function (r) {
        var pick = h("input", { type: "checkbox", checked: r.picked, "aria-label": "Velg " + r.name, onchange: function (e) { r.picked = e.target.checked; tr.classList.toggle("is-picked", r.picked); counts(); } });
        var tr = h("tr", { class: (r.picked ? "is-picked" : "") + (Object.keys(r.next).length ? " is-edited" : ""), "data-id": r.id },
          h("td", { class: "bulk__pick" }, pick),
          h("th", { scope: "row" }, h("a", { href: "#/sted/" + r.id }, r.name), r.municipality ? h("small", null, r.municipality) : null),
          keys.map(function (k) { return cell(r, k); }));
        r.el = tr;
        return tr;
      }));
      if (!shown.length) tbody.append(h("tr", null, h("td", { colspan: keys.length + 2, class: "hint" }, "Ingen steder passer filteret.")));
      all.checked = shown.length > 0 && shown.every(function (r) { return r.picked; });
      counts();
    }

    // «Sett for valgte»: verdiene settes på de valgte stedene, og vises i tabellen før noe sendes.
    var picked = function () { return rows.filter(function (r) { return r.picked; }); };
    var sLevel = h("select", { "aria-label": "Sett nivå" }, opts([["-", "Ingen"]].concat(codes.LEVELS.map(function (l) { return [l, l]; })), "Nivå: uendret"));
    var sAdd = h("select", { "aria-label": "Legg til kategori" }, opts(codes.CATEGORIES.map(function (c) { return [c, catName(c)]; }), "Legg til kategori"));
    var sDel = h("select", { "aria-label": "Fjern kategori" }, opts(codes.CATEGORIES.map(function (c) { return [c, catName(c)]; }), "Fjern kategori"));
    var sTrain = h("select", { "aria-label": "Sett kursplass" }, opts([["ja", "Kursplass: ja"], ["nei", "Kursplass: nei"]], "Kursplass: uendret"));
    var sRegion = h("select", { "aria-label": "Sett region" }, opts(regions.map(function (r) { return [r, r]; }), "Region: uendret"));
    var sStatus = isApprover() ? h("select", { "aria-label": "Sett status" }, opts([["draft", "Kladd"], ["reviewed", "Gjennomgått"]], "Status: uendret")) : null;
    var pickedInfo = h("span", { class: "hint", role: "status" });
    var applyBtn = h("button", { type: "button", class: "primary", onclick: function () {
      var list = picked();
      list.forEach(function (r) {
        if (sLevel.value) setVal(r, "level", sLevel.value === "-" ? null : sLevel.value);
        if (sAdd.value || sDel.value) {
          var cats = (val(r, "categories") || []).slice();
          if (sAdd.value && cats.indexOf(sAdd.value) < 0) cats.push(sAdd.value);
          if (sDel.value) cats = cats.filter(function (c) { return c !== sDel.value; });
          cats.sort(function (a, b) { return codes.CATEGORIES.indexOf(a) - codes.CATEGORIES.indexOf(b); });
          setVal(r, "categories", cats);
        }
        if (sTrain.value) setVal(r, "training_site", sTrain.value === "ja");
        if (sRegion.value) setVal(r, "region", sRegion.value);
        if (sStatus && sStatus.value) setVal(r, "status", sStatus.value);
      });
      [sLevel, sAdd, sDel, sTrain, sRegion, sStatus].forEach(function (s) { if (s) s.value = ""; });
      changed();
    } }, "Bruk på valgte");
    var undoBtn = h("button", { type: "button", class: "ghost", onclick: function () {
      picked().forEach(function (r) { r.next = {}; });
      changed();
    } }, "Angre for valgte");
    function counts() {
      var n = picked().length;
      pickedInfo.textContent = n ? n + " valgt" : "Velg steder i tabellen";
      applyBtn.disabled = !n;
      undoBtn.disabled = !n || !picked().some(function (r) { return Object.keys(r.next).length; });
    }

    // Det som sendes: en linje per sted, og ett forslag for alle.
    var reviewBox = h("div", { class: "review-box", "aria-label": "Det du har endret" });
    var summary = h("textarea", { rows: 2, placeholder: "For eksempel: Nivå etter vurderingen på klubbmøtet i desember", "aria-label": "Hva og hvorfor" });
    var source = h("input", { type: "text", placeholder: "Valgfritt: hvor opplysningene kommer fra", "aria-label": "Kilde" });
    var msg = h("div", { class: "status", hidden: true, role: "status" });
    var sendBtn = h("button", { type: "button", class: "primary", onclick: send }, "Send forslag");
    var barText = h("span", { class: "sendbar__text", role: "status" }, "Ingen endringer ennå.");
    var barButton = h("button", { type: "button", class: "primary", disabled: true, onclick: function () {
      document.getElementById("bulk-send").scrollIntoView({ block: "start" });
      summary.focus({ preventScroll: true });
    } }, "Se over og send");
    var sendbar = h("div", { class: "sendbar" }, h("div", { class: "sendbar__inner" }, h("span", { class: "sendbar__info" }, barText), barButton));

    function changed() {
      draw();
      var list = edited();
      var n = list.length;
      reviewBox.replaceChildren(n ? h("ul", { class: "bulk__review" }, list.map(function (r) {
        return h("li", null, h("strong", null, r.name), ": ", Object.keys(r.next).map(function (k) {
          return BULK_NAMES[k] + " " + bulkShow(k, r.orig[k]) + " → " + bulkShow(k, r.next[k]);
        }).join(", "));
      })) : h("p", { class: "hint" }, "Ingenting er endret ennå. Velg steder og bruk «Sett for valgte», eller endre nivået direkte i tabellen."));
      var fields = {};
      list.forEach(function (r) { Object.keys(r.next).forEach(function (k) { fields[BULK_NAMES[k]] = true; }); });
      barText.textContent = n ? "Endret på " + n + (n === 1 ? " sted: " : " steder: ") + Object.keys(fields).join(", ") : "Ingen endringer ennå.";
      barButton.disabled = !n;
      sendBtn.disabled = !n;
      sendbar.classList.toggle("sendbar--dirty", n > 0);
      if (n && !summary.dataset.touched) summary.value = "Endret " + Object.keys(fields).join(" og ") + " på " + n + (n === 1 ? " sted" : " steder") + ": ";
      if (!n && !summary.dataset.touched) summary.value = "";
    }
    summary.addEventListener("input", function () { summary.dataset.touched = "1"; });
    dirty = function () { return edited().length > 0; };

    function send() {
      var list = edited();
      if (list.length > 40) { status(msg, "error", "Høyst 40 steder i ett forslag. Send dem i flere omganger."); return; }
      sendBtn.disabled = true;
      status(msg, "info", "Sender …");
      api("POST", "/api/bulk", {
        summary: summary.value, source: source.value,
        changes: list.map(function (r) {
          var expect = {};
          Object.keys(r.next).forEach(function (k) { expect[k] = r.orig[k]; });
          return { id: r.id, set: r.next, expect: expect };
        }),
      }).then(function (d) {
        sendBtn.disabled = false;
        if (d.okay) {
          rows.forEach(function (r) { r.next = {}; r.picked = false; });
          summary.value = ""; delete summary.dataset.touched; source.value = "";
          changed();
          msg.replaceChildren("Forslaget er sendt for " + d.count + " steder: ", h("a", { href: d.url, target: "_blank", rel: "noopener" }, "pull request #" + d.number), ". Det publiseres når det er godkjent.");
          msg.className = "status status--ok"; msg.hidden = false;
          return;
        }
        // Endret på main: verdiene oppdateres, og det som nå er likt, er ikke lenger en endring.
        (d.conflicts || []).forEach(function (c) {
          var r = byId[c.id];
          if (!r) return;
          keys.forEach(function (k) { if (k in c.current) { r.orig[k] = c.current[k]; if (k in r.next && sameVal(r.next[k], r.orig[k])) delete r.next[k]; } });
        });
        if (d.conflicts) changed();
        status(msg, "error", d.error || "Forslaget kunne ikke sendes.", d.errors);
      }, function () { sendBtn.disabled = false; status(msg, "error", "Fikk ikke kontakt. Prøv igjen."); });
    }

    var head = h("tr", null, h("th", { class: "bulk__pick" }, all), h("th", { scope: "col" }, "Sted"),
      keys.map(function (k) { return h("th", { scope: "col" }, BULK_NAMES[k][0].toUpperCase() + BULK_NAMES[k].slice(1)); }));
    show(h("div", { class: "page-head" }, h("h1", null, "Endre flere steder")),
      h("p", { class: "hint" }, "Velg stedene, sett verdiene, og send alt som ett forslag. Retninger, farer, posisjoner og tekst endres på hvert sted for seg."),
      h("section", { class: "card bulk" },
        h("div", { class: "bulk__filters" }, q, fRegion, fLevel, fChanged),
        h("div", { class: "bulk__set", role: "group", "aria-label": "Sett for valgte" },
          h("strong", null, "Sett for valgte"), sLevel, sAdd, sDel, sTrain, sRegion, sStatus, applyBtn, undoBtn, pickedInfo),
        h("div", { class: "bulk__scroll" }, h("table", { class: "bulk__table" }, h("thead", null, head), tbody))),
      h("section", { class: "card", id: "bulk-send" }, h("h2", null, "Send"), reviewBox,
        h("label", { class: "field" }, h("span", null, "Hva og hvorfor"), summary),
        h("label", { class: "field" }, h("span", null, "Kilde"), source),
        h("div", { class: "actions" }, sendBtn), msg),
      sendbar);
    changed();
  }

  // --- Ett sted ---

  var LISTS = {
    landings: { title: "Landinger", one: "Landing", en: ["name"], point: "landing" },
    parking: { title: "Parkering", one: "Parkering", en: ["name"], point: "parking" },
    launches: { title: "Starter", one: "Start", en: ["text"] },
    hazards: { title: "Farer", one: "Fare", en: ["title", "text"] },
    links: { title: "Lenker", one: "Lenke", en: ["title", "text"] },
  };

  function slug(name) {
    return name.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  }

  // Skjemaet er delt i deler, og bare én vises om gangen (menyen til venstre, eller øverst på mobil). Hver del har id, så
  // endringene kan merkes i menyen.
  // Delene følger stedssiden: toppen (navnet, nøkkeltallene og vindrosen), teksten, «Før du starter», «Start og landing»,
  // «Adkomst» og «Lenker».
  var SECTIONS = [["topp", "Toppen"], ["tekst", "Tekst"], ["farer", "Før du starter"], ["start", "Start og landing"],
    ["adkomst", "Adkomst"], ["lenker", "Lenker"], ["bilder", "Bilder"], ["send", "Send"]];
  function titleOfSection(sid) { var x = SECTIONS.filter(function (y) { return y[0] === sid; })[0]; return x && x[1]; }
  function section(sid, title, intro) {
    var kids = Array.prototype.slice.call(arguments, 3);
    return h("section", { class: "panel", id: sid, "data-section": sid, "aria-labelledby": sid + "-h" },
      h("header", { class: "panel__head" }, h("h2", { id: sid + "-h" }, title, h("span", { class: "changed-tag", hidden: true }, "Endret")),
        intro ? h("p", { class: "hint" }, intro) : null),
      kids);
  }

  // Endringer som ikke er sendt, lagres i nettleseren mens man skriver, så de ikke går tapt om man går fra stedet, lukker
  // fanen eller mister nettet. De hentes fram neste gang stedet åpnes, så lenge stedet ikke er endret på main i mellomtiden.
  var store = {
    key: function (id) { return "editor-draft:" + (id || "nytt"); },
    get: function (id) { try { return JSON.parse(window.localStorage.getItem(store.key(id)) || "null"); } catch (e) { return null; } },
    set: function (id, v) { try { window.localStorage.setItem(store.key(id), JSON.stringify(v)); return true; } catch (e) { return false; } },
    drop: function (id) { try { window.localStorage.removeItem(store.key(id)); } catch (e) { /* privat modus */ } },
  };
  function withDraft(id, site) {
    var d = store.get(id);
    if (!d) return site;
    if (JSON.stringify(d.base) !== JSON.stringify(site.base)) { site.staleDraft = d; return site; }
    site.draft = d;
    return site;
  }

  function editSite(id) {
    if (!id) return form(null, withDraft(null, { nb: { data: { name: "", id: "", status: "draft", region: me.regions.length === 1 ? me.regions[0] : "", municipality: "", categories: ["PG"],
      wind_directions: { primary: [], possible: [] }, launch: { lat: 68.8, lon: 16.5, source: "manual" }, landings: [], parking: [], hazards: [], launches: [] },
      body: "Kort om stedet.\n\n## Start\n\n## Landing\n" }, en: { data: {}, body: "" }, base: { nb: null, en: null } }));
    show(h("p", null, "Henter stedet fra main …"));
    api("GET", "/api/site?id=" + encodeURIComponent(id)).then(function (d) {
      if (!d.okay) { show(h("h1", null, "Kunne ikke åpne stedet"), h("p", null, d.error || "")); return; }
      form(id, withDraft(id, d));
    });
  }

  // Tomme lister og sett med nøkler som skjemaet la til, men som ikke stod i filen, fjernes igjen, så filen ikke endres
  // bare fordi den ble åpnet.
  function isEmpty(v) {
    if (Array.isArray(v)) return !v.length;
    if (v && typeof v === "object") return Object.keys(v).every(function (k) { return isEmpty(v[k]); });
    return v === "" || v === null || v === undefined;
  }
  function prune(obj, keep) {
    Object.keys(obj).forEach(function (k) { if (keep.indexOf(k) < 0 && isEmpty(obj[k])) delete obj[k]; });
  }

  // --- Forhåndsvisningen av stedssiden ---
  // Den samme oppbyggingen og de samme klassene som src/_includes/site.njk, så nettstedets stilark gir det samme
  // utseendet. Bare det som kommer fra stedsfilen: ikke kart, vær, luftrom, bilder eller flyturer.

  // Markdown til DOM (ikke HTML-tekst, på grunn av Trusted Types): avsnitt, ###-overskrifter, lister, fet, kursiv og lenker.
  function mdInline(text) {
    var out = [], re = /(\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_|\[([^\]]+)\]\(([^)\s]+)\))/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[2]) out.push(h("strong", null, m[2]));
      else if (m[3] || m[4]) out.push(h("em", null, m[3] || m[4]));
      else out.push(h("a", { href: /^https?:\/\//.test(m[6]) ? m[6] : "#", target: "_blank", rel: "noopener" }, m[5]));
      last = re.lastIndex;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  function mdBlocks(md) {
    var out = [], para = [], list = null;
    var flush = function () {
      if (para.length) out.push(h("p", null, mdInline(para.join(" "))));
      para = [];
      if (list) out.push(list);
      list = null;
    };
    String(md || "").split("\n").forEach(function (line) {
      var t = line.trim(), m;
      if (!t) { flush(); return; }
      if ((m = /^#{3,6}\s+(.*)$/.exec(t))) { flush(); out.push(h("h4", null, mdInline(m[1]))); return; }
      if ((m = /^[-*]\s+(.*)$/.exec(t)) || (m = /^\d+\.\s+(.*)$/.exec(t))) {
        if (para.length) { out.push(h("p", null, mdInline(para.join(" ")))); para = []; }
        list = list || h(/^\d/.test(t) ? "ol" : "ul");
        list.append(h("li", null, mdInline(m[1])));
        return;
      }
      if (list) { out.push(list); list = null; }
      para.push(t);
    });
    flush();
    return out;
  }
  // Innledningen og avsnittene (## Start, ## Landing …), som filteret section i eleventy.config.js.
  function mdSections(md) {
    var parts = { intro: [] }, cur = "intro";
    String(md || "").split("\n").forEach(function (line) {
      var m = /^##\s+(.*)$/.exec(line.trim());
      if (m) { cur = m[1].trim().toLowerCase(); parts[cur] = []; return; }
      parts[cur].push(line);
    });
    Object.keys(parts).forEach(function (k) { parts[k] = parts[k].join("\n").trim(); });
    return parts;
  }
  var ROSE_PATHS = ["M58.8 21.7 A62 62 0 0 1 101.2 21.7 L85.5 65.0 A16 16 0 0 0 74.5 65.0Z", "M106.2 23.8 A62 62 0 0 1 136.2 53.8 L94.5 73.2 A16 16 0 0 0 86.8 65.5Z",
    "M138.3 58.8 A62 62 0 0 1 138.3 101.2 L95.0 85.5 A16 16 0 0 0 95.0 74.5Z", "M136.2 106.2 A62 62 0 0 1 106.2 136.2 L86.8 94.5 A16 16 0 0 0 94.5 86.8Z",
    "M101.2 138.3 A62 62 0 0 1 58.8 138.3 L74.5 95.0 A16 16 0 0 0 85.5 95.0Z", "M53.8 136.2 A62 62 0 0 1 23.8 106.2 L65.5 86.8 A16 16 0 0 0 73.2 94.5Z",
    "M21.7 101.2 A62 62 0 0 1 21.7 58.8 L65.0 74.5 A16 16 0 0 0 65.0 85.5Z", "M23.8 53.8 A62 62 0 0 1 53.8 23.8 L73.2 65.5 A16 16 0 0 0 65.5 73.2Z"];
  var DIR_ORDER = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  function dirType(wd, code) { return (wd.primary || []).indexOf(code) >= 0 ? "primary" : (wd.possible || []).indexOf(code) >= 0 ? "possible" : "none"; }
  function previewRose(wd, size) {
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    [["class", "rose"], ["width", size], ["height", size], ["viewBox", "-12 -12 184 184"], ["aria-hidden", "true"]].forEach(function (a) { svg.setAttribute(a[0], a[1]); });
    DIR_ORDER.forEach(function (code, i) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("d", ROSE_PATHS[i]); p.setAttribute("class", "sector sector--" + dirType(wd, code));
      svg.append(p);
    });
    var c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", "80"); c.setAttribute("cy", "80"); c.setAttribute("r", "9"); c.setAttribute("class", "rose__center");
    svg.append(c);
    [["N", 80, 2], ["S", 80, 168], ["W", -4, 85], ["E", 164, 85]].forEach(function (l) {
      var t = document.createElementNS(NS, "text");
      t.setAttribute("x", l[1]); t.setAttribute("y", l[2]); t.setAttribute("text-anchor", "middle"); t.textContent = DIR_NAMES[l[0]];
      svg.append(t);
    });
    return svg;
  }
  function previewPage(d, body, isNew) {
    var wd = d.wind_directions || {}, md = mdSections(body), elev = d.elevation || {}, acc = d.access || {};
    var missing = function (text) { return h("span", { class: "missing" }, text); };
    var diff = elev.launch_masl != null && elev.landing_masl != null ? elev.launch_masl - elev.landing_masl : null;
    var notReviewed = d.status !== "reviewed";
    var launches = (d.launches || []).filter(function (l) { return (l.directions || []).length || l.text; });
    return [
      h("section", { class: "hero hero--plain" },
        h("span", { class: "hero__back" }, "‹ Alle flysteder"),
        (wd.primary || []).length ? h("div", { class: "hero__rose" }, previewRose(wd, 104)) : null,
        h("div", { class: "hero__text" },
          d.municipality || d.region ? h("span", { class: "hero__eyebrow" }, d.municipality || d.region) : null,
          h("h1", null, d.name || (isNew ? "Nytt flysted" : "")),
          h("ul", { class: "hero__chips" },
            elev.launch_masl ? h("li", null, elev.launch_masl + " moh.") : null,
            diff ? h("li", null, diff + " m ned") : null,
            d.level ? h("li", null, d.level) : h("li", { class: "hero__chip--muted" }, "Nivå ikke satt"),
            (d.categories || []).length ? h("li", null, d.categories.map(catName).join(" · ")) : null,
            d.training_site ? h("li", null, "Kursplass") : null,
            d.season ? h("li", null, d.season) : null,
            notReviewed ? h("li", { class: "hero__chip--warn" }, "Ikke gjennomgått") : null))),
      h("div", { class: "site-page__body" },
        md.intro ? h("div", { class: "lead" }, mdBlocks(md.intro)) : null,
        h("section", { class: "block block--notice" + ((d.hazards || []).length ? "" : " block--notice-empty") },
          h("h2", null, h("span", { class: "notice-icon", "aria-hidden": "true" }, "!"), "Før du starter"),
          (d.hazards || []).length ? d.hazards.map(function (z) { return h("div", { class: "hazard" }, h("strong", null, z.title || ""), h("span", null, z.text || "")); })
            : h("p", null, notReviewed ? "Stedet er ikke gjennomgått, så det kan finnes farer som ikke står her." : "Ingen spesielle farer registrert for stedet.")),
        h("section", { class: "block block--launch" },
          h("h2", null, "Start og landing"),
          h("h3", null, "Start"),
          md.start ? h("div", { class: "prose" }, mdBlocks(md.start)) : h("p", { class: "missing" }, "Ingen beskrivelse av starten ennå."),
          launches.length ? h("div", null, h("h4", null, "Starter per vindretning (" + launches.length + ")"),
            h("ul", { class: "launch-list" }, launches.map(function (l) {
              return h("li", null, h("span", { class: "launch-list__badges" }, (l.directions || []).map(function (c) {
                return h("span", { class: "direction direction--" + dirType(wd, c) }, DIR_NAMES[c]);
              })), h("span", { class: "launch-list__texts" }, h("span", null, l.text || "")));
            }))) : null,
          h("h3", null, "Landing"),
          md.landing ? h("div", { class: "prose" }, mdBlocks(md.landing)) : h("p", { class: "missing" }, d.no_fixed_landing ? "Ingen fast landing." : "Ingen beskrivelse av landingen ennå."),
          (d.landings || []).length > 1 ? h("ul", null, d.landings.map(function (l) { return h("li", null, (l.name || "Landing") + (l.primary ? " (hovedlanding)" : "")); })) : null),
        h("section", { class: "block block--landing" },
          h("h2", null, "Adkomst"),
          h("dl", { class: "row-list" },
            h("div", null, h("dt", null, "Parkering"), h("dd", null, acc.parking_text || ((d.parking || []).length ? "I kartet. " : ""), acc.parking_text ? null : missing((d.parking || []).length ? "Mangler beskrivelse." : "Ikke registrert."))),
            h("div", null, h("dt", null, "Veien opp"), h("dd", null, acc.route_text || missing("Ikke registrert."))),
            h("div", null, h("dt", null, "Tid"), h("dd", null, acc.walk_time_min ? acc.walk_time_min + " minutter til fots" : missing("Ikke registrert."))))),
        (d.links || []).length ? h("section", { class: "block block--log" }, h("h2", null, "Lenker"),
          h("ul", null, d.links.map(function (l) { return h("li", null, h("a", { href: /^https?:\/\//.test(l.url || "") ? l.url : "#", target: "_blank", rel: "noopener" }, l.title || l.url), l.text ? " – " + l.text : null); }))) : null),
    ];
  }

  function form(id, site) {
    var isNew = !id;
    var fileData = site.nb.data, fileEn = site.en.data, fileBody = [site.nb.body, site.en.body];
    var original = isNew ? ["name", "id", "status", "region", "municipality", "launch"] : Object.keys(fileData);
    var originalSub = {};
    ["access", "elevation", "wind_limits", "wind_directions"].forEach(function (k) { originalSub[k] = fileData[k] ? Object.keys(fileData[k]) : []; });
    var draft = site.draft;
    var data = draft ? draft.nb.data : fileData, en = draft ? draft.en.data : fileEn;
    if (draft) { site.nb.body = draft.nb.body; site.en.body = draft.en.body; }
    function normalize(d, t) {
      d.access = d.access || {};
      t.access = t.access || {};
      Object.keys(LISTS).forEach(function (k) {
        d[k] = d[k] || [];
        t[k] = t[k] || [];
        while (t[k].length < d[k].length) t[k].push({});
      });
      d.wind_directions = d.wind_directions || { primary: [], possible: [] };
      d.wind_limits = d.wind_limits || {};
      d.elevation = d.elevation || {};
    }
    normalize(data, en);
    if (draft) normalize(fileData, fileEn);
    var regionList = h("datalist", { id: "regions" }, index.regions.map(function (r) { return h("option", { value: r }); }));

    // Kartet: start, landinger og parkering som punkter man kan dra.
    var mapEl = h("div", { class: "map", role: "application", "aria-label": "Kart med start, landinger og parkering. Dra punktene for å flytte dem." });
    var redrawLists = {};
    function drawMap() {
      if (!window.L) return;
      if (!map) {
        // Uten Leaflets eget prefiks i attribusjonen: det har en SVG som Trusted Types-policyen (tt.js) ikke slipper gjennom.
        map = L.map(mapEl, { scrollWheelZoom: false, attributionControl: false }).setView([data.launch.lat || 68.8, data.launch.lon || 16.5], isNew ? 9 : 14);
        L.control.attribution({ prefix: false }).addTo(map);
        L.tileLayer("https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png", {
          maxZoom: 18, attribution: "<a href=\"https://www.kartverket.no/\">Kartverket</a>" }).addTo(map);
        map.markers = L.layerGroup().addTo(map);
        // Et nytt sted: klikk i kartet for å sette startpunktet.
        if (isNew) map.on("click", function (e) {
          data.launch.lat = round(e.latlng.lat); data.launch.lon = round(e.latlng.lng); data.launch.source = "manual";
          launchFields(); drawMap(); lookup();
        });
      }
      map.markers.clearLayers();
      var pin = function (kind, obj, title, after) {
        if (obj.lat == null || obj.lon == null) return;
        var m = L.marker([obj.lat, obj.lon], { draggable: true, title: title, alt: title, keyboard: true,
          icon: L.divIcon({ className: "", html: "", iconSize: [18, 18] }) }).addTo(map.markers);
        m.on("add", function () { m.getElement().classList.add("pin", "pin--" + kind); });
        if (m.getElement()) m.getElement().classList.add("pin", "pin--" + kind);
        m.on("dragend", function () {
          var p = m.getLatLng();
          obj.lat = round(p.lat); obj.lon = round(p.lng);
          if ("source" in obj || kind !== "parking") obj.source = "manual";
          after(); changed();
        });
      };
      pin("launch", data.launch, "Start", function () { launchFields(); lookup(); });
      data.landings.forEach(function (l, i) { pin("landing", l, l.name || "Landing " + (i + 1), function () { redrawLists.landings(); if (l.primary || i === 0) lookup(); }); });
      data.parking.forEach(function (p, i) { pin("parking", p, p.name || "Parkering " + (i + 1), function () { redrawLists.parking(); }); });
    }

    // Det som kan hentes, hentes: kommunen og høydene fra Kartverket når startpunktet eller hovedlandingen flyttes, og
    // regionen fra kommunen (når alle stedene i kommunen har samme region). Man setter bare navnet og drar punktene.
    var autoBoxes = [];
    var autoState = "";
    function regionFor(municipality) {
      var r = index.sites.filter(function (x) { return x.municipality === municipality && x.region; }).map(function (x) { return x.region; });
      r = r.filter(function (x, i) { return r.indexOf(x) === i; });
      return r.length === 1 ? r[0] : null;
    }
    var regionOpen = false;
    function autoLine(withRegion) {
      var e = data.elevation || {}, mainLanding = data.landings.filter(function (l) { return l.primary; })[0] || data.landings[0];
      var facts = [
        data.municipality ? data.municipality + " kommune" : "kommunen er ikke hentet ennå",
        e.launch_masl != null ? "start " + e.launch_masl + " moh." : null,
        e.landing_masl != null && mainLanding ? "landing " + e.landing_masl + " moh." : null,
        e.launch_masl != null && e.landing_masl != null ? (e.launch_masl - e.landing_masl) + " m ned" : null,
      ].filter(Boolean).join(" · ");
      var derived = data.municipality && regionFor(data.municipality);
      var regionKnown = data.region && derived === data.region && !regionOpen;
      return h("div", { class: "auto" },
        h("p", { class: "auto__facts" }, h("span", { class: "auto__label" }, "Fra kartet"), facts, autoState ? h("span", { class: "hint" }, " · " + autoState) : null),
        !withRegion ? null : regionKnown ? h("p", { class: "auto__facts" }, h("span", { class: "auto__label" }, "Region"), data.region + " (fra kommunen) ",
          h("button", { type: "button", class: "ghost", onclick: function () { regionOpen = true; drawAuto(); } }, "Endre"))
          : field("Region", data, "region", { list: "regions", hint: (data.municipality && !derived ? "Stedene i " + data.municipality + " har ulike regioner, så velg selv. " : "")
            + (me.regions.length ? "Du kan endre steder i: " + me.regions.join(", ") : "") }));
    }
    function drawAuto() { autoBoxes.forEach(function (b) { b.replaceChildren(autoLine(b.withRegion)); }); }
    function autoBox(withRegion) { var b = h("div"); b.withRegion = withRegion; autoBoxes.push(b); return b; }
    var coordBox = h("div", { class: "grid" });
    function launchFields() {
      coordBox.replaceChildren(
        field("Start, breddegrad", data.launch, "lat", { type: "number", step: "0.00001", keepEmpty: true, onchange: function () { data.launch.source = "manual"; drawMap(); lookupSoon(); } }),
        field("Start, lengdegrad", data.launch, "lon", { type: "number", step: "0.00001", keepEmpty: true, onchange: function () { data.launch.source = "manual"; drawMap(); lookupSoon(); } }));
    }
    var lookupTimer = null;
    function lookupSoon() { clearTimeout(lookupTimer); lookupTimer = setTimeout(lookup, 600); }
    function lookup() {
      var lat = data.launch.lat, lon = data.launch.lon;
      if (lat == null || lon == null) return;
      var landing = data.landings.filter(function (l) { return l.primary; })[0] || data.landings[0];
      var pts = [[lat, lon]].concat(landing && landing.lat != null ? [[landing.lat, landing.lon]] : []);
      autoState = "henter fra Kartverket …"; drawAuto();
      var heights = Promise.all(pts.map(function (p) {
        return fetch("https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=4258&nord=" + p[0] + "&ost=" + p[1]).then(function (r) { return r.json(); })
          .then(function (d) { return Math.round(d.punkter[0].z); });
      })).then(function (z) {
        data.elevation.launch_masl = z[0];
        if (z[1] !== undefined) data.elevation.landing_masl = z[1];
        data.elevation.source = "kartverket";
      });
      var place = fetch("https://ws.geonorge.no/kommuneinfo/v1/punkt?koordsys=4258&nord=" + lat + "&ost=" + lon).then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d.kommunenavn) return;
          data.municipality = d.kommunenavn;
          var r = regionFor(d.kommunenavn);
          if (r && (!data.region || isNew)) data.region = r;
        });
      Promise.all([heights, place]).then(function () { autoState = ""; }, function () { autoState = "fikk ikke svar fra Kartverket, prøv å flytte punktet igjen"; })
        .then(function () { drawAuto(); changed(); });
    }

    // Startenes retninger mot vindrosen: forsiden vurderer bare retningene i vindrosen, så en start som passer for en
    // retning rosen ikke har, blir aldri vurdert som flybar fra den retningen.
    var launchWarn = h("div", { class: "status status--info", role: "status", hidden: true });
    var redrawRose = function () {};
    function launchCheck() {
      var wd = data.wind_directions, inRose = (wd.primary || []).concat(wd.possible || []);
      var missing = codes.DIRECTIONS.filter(function (d) {
        return inRose.indexOf(d) < 0 && data.launches.some(function (l) { return (l.directions || []).indexOf(d) >= 0; });
      });
      if (!missing.length) { launchWarn.hidden = true; return; }
      launchWarn.replaceChildren(
        h("span", null, "Startene passer for " + missing.map(function (d) { return DIR_NAMES[d]; }).join(", ") +
          ", men vindrosen har ikke " + (missing.length === 1 ? "den retningen" : "de retningene") + ", så forsiden vurderer dem ikke. "),
        h("button", { type: "button", onclick: function () {
          wd.possible = codes.DIRECTIONS.filter(function (d) { return (wd.possible || []).indexOf(d) >= 0 || missing.indexOf(d) >= 0; });
          redrawRose(); launchCheck(); changed();
        } }, "Legg til som mulig i vindrosen"));
      launchWarn.className = "status status--info";
      launchWarn.hidden = false;
    }

    // Vindrosen: klikk en retning for å veksle mellom ingen, hovedretning og mulig retning.
    function rose() {
      var NS = "http://www.w3.org/2000/svg";
      var svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "-110 -110 220 220");
      svg.setAttribute("role", "group");
      svg.setAttribute("aria-label", "Vindretninger");
      var wd = data.wind_directions;
      wd.primary = wd.primary || []; wd.possible = wd.possible || [];
      var draw = function () {
        svg.replaceChildren();
        codes.DIRECTIONS.forEach(function (d, i) {
          var a0 = (i * 45 - 22.5 - 90) * Math.PI / 180, a1 = (i * 45 + 22.5 - 90) * Math.PI / 180, r = 100, r0 = 28;
          var p = document.createElementNS(NS, "path");
          p.setAttribute("d", "M" + r0 * Math.cos(a0) + " " + r0 * Math.sin(a0) + " L" + r * Math.cos(a0) + " " + r * Math.sin(a0) +
            " A" + r + " " + r + " 0 0 1 " + r * Math.cos(a1) + " " + r * Math.sin(a1) + " L" + r0 * Math.cos(a1) + " " + r0 * Math.sin(a1) +
            " A" + r0 + " " + r0 + " 0 0 0 " + r0 * Math.cos(a0) + " " + r0 * Math.sin(a0) + "Z");
          var type = wd.primary.indexOf(d) >= 0 ? "primary" : wd.possible.indexOf(d) >= 0 ? "possible" : "none";
          p.setAttribute("fill", type === "primary" ? "var(--primary)" : type === "possible" ? "var(--possible)" : "var(--rose-none)");
          p.setAttribute("tabindex", "0");
          p.setAttribute("role", "button");
          p.setAttribute("aria-label", "Vind fra " + DIR_NAMES[d] + ": " + (type === "primary" ? "hovedretning" : type === "possible" ? "mulig" : "passer ikke"));
          var cycle = function () {
            wd.primary = wd.primary.filter(function (x) { return x !== d; });
            wd.possible = wd.possible.filter(function (x) { return x !== d; });
            if (type === "none") wd.primary.push(d); else if (type === "primary") wd.possible.push(d);
            var order = function (a, b) { return codes.DIRECTIONS.indexOf(a) - codes.DIRECTIONS.indexOf(b); };
            wd.primary.sort(order); wd.possible.sort(order);
            draw(); launchCheck();
            svg.querySelectorAll("path")[i].focus();
          };
          p.addEventListener("click", cycle);
          p.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cycle(); } });
          svg.append(p);
          var t = document.createElementNS(NS, "text");
          var am = (i * 45 - 90) * Math.PI / 180;
          t.setAttribute("x", 66 * Math.cos(am)); t.setAttribute("y", 66 * Math.sin(am));
          t.textContent = DIR_NAMES[d];
          svg.append(t);
        });
      };
      draw();
      redrawRose = draw;
      return h("div", { class: "rose" }, svg, h("div", { class: "rose__help" },
        h("p", null, "Klikk eller trykk Enter på en retning for å bytte: uten farge passer ikke, så hovedretning, så mulig."),
        h("ul", { class: "rose__key" },
          h("li", null, h("span", { class: "swatch swatch--primary" }), "Hovedretning"),
          h("li", null, h("span", { class: "swatch swatch--possible" }), "Mulig"),
          h("li", null, h("span", { class: "swatch swatch--none" }), "Passer ikke")),
        h("p", { class: "hint" }, "Retningen er der vinden kommer fra. Det er denne rosen forsiden og «Når kan det passe?» bruker, så vær nøyaktig. Hvilke retninger hver start passer for, setter du under «Starter».")));
    }

    // En liste med punkter (landinger, parkering) eller tekster (starter, farer, lenker), med engelsk ved siden av.
    var LIST_IDS = { landings: "start", parking: "adkomst", launches: "start", hazards: "farer", links: "lenker" };
    // Oppføringene er lukket (én linje med navn og et sammendrag) til man åpner dem. Nye oppføringer er åpne.
    var expanded = typeof WeakSet === "function" ? new WeakSet() : { has: function () { return true; }, add: function () {}, delete: function () {} };
    function summaryOf(key, item, tr) {
      if (key === "launches") return (item.directions || []).map(function (d) { return DIR_NAMES[d]; }).join(" ") || "ingen retninger";
      if (key === "landings" || key === "parking") return (item.lat != null ? item.lat + ", " + item.lon : "uten posisjon") + (item.primary ? " · hovedlanding" : "");
      if (key === "links") { try { return new URL(item.url).host; } catch (e) { return item.url || ""; } }
      var t = item.text || ""; return t.length > 70 ? t.slice(0, 70) + " …" : t;
    }
    function listSection(key, opt) {
      var cfg = LISTS[key];
      var box = h("div");
      var draw = function () {
        box.replaceChildren.apply(box, data[key].map(function (item, i) {
          var tr = en[key][i] = en[key][i] || {};
          var move = function (to) {
            if (to < 0 || to >= data[key].length) return;
            data[key].splice(to, 0, data[key].splice(i, 1)[0]);
            en[key].splice(to, 0, en[key].splice(i, 1)[0]);
            draw(); drawMap();
          };
          var fields = [];
          if (key === "landings" || key === "parking") {
            fields.push(h("div", { class: "pair" }, field("Navn", item, "name"), field("Navn på engelsk", tr, "name")),
              h("div", { class: "grid" },
                field("Breddegrad", item, "lat", { type: "number", step: "0.00001", keepEmpty: true, onchange: drawMap }),
                field("Lengdegrad", item, "lon", { type: "number", step: "0.00001", keepEmpty: true, onchange: drawMap }),
                key === "landings" ? field("Hovedlanding", item, "primary", { type: "checkbox", falseValue: false }) : null));
          } else if (key === "launches") {
            item.directions = item.directions || [];
            var chips = h("div", { class: "chips", role: "group", "aria-label": "Retninger fra " + cfg.one.toLowerCase() + " " + (i + 1) });
            var drawChips = function () {
              chips.replaceChildren.apply(chips, codes.DIRECTIONS.map(function (d) {
                var on = item.directions.indexOf(d) >= 0;
                return h("button", { type: "button", class: "chip", "aria-pressed": on ? "true" : "false", onclick: function () {
                  // Rekkefølgen i filen beholdes (en ny retning legges sist), så av og på igjen ikke endrer filen.
                  item.directions = on ? item.directions.filter(function (x) { return x !== d; }) : item.directions.concat([d]);
                  drawChips(); launchCheck();
                } }, DIR_NAMES[d]);
              }));
            };
            drawChips();
            fields.push(h("div", { class: "field" }, h("span", null, "Retninger denne starten passer for"), chips),
              h("div", { class: "pair" }, field("Beskrivelse", item, "text", { type: "textarea" }), field("Beskrivelse på engelsk", tr, "text", { type: "textarea" })));
          } else if (key === "hazards") {
            fields.push(h("div", { class: "pair" }, field("Tittel", item, "title"), field("Tittel på engelsk", tr, "title")),
              h("div", { class: "pair" }, field("Tekst", item, "text", { type: "textarea" }), field("Tekst på engelsk", tr, "text", { type: "textarea" })));
          } else if (key === "links") {
            fields.push(field("Adresse (https://…)", item, "url"),
              h("div", { class: "pair" }, field("Tittel", item, "title"), field("Tittel på engelsk", tr, "title")),
              h("div", { class: "pair" }, field("Tekst", item, "text"), field("Tekst på engelsk", tr, "text")));
          }
          var label = item.name || item.title || "";
          var open = expanded.has(item);
          var missingEn = cfg.en.some(function (f) { return item[f] && !tr[f]; });
          var bodyId = key + "-" + i;
          return h("div", { class: "item" + (open ? " item--open" : "") }, h("div", { class: "item__head" },
            h("button", { type: "button", class: "item__toggle", "aria-expanded": open ? "true" : "false", "aria-controls": bodyId, onclick: function () {
              if (open) expanded.delete(item); else expanded.add(item);
              draw();
            } },
              h("span", { class: "item__num" + (cfg.point ? " item__num--" + cfg.point : key === "hazards" ? " item__num--hazard" : key === "launches" ? " item__num--launch" : "") }, String(i + 1)),
              h("span", { class: "item__label" }, h("strong", null, label || cfg.one + " " + (i + 1)), h("small", null, summaryOf(key, item, tr))),
              missingEn ? h("span", { class: "badge badge--en", title: "Mangler engelsk tekst" }, "EN mangler") : null,
              h("span", { class: "item__chev", "aria-hidden": "true" }, "⌄")),
            h("span", { class: "item__tools" },
              h("button", { type: "button", class: "ghost", disabled: i === 0, onclick: function () { move(i - 1); }, "aria-label": "Flytt " + cfg.one.toLowerCase() + " " + (i + 1) + " opp", title: "Flytt opp" }, "↑"),
              h("button", { type: "button", class: "ghost", disabled: i === data[key].length - 1, onclick: function () { move(i + 1); }, "aria-label": "Flytt " + cfg.one.toLowerCase() + " " + (i + 1) + " ned", title: "Flytt ned" }, "↓"),
              h("button", { type: "button", class: "ghost ghost--danger", onclick: function () { data[key].splice(i, 1); en[key].splice(i, 1); draw(); drawMap(); }, "aria-label": "Fjern " + cfg.one.toLowerCase() + " " + (i + 1) }, "Fjern"))),
          h("div", { class: "item__body", id: bodyId, hidden: !open }, fields));
        }));
      };
      redrawLists[key] = draw;
      draw();
      opt = opt || {};
      var parts = [opt.inline ? h("h3", { class: "subhead" }, cfg.title) : null, opt.intro ? h("p", { class: "hint" }, opt.intro) : null,
        key === "launches" ? launchWarn : null, box, h("div", { class: "actions" },
        h("button", { type: "button", class: "add", onclick: function () {
          var c = map ? map.getCenter() : { lat: data.launch.lat, lng: data.launch.lon };
          var item = key === "landings" ? { name: "", lat: round(c.lat), lon: round(c.lng), primary: !data.landings.length, source: "manual" }
            : key === "parking" ? { name: "", lat: round(c.lat), lon: round(c.lng), source: "manual" }
            : key === "launches" ? { directions: [], text: "" } : key === "links" ? { title: "", url: "https://" } : { title: "", text: "" };
          data[key].push(item); en[key].push({});
          expanded.add(item);
          draw(); drawMap();
        } }, "+ Legg til " + cfg.one.toLowerCase())),
        cfg.point ? h("p", { class: "hint" }, "Et nytt punkt legges midt i kartet. Dra det på plass.") : null];
      return opt.inline ? h("div", { class: "subsection", id: "liste-" + key }, parts) : section(LIST_IDS[key], titleOfSection(LIST_IDS[key]) || cfg.title, opt.lead || null, parts);
    }

    // Sende forslaget.
    var sendStatus = h("div", { class: "status", role: "status", hidden: true });
    var proposal = { summary: (draft && draft.summary) || "", source: (draft && draft.source) || "" };
    // «Gjennomgått» endres bare når godkjenneren endrer status eller gjennomgår på nytt, ikke bare fordi stedet er åpnet.
    // Navnet og datoen settes av Workeren: den som er logget inn, og dagens dato.
    var review = { again: false, touched: false };
    var touch = function () { review.touched = true; drawReview(); };
    var reviewBox = h("div", { class: "field review-who", role: "status" });
    function drawReview() {
      var was = data.reviewed && data.reviewed.by ? "Sist gjennomgått av " + data.reviewed.by + ", " + data.reviewed.date + "." : "Ikke gjennomgått ennå.";
      var kids = [h("span", null, "Gjennomgått av")];
      if (!me.name) {
        kids.push(h("p", { class: "hint" }, was), h("p", { class: "status status--error" }, "Du har ikke noe navn i appen, så du kan ikke sette «gjennomgått». ",
          me.role === "owner" ? h("a", { href: "#/personer" }, "Legg inn navnet ditt") : "Be en eier legge inn navnet ditt", "."));
      } else if (data.status === "reviewed" && review.touched) {
        kids.push(h("p", null, h("strong", null, me.name), ", " + today() + " (deg, når forslaget flettes)"), h("p", { class: "hint" }, was));
      } else {
        kids.push(h("p", { class: "hint" }, was));
        if (data.status === "reviewed") kids.push(h("button", { type: "button", onclick: function () { review.touched = true; drawReview(); if (onMainChange) onMainChange(); } }, "Gjennomgått på nytt i dag"));
      }
      reviewBox.replaceChildren.apply(reviewBox, kids);
    }
    drawReview();
    function payload(from) {
      from = from || { data: data, en: en, body: [site.nb.body, site.en.body] };
      var d = JSON.parse(JSON.stringify(from.data));
      var t = JSON.parse(JSON.stringify(from.en));
      if (d.elevation.launch_masl != null && d.elevation.landing_masl != null) d.elevation.difference_m = d.elevation.launch_masl - d.elevation.landing_masl;
      ["landings", "parking", "hazards", "launches", "links"].forEach(function (k) {
        d[k].forEach(function (item) { Object.keys(item).forEach(function (f) { if (item[f] === "") delete item[f]; }); });
      });
      Object.keys(originalSub).forEach(function (k) { if (d[k]) prune(d[k], originalSub[k]); });
      prune(d, original);
      if (isNew && from.data === data) d.id = idInput.value.trim();
      if (isApprover() && review.touched) {
        if (d.status === "reviewed") d.reviewed = { by: me.name, date: today() };
        else delete d.reviewed;
      }
      if (!Object.keys(t.access).length) delete t.access;
      var out = { action: isNew ? "new" : "edit", id: d.id, base: site.base, nb: { data: d, body: from.body[0] }, en: { data: t, body: from.body[1] },
        summary: proposal.summary, source: proposal.source };
      if (uploads.length) {
        out.images = uploads.map(function (u, i) { return { kind: u.kind, direction: u.kind === "takeoff" ? u.direction || null : null, photographer: u.photographer, file: "image" + i }; });
        out.images_license = imageLicense.ok;
      }
      return out;
    }
    // Med bilder sendes forslaget som multipart, med bildene som filer (se readProposal i Workeren).
    function post(body) {
      if (!body.images) return api("POST", "/api/proposal", body);
      var form = new FormData();
      form.append("proposal", JSON.stringify(body));
      uploads.forEach(function (u, i) { form.append("image" + i, u.blob, "image" + i + ".jpg"); });
      return fetch("/api/proposal", { method: "POST", credentials: "same-origin", body: form }).then(function (r) {
        return r.json().catch(function () { return { error: r.status === 413 ? "Bildene er for store til å sendes samlet." : null }; })
          .then(function (d) { d.status = r.status; d.okay = r.ok; return d; });
      });
    }
    function send(body, button) {
      button.disabled = true;
      status(sendStatus, "info", body.images ? "Sender forslaget med " + body.images.length + (body.images.length === 1 ? " bilde" : " bilder") + " …" : "Sender …");
      post(body).then(function (d) {
        button.disabled = false;
        if (d.okay) {
          if (body.action !== "remove") baseline = snapshot();
          if (body.images) { clearUploads(); imageNote.hidden = false; }
          store.drop(id);
          changed();
          sendStatus.replaceChildren("Forslaget er sendt: ", h("a", { href: d.url, target: "_blank", rel: "noopener" }, "pull request #" + d.number),
            ". Det publiseres når noen har lest det og sjekkene er grønne.");
          sendStatus.className = "status status--ok";
        } else status(sendStatus, "error", d.error || "Forslaget kunne ikke sendes.", d.errors);
      }).catch(function () { button.disabled = false; status(sendStatus, "error", "Fikk ikke kontakt. Prøv igjen."); });
    }

    var idInput = h("input", { type: "text", value: data.id, pattern: "[a-z0-9-]+", "aria-describedby": "id-hint" });
    var sendButton = h("button", { type: "button", class: "primary", onclick: function () { send(payload(), sendButton); } }, "Send til gjennomgang");

    var removeReason = { text: "" };
    var removeButton = h("button", { type: "button", class: "danger", onclick: function () {
      if (!window.confirm("Foreslå å fjerne " + data.name + " med alle bildene og filene?")) return;
      send({ action: "remove", id: id, base: site.base, summary: removeReason.text }, removeButton);
    } }, "Foreslå å fjerne stedet");

    launchFields();

    // Bildene: de som ligger i mappen på main, og nye som sendes med i samme forslag. Nettleseren skalerer dem ned og
    // lager en ny JPEG; Workeren fjerner all metadata (også GPS) og skriver inn fotografen og lisensen.
    var IMAGE_KINDS = [["overview", "Oversiktsbilde"], ["takeoff", "Start"], ["landing", "Landing"], ["landing-spg", "Landing bare for SPG"]];
    var DIRS = [["", "Ingen retning"], ["N", "Nord"], ["NE", "Nordøst"], ["E", "Øst"], ["SE", "Sørøst"], ["S", "Sør"], ["SW", "Sørvest"], ["W", "Vest"], ["NW", "Nordvest"]];
    var MAX_IMAGES = 3, MAX_SIDE = 2560, MAX_BYTES = 2 * 1024 * 1024;
    var uploads = [];
    var imageLicense = { ok: false };
    var imageNote = h("p", { class: "status status--ok", hidden: true }, "Bildene er sendt med forslaget. De vises her når det er flettet.");
    var imageStatus = h("div", { role: "status" });
    var uploadList = h("div", { class: "uploads" });
    var licenseBox = h("label", { class: "field--row upload-license" }, h("input", { type: "checkbox", onchange: function (e) { imageLicense.ok = e.target.checked; changed(); } }),
      h("span", null, "Jeg tok bildene selv, eller har lov fra fotografen, og de publiseres under CC BY-NC 4.0 med fotografens navn."));
    var fileInput = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/heic", multiple: true, class: "visually-hidden", tabindex: "-1", "aria-label": "Velg bilder", onchange: function (e) {
      addFiles(Array.prototype.slice.call(e.target.files || [])); e.target.value = "";
    } });
    var addButton = h("button", { type: "button", onclick: function () { fileInput.click(); } }, "Legg til bilder");
    function kindTitle(field, category, direction) {
      var t = field === "overview" ? "Oversiktsbilde" : field === "takeoff" ? "Start" : category === "SPG" ? "Landing for SPG" : "Landing";
      var d = DIRS.filter(function (x) { return direction && x[0] === direction; })[0];
      return d ? t + " mot " + d[1].toLowerCase() : t;
    }
    function existingImages() {
      var list = site.images || [];
      if (!list.length) return h("p", { class: "hint" }, isNew ? "Et nytt sted har ingen bilder ennå." : "Stedet har ingen bilder ennå.");
      return h("ul", { class: "thumbs" }, list.map(function (img) {
        var name = img.path.split("/").pop();
        return h("li", null, h("a", { href: "https://github.com/hpgt-com/flying-sites/blob/main/" + img.path, target: "_blank", rel: "noopener" },
          h("img", { src: "https://raw.githubusercontent.com/hpgt-com/flying-sites/main/" + img.path, alt: kindTitle(img.field, img.category, img.direction), loading: "lazy" })),
        h("span", null, kindTitle(img.field, img.category, img.direction) + (img.nr > 1 ? " (" + img.nr + ")" : "")), h("small", null, name));
      }));
    }
    // Skalerer ned til høyst 2560 px og 2 MB, og snur bildet riktig vei etter kameraets retning.
    function shrink(file) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bmp) {
        var scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
        var w = Math.round(bmp.width * scale), hh = Math.round(bmp.height * scale);
        var canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = hh;
        canvas.getContext("2d").drawImage(bmp, 0, 0, w, hh);
        if (bmp.close) bmp.close();
        function encode(q) {
          return new Promise(function (res) { canvas.toBlob(res, "image/jpeg", q); }).then(function (blob) {
            if (!blob) throw new Error("encode");
            return blob.size <= MAX_BYTES || q <= 0.5 ? blob : encode(q - 0.1);
          });
        }
        return encode(0.86).then(function (blob) { return { blob: blob, width: w, height: hh }; });
      });
    }
    function addFiles(files) {
      var room = MAX_IMAGES - uploads.length;
      if (files.length > room) status(imageStatus, "error", "Høyst " + MAX_IMAGES + " bilder i ett forslag. Send flere i et nytt forslag.");
      else clearImageStatus();
      imageNote.hidden = true;
      files.slice(0, Math.max(0, room)).reduce(function (chain, file) {
        return chain.then(function () {
          status(imageStatus, "info", "Gjør klar " + file.name + " …");
          return shrink(file).then(function (r) {
            uploads.push({ name: file.name, url: URL.createObjectURL(r.blob), blob: r.blob, width: r.width, height: r.height, size: r.blob.size,
              kind: uploads.length || (site.images || []).length ? "takeoff" : "overview", direction: "", photographer: me.name || "" });
            clearImageStatus();
          }).catch(function () {
            status(imageStatus, "error", file.name + " kunne ikke leses. Bruk JPEG eller PNG (bilder fra iPhone kan lagres som JPEG først).");
          });
        });
      }, Promise.resolve()).then(function () { drawUploads(); changed(); });
    }
    function clearImageStatus() { imageStatus.className = ""; imageStatus.replaceChildren(); }
    function clearUploads() {
      uploads.forEach(function (u) { URL.revokeObjectURL(u.url); });
      uploads = [];
      drawUploads();
    }
    function drawUploads() {
      uploadList.replaceChildren.apply(uploadList, uploads.map(function (u, i) {
        var dir = h("label", { class: "field", hidden: u.kind !== "takeoff" }, h("span", null, "Retningen du starter mot"),
          h("select", { onchange: function (e) { u.direction = e.target.value; changed(); } }, DIRS.map(function (d) { return h("option", { value: d[0], selected: d[0] === u.direction }, d[1]); })));
        return h("div", { class: "upload" },
          h("img", { src: u.url, alt: "Nytt bilde: " + u.name }),
          h("div", { class: "upload__fields" },
            h("label", { class: "field" }, h("span", null, "Hva viser bildet?"),
              h("select", { onchange: function (e) { u.kind = e.target.value; dir.hidden = u.kind !== "takeoff"; changed(); } },
                IMAGE_KINDS.map(function (k) { return h("option", { value: k[0], selected: k[0] === u.kind }, k[1]); }))),
            dir,
            h("label", { class: "field" }, h("span", null, "Fotograf"),
              h("input", { type: "text", value: u.photographer, maxlength: "80", oninput: function (e) { u.photographer = e.target.value; } })),
            h("small", { class: "hint" }, u.width + " × " + u.height + " px, " + (u.size / 1024 / 1024).toFixed(1) + " MB. Metadata og GPS fjernes før bildet lagres."),
            h("button", { type: "button", class: "ghost", onclick: function () { URL.revokeObjectURL(u.url); uploads.splice(i, 1); drawUploads(); changed(); } }, "Fjern")));
      }));
      licenseBox.hidden = !uploads.length;
      addButton.disabled = uploads.length >= MAX_IMAGES;
    }
    drawUploads();

    // Endringene: hva som er endret siden stedet ble åpnet, per kort, i en linje nederst med «Se over og send».
    var KEY_SECTION = { name: "topp", id: "topp", region: "topp", municipality: "topp", level: "topp", season: "topp", categories: "topp",
      training_site: "topp", status: "topp", reviewed: "topp", wind_directions: "topp", wind_limits: "topp",
      launch: "start", elevation: "start", no_fixed_landing: "start", landings: "start", launches: "start",
      parking: "adkomst", access: "adkomst", hazards: "farer", links: "lenker" };
    function snapshot(from) {
      var p = payload(from);
      return { nb: p.nb.data, en: p.en.data, body: [p.nb.body, p.en.body] };
    }
    var baseline = null;
    var titleOf = {};
    SECTIONS.forEach(function (x) { titleOf[x[0]] = x[1]; });
    var barText = h("span", { class: "sendbar__text", role: "status" }, "Ingen endringer ennå.");
    var barSaved = h("small", { class: "sendbar__saved", hidden: true }, "Lagret i nettleseren til du sender");
    var barButton = h("button", { type: "button", class: "primary", disabled: true, onclick: function () {
      go("send");
      var first = document.getElementById("send").querySelector("textarea");
      if (first) { first.focus({ preventScroll: true }); first.setSelectionRange(first.value.length, first.value.length); }
    } }, "Se over og send");
    var sendbar = h("div", { class: "sendbar" }, h("div", { class: "sendbar__inner" }, h("span", { class: "sendbar__info" }, barText, barSaved), barButton));
    var changedSections = [];
    var reviewList = h("div", { class: "review-box", "aria-label": "Det du har endret" });
    var pending = false;
    function changed() {
      if (pending || !baseline) return;
      pending = true;
      window.requestAnimationFrame(function () {
        pending = false;
        var now = snapshot(), set = {};
        ["nb", "en"].forEach(function (lang) {
          var keys = Object.keys(now[lang]).concat(Object.keys(baseline[lang]));
          keys.forEach(function (k) {
            if (JSON.stringify(now[lang][k]) !== JSON.stringify(baseline[lang][k])) set[KEY_SECTION[k] || "topp"] = true;
          });
        });
        if (now.body[0] !== baseline.body[0] || now.body[1] !== baseline.body[1]) set.tekst = true;
        if (uploads.length) set.bilder = true;
        changedSections = SECTIONS.map(function (x) { return x[0]; }).filter(function (x) { return set[x]; });
        main.querySelectorAll("[data-section]").forEach(function (el) {
          var on = changedSections.indexOf(el.getAttribute("data-section")) >= 0;
          el.classList.toggle("card--changed", on);
          var tag = el.querySelector(".changed-tag");
          if (tag) tag.hidden = !on;
        });
        jump.querySelectorAll("a").forEach(function (a) { a.classList.toggle("is-changed", changedSections.indexOf(a.getAttribute("data-to")) >= 0); });
        var n = changedSections.length;
        reviewList.replaceChildren(n ? h("strong", null, "Du har endret") : "", n ? h("ul", { class: "review" }, changedSections.map(function (x) {
          return h("li", null, h("button", { type: "button", class: "linkish", onclick: function () { go(x); } }, titleOf[x]));
        })) : h("p", { class: "hint" }, isNew ? "Fyll inn stedet, og send det når det er klart." : "Ingenting er endret ennå."));
        barText.textContent = n ? "Endret: " + changedSections.map(function (x) { return titleOf[x]; }).join(", ") : "Ingen endringer ennå.";
        barButton.disabled = !n && !isNew;
        sendbar.classList.toggle("sendbar--dirty", n > 0);
        drawPreview();
        // Kladden i nettleseren: lagres mens det er endringer, og fjernes når alt er som i filen igjen.
        // Bildene lagres ikke i nettleseren (de er for store), bare resten.
        var textChanged = changedSections.filter(function (x) { return x !== "bilder"; }).length;
        if (textChanged) {
          var p = payload();
          saved = store.set(id, { at: Date.now(), base: site.base, nb: p.nb, en: p.en, summary: proposal.summary, source: proposal.source });
          keepStale = false;
        } else { if (!keepStale) store.drop(id); saved = false; }
        barSaved.hidden = !(textChanged && saved);
      });
    }
    var saved = false, keepStale = !!site.staleDraft;
    // Spør bare før man går fra endringer som ikke kunne lagres i nettleseren (privat modus o.l.).
    // Bildene lagres ikke i nettleseren, så da spør den alltid.
    dirty = function () { return (!!changedSections.length && !saved) || uploads.length > 0; };

    // Menyen over skjemaet, som raden under bildet på stedssiden: hopper til en del, viser delen man er i, og merker
    // delene som er endret.
    var jump = h("nav", { class: "section-nav", "aria-label": "Deler av skjemaet" }, SECTIONS.map(function (x) {
      return h("a", { href: "#" + x[0], "data-to": x[0], onclick: function (e) { e.preventDefault(); go(x[0]); } },
        x[1], h("span", { class: "section-nav__dot", "aria-hidden": "true" }));
    }));
    var summaryInput = null;
    function go(sid) {
      var el = document.getElementById(sid);
      if (!el) return;
      // Et forslag til hva som er endret, så man bare trenger å skrive hvorfor.
      if (sid === "send" && !proposal.summary && changedSections.length && summaryInput) {
        proposal.summary = summaryInput.value = "Endret " + changedSections.map(function (x) { return titleOf[x].toLowerCase(); }).join(", ") + ": ";
      }
      el.scrollIntoView({ block: "start" });
      var hd = document.getElementById(sid + "-h");
      if (hd) { hd.setAttribute("tabindex", "-1"); hd.focus({ preventScroll: true }); }
      markCurrent(sid);
    }
    function markCurrent(sid) {
      jump.querySelectorAll("a").forEach(function (a) {
        if (a.getAttribute("data-to") === sid) { a.setAttribute("aria-current", "true"); a.scrollIntoView({ block: "nearest", inline: "nearest" }); }
        else a.removeAttribute("aria-current");
      });
    }
    // Delen man er i, mens man ruller: den siste som har passert toppen.
    var scrollPending = false;
    function onScroll() {
      if (scrollPending || !jump.isConnected) return;
      scrollPending = true;
      window.requestAnimationFrame(function () {
        scrollPending = false;
        var cur = SECTIONS[0][0];
        SECTIONS.forEach(function (x) { var el = document.getElementById(x[0]); if (el && el.getBoundingClientRect().top < 140) cur = x[0]; });
        markCurrent(cur);
      });
    }
    if (onScrollHandler) window.removeEventListener("scroll", onScrollHandler);
    onScrollHandler = onScroll;
    window.addEventListener("scroll", onScroll, { passive: true });

    // Forhåndsvisningen: stedssiden slik den blir, med nettstedets stilark i en skygge-DOM, ved siden av skjemaet.
    var previewOn = window.innerWidth >= 1100;
    try { var pv = window.localStorage.getItem("editor-preview"); if (pv) previewOn = pv === "1"; } catch (e) { /* privat modus */ }
    var previewHost = h("div", { class: "preview__host" });
    var previewRoot = previewHost.attachShadow ? previewHost.attachShadow({ mode: "open" }) : previewHost;
    var previewBody = h("div", { class: "site-page site-v2 preview-page" });
    previewRoot.append(h("link", { rel: "stylesheet", href: "site.css" }), h("link", { rel: "stylesheet", href: "preview.css" }), previewBody);
    var preview = h("aside", { class: "preview", "aria-label": "Forhåndsvisning av stedssiden", hidden: !previewOn },
      h("div", { class: "preview__bar" }, h("strong", null, "Forhåndsvisning"), h("span", { class: "hint" }, "Slik blir stedssiden. Kart, vær og bilder vises ikke her."),
        h("button", { type: "button", class: "ghost preview__close", "aria-label": "Lukk forhåndsvisningen", onclick: function () { setPreview(false); } }, "✕")),
      previewHost);
    var previewButton = h("button", { type: "button", class: "preview-toggle", "aria-pressed": previewOn ? "true" : "false", onclick: function () { setPreview(!previewOn); } }, "Forhåndsvisning");
    function setPreview(on) {
      previewOn = on;
      preview.hidden = !on;
      previewButton.setAttribute("aria-pressed", on ? "true" : "false");
      editor.classList.toggle("editor--preview", on);
      main.classList.toggle("main--wide", on);
      try { window.localStorage.setItem("editor-preview", on ? "1" : "0"); } catch (e) { /* privat modus */ }
      drawPreview();
    }
    function drawPreview() {
      if (!previewOn) return;
      previewBody.replaceChildren.apply(previewBody, previewPage(data, site.nb.body, isNew));
    }
    // Engelsk: skjult til man slår det på. Valget huskes i nettleseren.
    var showEn = false;
    try { showEn = window.localStorage.getItem("editor-show-en") === "1"; } catch (e) { /* privat modus */ }
    var enToggle = h("input", { type: "checkbox", checked: showEn, onchange: function () {
      editor.classList.toggle("hide-en", !enToggle.checked);
      try { window.localStorage.setItem("editor-show-en", enToggle.checked ? "1" : "0"); } catch (e) { /* privat modus */ }
    } });
    var editor;
    data.categories = data.categories || [];
    var catBox = h("div", { class: "chips", role: "group", "aria-label": "Kategorier" });
    (function drawCats() {
      catBox.replaceChildren.apply(catBox, codes.CATEGORIES.map(function (c) {
        var on = data.categories.indexOf(c) >= 0;
        return h("button", { type: "button", class: "chip", "aria-pressed": on ? "true" : "false", onclick: function () {
          data.categories = codes.CATEGORIES.filter(function (x) { return x === c ? !on : data.categories.indexOf(x) >= 0; });
          drawCats();
        } }, catName(c));
      }));
    })();
    var categoriesField = h("div", { class: "field field--spaced" }, h("span", null, "Kategorier"), catBox);

    show(
      h("p", { class: "crumb" }, h("a", { href: "#/" }, "← Alle steder")),
      h("div", { class: "page-head" },
        h("div", null,
          h("h1", null, isNew ? "Nytt flysted" : data.name),
          isNew ? h("p", { class: "hint" }, "Et nytt sted lagres som kladd og vises med «kladd» på siden til en godkjenner har gått gjennom det.") : h("p", { class: "page-meta" },
            h("span", { class: "badge badge--" + data.status }, data.status === "reviewed" ? "gjennomgått" : "kladd"),
            h("span", null, [data.municipality, data.region].filter(Boolean).join(" · ")),
            h("a", { href: "https://flysteder.hpgt.com/flysteder/" + id + "/", target: "_blank", rel: "noopener" }, "Se på nettstedet ↗"))),
        h("div", { class: "page-head__tools" }, previewButton,
          h("label", { class: "switch" }, enToggle, h("span", { class: "switch__track", "aria-hidden": "true" }), h("span", null, "Vis engelsk")))),
      regionList,
      draft ? h("div", { class: "status status--info draft-note", role: "status" },
        "Endringene du ikke sendte (" + new Date(draft.at).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" }) + "), er hentet fram. ",
        h("button", { type: "button", class: "ghost", onclick: function () {
          if (!window.confirm("Forkaste endringene og starte på nytt fra filen?")) return;
          store.drop(id); dirty = function () { return false; }; editSite(id);
        } }, "Forkast dem")) : null,
      site.staleDraft ? h("div", { class: "status status--info draft-note", role: "status" },
        "Du har endringer som ikke ble sendt, men stedet er endret på main etterpå, så de er ikke hentet fram. ",
        h("button", { type: "button", class: "ghost", onclick: function (e) { store.drop(id); e.target.closest(".draft-note").remove(); } }, "Slett dem")) : null,
      jump,
      editor = h("div", { class: "editor" + (showEn ? "" : " hide-en") + (previewOn ? " editor--preview" : "") }, h("div", { class: "editor__panels" },
      section("topp", "Toppen", "Navnet, nøkkeltallene og vindrosen øverst på stedssiden.", h("div", { class: "grid" },
        field("Navn", data, "name", { onchange: function (v) { if (isNew) idInput.value = slug(v || ""); } }),
        isNew ? h("label", { class: "field" }, h("span", null, "Id (mappenavn og adresse)"), idInput, h("small", { class: "hint", id: "id-hint" }, "Små bokstaver, tall og bindestrek. Kan ikke endres senere.")) : null,
        field("Nivå", data, "level", { type: "select", options: [["", "–"]].concat(codes.LEVELS.map(function (l) { return [l, l]; })) }),
        field("Sesong", data, "season"),
        field("Sesong på engelsk", en, "season")),
        autoBox(true),
        categoriesField,
        field("Kursplass (egnet for elever)", data, "training_site", { type: "checkbox", falseValue: false }),
        h("div", { class: "subsection" }, h("h3", { class: "subhead" }, "Vindrosen"),
          h("p", { class: "hint" }, "Det forsiden og «Når kan det passe?» vurderer etter. Hvilke retninger hver start passer for, står under «Start og landing»."),
          rose(), h("div", { class: "grid" },
            field("Kilde for retningene", data.wind_directions, "source", { type: "select", options: [["", "–"]].concat(codes.SOURCES.map(function (s) { return [s, s]; })) }),
            field("Egen vindgrense (m/s)", data.wind_limits, "max_wind", { type: "number", step: "0.5", min: "0", max: "20", hint: "Tom: den felles grensen (7 m/s)." }),
            field("Vind for å holde seg oppe (m/s)", data.wind_limits, "soar_min_wind", { type: "number", step: "0.5", min: "0", max: "20", hint: "Bare en merknad, aldri en grense." }))),
        isApprover() && !isNew ? h("div", { class: "subsection" }, h("h3", { class: "subhead" }, "Gjennomgang"),
          h("p", { class: "hint" }, "Sett «gjennomgått» når du har sjekket retninger, farer, landinger og posisjoner mot det klubben vet."),
          h("div", { class: "grid" },
            field("Status", data, "status", { type: "select", options: [["draft", "Kladd"], ["reviewed", "Gjennomgått"]], onchange: touch }),
            reviewBox)) : null),
      section("tekst", "Tekst", "Markdown. Innledningen først, så avsnittene med ## Start, ## Landing og så videre. Innledningen står øverst på stedssiden, og avsnittene under «Start og landing».",
        h("div", { class: "pair" }, field("Norsk", site.nb, "body", { type: "md", keepEmpty: true }), field("Engelsk", site.en, "body", { type: "md", keepEmpty: true, en: true }))),
      listSection("hazards", { lead: "Farer for hele stedet, i den gule boksen på stedssiden." }),
      section("start", "Start og landing", isNew ? "Klikk i kartet der starten er, og dra punktene på plass. Kommunen, regionen og høydene hentes fra Kartverket." : "Dra punktene på plass. Kommunen og høydene hentes fra Kartverket når du flytter starten eller hovedlandingen.", mapEl,
        h("p", { class: "legend" }, h("span", null, h("span", { class: "dot dot--launch" }), "Start"), h("span", null, h("span", { class: "dot dot--landing" }), "Landing"),
          h("span", null, h("span", { class: "dot dot--parking" }), "Parkering")),
        autoBox(),
        h("details", { class: "coords" }, h("summary", null, "Skriv inn koordinatene"), coordBox),
        listSection("launches", { inline: true, intro: "«Starter per vindretning» på stedssiden: retningene hver start passer for, og en kort beskrivelse." }),
        listSection("landings", { inline: true }),
        field("Ingen fast landing (man lander der det passer)", data, "no_fixed_landing", { type: "checkbox" })),
      section("adkomst", "Adkomst", null,
        h("div", { class: "pair" }, field("Parkering", data.access, "parking_text", { type: "textarea" }), field("Parkering på engelsk", en.access, "parking_text", { type: "textarea" })),
        h("div", { class: "pair" }, field("Veien opp", data.access, "route_text", { type: "textarea" }), field("Veien opp på engelsk", en.access, "route_text", { type: "textarea" })),
        field("Gåtid (minutter)", data.access, "walk_time_min", { type: "number", step: "1", min: "0" }),
        (data.access.routes || []).length ? h("p", { class: "readonly" }, "Gangrutene (GPX) endres i repoet sammen med filene, ikke her.") : null,
        listSection("parking", { inline: true })),
      listSection("links"),
      section("bilder", "Bilder", "Bildene på stedssiden. Nye bilder sendes med i det samme forslaget som resten av endringene.",
        existingImages(), imageNote,
        h("div", { class: "subsection" }, h("h3", { class: "subhead" }, "Nye bilder"),
          h("p", { class: "hint" }, "Oversiktsbilde nr. 1 er hovedbildet for stedet. Velg «Start» med retningen du starter mot, så havner bildet ved riktig start."),
          uploadList, licenseBox, h("div", { class: "actions" }, addButton, fileInput), imageStatus)),
      section("send", "Send forslaget", null, reviewList,
        field("Hva endrer du, og hvorfor?", proposal, "summary", { type: "textarea", keepEmpty: true, ref: function (el) { summaryInput = el; }, hint: "Vises i pull requesten. Ikke skriv telefonnummer eller annet som ikke skal være offentlig." }),
        field("Kilde (valgfritt)", proposal, "source", { keepEmpty: true, hint: "For eksempel «befaring 12.6.2027» eller en lenke." }),
        h("div", { class: "actions" }, sendButton), sendStatus,
        isApprover() && !isNew ? h("details", { class: "danger-zone" }, h("summary", null, "Fjern stedet"),
          h("p", { class: "hint" }, "Lager et forslag om å fjerne stedet med alle filene. Det fjernes først når forslaget er lest og flettet."),
          field("Hvorfor skal stedet fjernes?", removeReason, "text", { type: "textarea", keepEmpty: true }),
          h("div", { class: "actions" }, removeButton)) : null)), preview),
      sendbar,
    );
    main.classList.toggle("main--wide", previewOn);
    markCurrent("topp");
    baseline = draft ? snapshot({ data: fileData, en: fileEn, body: fileBody }) : snapshot();
    launchCheck();
    changed();
    onMainChange = function () { launchCheck(); changed(); };
    drawMap();
    drawAuto();
    drawPreview();
  }

  // --- Personer og logg (eiere) ---

  function people() {
    var box = h("div", null, "Henter …");
    var person = { email: "", name: "", role: "editor", regions: "" };
    var st = h("div", { class: "status", role: "status", hidden: true });
    var load = function () {
      api("GET", "/api/people").then(function (d) {
        if (!d.okay) { box.replaceChildren(d.error || "Kunne ikke hente listen."); return; }
        box.replaceChildren(h("table", null, h("thead", null, h("tr", null, h("th", null, "Navn"), h("th", null, "E-post"), h("th", null, "Rolle"), h("th", null, "Regioner"), h("th", null, ""))),
          h("tbody", null,
            d.owners.map(function (o) {
              var mine = o.email === me.email;
              return h("tr", null, h("td", null, o.name || (mine ? h("span", { class: "missing" }, "Mangler") : "–")), h("td", null, o.email), h("td", null, "eier"), h("td", null, "alle"),
                h("td", null, mine ? h("button", { type: "button", onclick: function () {
                  var name = window.prompt("Navnet ditt, slik det vises i pull requestene og som «gjennomgått av»:", o.name || "");
                  if (name === null) return;
                  api("POST", "/api/me", { name: name }).then(function (r) {
                    if (r.okay) { me.name = r.name; status(st, "ok", "Navnet er lagret."); load(); } else status(st, "error", r.error);
                  });
                } }, o.name ? "Endre navnet" : "Legg inn navnet") : ""));
            }),
            d.people.map(function (p) {
              return h("tr", null, h("td", null, p.name), h("td", null, p.email), h("td", null, ROLE[p.role]), h("td", null, p.regions.join(", ") || "alle"),
                h("td", null, h("button", { type: "button", class: "danger", onclick: function () {
                  if (!window.confirm("Fjerne tilgangen til " + p.email + "?")) return;
                  api("DELETE", "/api/people?email=" + encodeURIComponent(p.email)).then(function (r) { if (r.okay) load(); else status(st, "error", r.error); });
                } }, "Fjern")));
            }))));
      });
    };
    load();
    show(h("h1", null, "Personer"),
      me.name ? null : h("p", { class: "status status--error" }, "Du har ikke noe navn ennå. Legg det inn i tabellen under, så kan du sette «gjennomgått»."),
      h("p", { class: "hint" }, "Eierne står i hemmeligheten EDITOR_OWNERS og kan bare endres i Cloudflare. Navnet setter hver eier selv. Personen logger inn med Google, Microsoft eller en engangskode på e-post, og kommer bare inn når adressen står her."),
      h("section", { class: "card" }, box),
      h("section", { class: "card" }, h("h2", null, "Legg til eller endre"), h("div", { class: "grid" },
        field("E-post", person, "email", { type: "email", keepEmpty: true }),
        field("Navn (vises i pull requestene)", person, "name", { keepEmpty: true }),
        field("Rolle", person, "role", { type: "select", options: [["editor", "Redaktør: foreslå endringer og nye steder"], ["approver", "Godkjenner: også gjennomgå og fjerne steder"]] }),
        field("Regioner (kommaseparert, tom for alle)", person, "regions", { keepEmpty: true, list: "regions" })),
        h("datalist", { id: "regions" }, index.regions.map(function (r) { return h("option", { value: r }); })),
        h("div", { class: "actions" }, h("button", { type: "button", class: "primary", onclick: function () {
          api("POST", "/api/people", person).then(function (r) { if (r.okay) { status(st, "ok", "Lagret."); load(); } else status(st, "error", r.error); });
        } }, "Lagre")), st));
  }

  function log() {
    var box = h("div", null, "Henter …");
    show(h("h1", null, "Logg"), h("section", { class: "card" }, box));
    api("GET", "/api/log").then(function (d) {
      if (!d.okay) { box.replaceChildren(d.error || ""); return; }
      box.replaceChildren(h("table", null, h("thead", null, h("tr", null, h("th", null, "Når"), h("th", null, "Hvem"), h("th", null, "Hva"), h("th", null, "Detaljer"))),
        h("tbody", null, d.log.map(function (r) {
          var link = /^https:\/\/github\.com\//.test(r.details || "") ? h("a", { href: r.details, target: "_blank", rel: "noopener" }, r.details) : r.details;
          return h("tr", null, h("td", null, r.at.slice(0, 16).replace("T", " ")), h("td", null, r.actor), h("td", null, r.action + (r.subject ? " · " + r.subject : "")), h("td", null, link));
        }))));
    });
  }
})();
