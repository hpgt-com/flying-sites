// «Meld fra» på stedssiden (site.njk, #report, foldet) og på /meld-fra/ (generelt, uten sted): skjemaet sendes til
// datatjenesten (/v1/report, workers/data/src/report.js), som sjekker Turnstile-tokenet og lager en sak til
// klubben. Når den svarer med adressen til saken, lenker takken dit, så avsenderen kan følge med på hva som skjer.
// På stedssiden lastes Cloudflares Turnstile-skript først når skjemaet åpnes, så et besøk som ikke bruker det,
// aldri kontakter Cloudflare. På /meld-fra/ er skjemaet selve siden, så det lastes med en gang.
// Bilder (når site.reportImages er på): hvert bilde skaleres ned til høyst MAX_EDGE px og tegnes på nytt som JPEG her,
// så GPS og andre metadata aldri forlater telefonen og originalen aldri lastes opp. Etter at meldingen er sendt, lastes
// hvert bilde opp til adressen datatjenesten ga (workers/data/src/report-images.js).
(function () {
  "use strict";

  var FS = window.FlyingSites;
  var box = document.getElementById("report");
  var form = document.getElementById("report-form");
  if (!FS || !box || !form) return;
  var statusEl = document.getElementById("report-status");
  var checkEl = document.getElementById("report-check");
  var sendEl = form.querySelector(".report__send");
  var token = "", widget = null, loading = false;
  // Knappen er av i HTML-en til skriptet kjører (macros.njk), så nettleseren aldri sender skjemaet på egen hånd.
  sendEl.disabled = false;

  // --- Bilder ---
  var MAX_IMAGES = 3, MAX_EDGE = 2400, QUALITY = 0.85;
  var imagesEl = document.getElementById("report-images");
  var filesEl = document.getElementById("report-files");
  var listEl = document.getElementById("report-image-list");
  var templateEl = document.getElementById("report-image-template");
  var images = []; // [{ file, li }]
  if (imagesEl && filesEl && listEl && templateEl && window.createImageBitmap) {
    imagesEl.hidden = false;
    filesEl.addEventListener("change", function () {
      Array.prototype.forEach.call(filesEl.files, function (file) {
        if (images.length >= MAX_IMAGES) { say("imagesTooMany", "error"); return; }
        var li = templateEl.content.firstElementChild.cloneNode(true);
        li.querySelector(".report__image-name").textContent = file.name + " (" + Math.round(file.size / 1024) + " kB)";
        var entry = { file: file, li: li };
        li.querySelector(".report__remove").addEventListener("click", function () {
          images = images.filter(function (e) { return e !== entry; });
          li.remove();
          say("");
          filesEl.disabled = images.length >= MAX_IMAGES;
        });
        images.push(entry);
        listEl.appendChild(li);
        thumbnail(entry);
      });
      filesEl.value = "";
      filesEl.disabled = images.length >= MAX_IMAGES;
    });
  }
  // Miniatyren i kortet, tegnet på et lerret, så siden ikke trenger å tillate blob:-adresser i img-src. Kan bildet
  // ikke leses, sier skjemaet fra nå og ikke først når det sendes.
  function thumbnail(e) {
    window.createImageBitmap(e.file, { imageOrientation: "from-image" }).then(function (bmp) {
      var canvas = e.li.querySelector(".report__thumb"), side = 144, scale = Math.max(side / bmp.width, side / bmp.height);
      canvas.width = canvas.height = side;
      canvas.getContext("2d").drawImage(bmp, (side - bmp.width * scale) / 2, (side - bmp.height * scale) / 2, bmp.width * scale, bmp.height * scale);
      if (bmp.close) bmp.close();
      canvas.hidden = false;
    }).catch(function () { if (images.indexOf(e) !== -1) sayUnreadable(e.file.name); });
  }
  function sayUnreadable(name) {
    statusEl.textContent = FS.t("report.imageUnreadable", { name: name });
    statusEl.className = "report__status report__status--error";
  }
  function imageMeta(e) {
    var li = e.li;
    return { kind: li.querySelector("[name=imageKind]").value, photographer: li.querySelector("[name=photographer]").value.trim(),
      people: li.querySelector("[name=people]").value, rights: li.querySelector("[name=rights]").checked };
  }
  // Bildet som en ny JPEG, høyst MAX_EDGE px, rotert slik telefonen tok det. Et nytt bilde fra lerretet har ingen
  // metadata. Avvises med filnavnet når nettleseren ikke kan lese formatet (for eksempel HEIC utenfor Safari).
  function shrink(file) {
    return window.createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bmp) {
      var scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
      var canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
      if (bmp.close) bmp.close();
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error("encode")); }, "image/jpeg", QUALITY);
      });
    }).catch(function () { throw { unreadable: file.name }; });
  }
  // Laster opp bildene ett og ett. Gir antallet som ikke kom fram.
  function upload(blobs, uploads) {
    var failed = 0, i = 0;
    function next() {
      if (i >= blobs.length) return Promise.resolve(failed);
      var u = uploads && uploads[i], blob = blobs[i];
      i++;
      if (!u || typeof u.url !== "string" || u.url.indexOf("/v1/report-image?") !== 0) { failed++; return next(); }
      statusEl.textContent = FS.t("report.uploading", { n: i, total: blobs.length });
      return fetch(new URL(u.url, box.getAttribute("data-url")).href, { method: "PUT", credentials: "omit", headers: { "content-type": "image/jpeg" }, body: blob })
        .then(function (r) { if (!r.ok) failed++; }, function () { failed++; }).then(next);
    }
    return next();
  }

  function say(key, kind) {
    statusEl.textContent = key ? FS.t("report." + key) : "";
    statusEl.className = "report__status" + (kind ? " report__status--" + kind : "");
  }
  // Takken med lenke til saken: «Takk! Meldingen er sendt til klubben som sak #171.» Bare en sak i stedets eget
  // repo får lenke.
  var ISSUE_URL = /^https:\/\/github\.com\/hpgt-com\/flying-sites\/issues\/\d+$/;
  function saySent(d) {
    if (!d || !Number.isInteger(d.issue) || typeof d.url !== "string" || !ISSUE_URL.test(d.url)) { say("sent", "ok"); return; }
    var parts = FS.t("report.sentIssue").split("{link}");
    var a = document.createElement("a");
    a.href = d.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = FS.t("report.issueLink", { n: d.issue });
    statusEl.textContent = "";
    statusEl.append(parts[0], a, parts[1] || "");
    statusEl.className = "report__status report__status--ok";
  }

  function render() {
    widget = window.turnstile.render(checkEl, {
      // Vanlig størrelse er 300 px bred. Er det ikke plass (320 px brede telefoner), brukes den smale.
      // Målt på skjemaet, for feltet er skjult til det har innhold.
      size: checkEl.parentElement.clientWidth < 300 ? "compact" : "normal",
      sitekey: box.getAttribute("data-sitekey"),
      language: document.documentElement.lang || "auto",
      theme: document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light",
      callback: function (t) { token = t; },
      "expired-callback": function () { token = ""; },
      "error-callback": function () { token = ""; say("checkFailed", "error"); },
    });
  }
  function loadTurnstile() {
    if (widget !== null || loading) return;
    if (window.turnstile) { render(); return; }
    loading = true;
    var s = document.createElement("script");
    s.src = globalThis.FSTrustedTypes.scriptURL("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
    s.async = true;
    s.onload = function () { loading = false; render(); };
    s.onerror = function () { loading = false; say("checkFailed", "error"); };
    document.head.appendChild(s);
  }
  if (box.tagName !== "DETAILS") loadTurnstile();
  else {
    box.addEventListener("toggle", function () { if (box.open) loadTurnstile(); });
    if (box.open) loadTurnstile();
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var message = form.elements.message.value.trim();
    if (message.length < 10) { say("tooShort", "error"); form.elements.message.focus(); return; }
    var meta = images.map(imageMeta);
    if (meta.some(function (m) { return !m.photographer || !m.people || !m.rights; })) { say("imageIncomplete", "error"); return; }
    if (!token) { say("waitCheck", "error"); return; }
    sendEl.disabled = true;
    say(images.length ? "preparing" : "sending");
    var blobs = [];
    Promise.all(images.map(function (e) { return shrink(e.file); })).then(function (b) {
      blobs = b;
      say("sending");
      return fetch(box.getAttribute("data-url"), {
        method: "POST",
        credentials: "omit",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: box.getAttribute("data-site"), kind: form.elements.kind.value, message: message, name: form.elements.name.value.trim(), token: token,
          images: meta.length ? meta : undefined }),
      });
    }).then(function (r) {
      if (r.ok) {
        FS.track("report/sent/" + (box.getAttribute("data-site") || "general"));
        return r.json().catch(function () { return null; }).then(function (d) {
          return (blobs.length ? upload(blobs, d && d.uploads) : Promise.resolve(0)).then(function (failed) {
            form.reset();
            images = [];
            if (listEl) listEl.replaceChildren();
            if (filesEl) filesEl.disabled = false;
            saySent(d);
            if (failed) statusEl.append(" " + FS.t("report.imagesFailed", { n: failed }));
          });
        });
      } else {
        say(r.status === 429 ? "limit" : r.status === 403 ? "checkFailed" : "failed", "error");
      }
    }).catch(function (err) {
      if (err && err.unreadable) sayUnreadable(err.unreadable);
      else say("failed", "error");
    }).then(function () {
      sendEl.disabled = false;
      token = "";
      if (window.turnstile && widget !== null) window.turnstile.reset(widget);
    });
  });
})();
