(function () {
  "use strict";
  var cfg = window.VTV_CONFIG || {};
  var S = window.Story;
  var state = S.initial();
  var src = (new URLSearchParams(location.search).get("utm_source") || "direct").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "direct";
  // Counters only know these sources (keeps one request per event); anything else is "other".
  var KNOWN_SRC = ["direct", "tt1", "tt2", "tt3", "tt4", "tt5", "tt6", "ig1", "ig2", "ig3", "reddit1", "reddit2", "selftest"];
  var csrc = KNOWN_SRC.indexOf(src) >= 0 ? src : "other";

  // Anonymous counters (no personal data): one count per browser per event, total and per traffic source.
  var COUNTED = { view: "v", reached_gate: "g", intent: "i", waitlist: "w", custom_move: "c" };
  function count(event, data) {
    var base = cfg.counter, k = COUNTED[event];
    if (!base || !k) return;
    if (event === "intent") k += "_" + data.intent;
    var flag = "sw_counted_" + k;
    try { if (localStorage.getItem(flag)) return; localStorage.setItem(flag, "1"); } catch (e) { /* count anyway */ }
    fetch(base + k + "_" + csrc, { mode: "cors", keepalive: true }).catch(function () {});
  }

  function send(event, data) {
    count(event, data || {});
    var payload = Object.assign({ event: event, src: src, path: state.path.join(">"), ts: new Date().toISOString() }, data || {});
    try {
      var log = JSON.parse(localStorage.getItem("sw_events") || "[]");
      log.push(payload);
      localStorage.setItem("sw_events", JSON.stringify(log.slice(-200)));
    } catch (e) { /* storage blocked */ }
    // Formspree free tier has a small monthly quota: only send the events that decide the test.
    var REMOTE = { intent: 1, waitlist: 1, custom_move: 1 };
    if (!cfg.endpoint || !REMOTE[event]) return Promise.resolve(false);
    return fetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  var $ = function (id) { return document.getElementById(id); };

  function render() {
    var node = S.getNode(state.node);
    $("story-text").textContent = node.text;
    var box = $("choices");
    box.innerHTML = "";
    node.choices.forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = c.label;
      b.addEventListener("click", function () {
        state = S.choose(state, c.id);
        send("choice", { choice: c.id });
        render();
      });
      box.appendChild(b);
    });
    if (node.end) {
      $("custom-form").classList.add("hidden");
      $("gate").classList.remove("hidden");
      send("reached_gate");
    }
  }

  $("custom-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var t = S.sanitizeCustom($("custom-input").value);
    if (!t) return;
    state = S.addCustom(state, t);
    send("custom_move", { text: t });
    $("custom-input").value = "";
    $("custom-note").textContent = "Noted. In the full version the story would follow that move. For the prologue, pick a path above.";
  });

  document.querySelectorAll("[data-intent]").forEach(function (b) {
    b.addEventListener("click", function () {
      send("intent", { intent: b.getAttribute("data-intent") });
      $("intent-note").textContent = "Thanks — that helps us decide whether to build Chapter 1.";
    });
  });

  $("wl-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("wl-email").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $("wl-note").textContent = "Please enter a valid email."; return; }
    send("waitlist", { email: email }).then(function () {
      $("wl-note").textContent = "You're on the list. See you in Chapter 1.";
      $("wl-email").value = "";
    });
  });

  send("view");
  render();
})();
