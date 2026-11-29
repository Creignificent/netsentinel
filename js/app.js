(function () {
  "use strict";

  var NS = window.NetSentinel;
  var store = window.NetSentinelStore.createStore(window.localStorage);
  var state = store.load();
  var liveRegion;

  function $(id) {
    return document.getElementById(id);
  }

  function announce(message) {
    if (!liveRegion) return;
    liveRegion.textContent = message;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatWhen(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    });
  }

  function persist() {
    state = store.save(state);
    render();
  }

  function renderConnection() {
    var info = NS.readConnectionContext(navigator);
    var status = info.online ? "This browser is online." : "This browser is offline.";
    var rows = [
      ["Status", status],
      ["Connection type", info.type],
      ["Effective type", info.effectiveType],
      ["Downlink (Mbps, estimate)", info.downlink == null ? "not available" : String(info.downlink)],
      ["Round-trip (ms, estimate)", info.rtt == null ? "not available" : String(info.rtt)],
      ["Data-saver mode", info.saveData ? "on" : "off"]
    ];
    var html = '<p class="notice">' + escapeHtml(info.notice) + "</p><dl class=\"facts\">";
    for (var i = 0; i < rows.length; i++) {
      html += "<div><dt>" + escapeHtml(rows[i][0]) + "</dt><dd>" + escapeHtml(rows[i][1]) + "</dd></div>";
    }
    html += "</dl>";
    if (!info.supported) {
      html += '<p class="muted">This browser does not expose the Network Information API, so type and speed estimates are unavailable. That is expected in Firefox and some privacy settings.</p>';
    }
    $("connection-panel").innerHTML = html;
  }

  function renderNetworks() {
    var list = $("network-list");
    if (!state.networks.length) {
      list.innerHTML = '<p class="muted">No trusted Wi-Fi names yet. Add the names you already know, such as your home network. This app cannot see the name of the network you are on.</p>';
      return;
    }
    var html = "<ul class=\"roster\">";
    for (var i = 0; i < state.networks.length; i++) {
      var item = state.networks[i];
      html +=
        '<li><div><strong>' +
        escapeHtml(item.name) +
        "</strong>" +
        (item.notes ? '<span class="muted">' + escapeHtml(item.notes) + "</span>" : "") +
        "</div><button type=\"button\" class=\"danger ghost\" data-remove-network=\"" +
        escapeHtml(item.id) +
        '">Remove</button></li>';
    }
    html += "</ul>";
    list.innerHTML = html;
  }

  function renderDevices() {
    var list = $("device-list");
    if (!state.devices.length) {
      list.innerHTML = '<p class="muted">No known devices yet. Add phones, laptops, earbuds, and trackers that belong to you or your household, then compare that list with what your router or phone already shows.</p>';
      return;
    }
    var html = "<ul class=\"roster\">";
    for (var i = 0; i < state.devices.length; i++) {
      var item = state.devices[i];
      html +=
        '<li><div><strong>' +
        escapeHtml(item.name) +
        '</strong><span class="pill">' +
        escapeHtml(item.type) +
        "</span>" +
        (item.notes ? '<span class="muted">' + escapeHtml(item.notes) + "</span>" : "") +
        "</div><button type=\"button\" class=\"danger ghost\" data-remove-device=\"" +
        escapeHtml(item.id) +
        '">Remove</button></li>';
    }
    html += "</ul>";
    list.innerHTML = html;
  }

  function renderJournal() {
    var list = $("journal-list");
    if (!state.journal.length) {
      list.innerHTML = '<p class="muted">No check-ins yet.</p>';
      return;
    }
    var html = "<ol class=\"journal\">";
    for (var i = 0; i < Math.min(state.journal.length, 12); i++) {
      var item = state.journal[i];
      var label = item.status === "trusted" ? "Trusted" : item.status === "unsure" ? "Not sure" : "Public / untrusted";
      html +=
        '<li data-status="' +
        escapeHtml(item.status) +
        '"><div><strong>' +
        escapeHtml(label) +
        '</strong><time datetime="' +
        escapeHtml(item.at) +
        '">' +
        escapeHtml(formatWhen(item.at)) +
        "</time></div>" +
        (item.note ? "<p>" + escapeHtml(item.note) + "</p>" : "") +
        "</li>";
    }
    html += "</ol>";
    list.innerHTML = html;
  }

  function renderHygiene() {
    var score = NS.hygieneScore(state.hygiene);
    $("hygiene-score").textContent = score.done + " of " + score.total + " done (" + score.percent + "%)";
    $("hygiene-meter").style.width = score.percent + "%";
    $("hygiene-meter").parentElement.setAttribute("aria-valuenow", String(score.percent));
    var box = $("hygiene-list");
    var html = "";
    for (var i = 0; i < NS.HYGIENE_ITEMS.length; i++) {
      var item = NS.HYGIENE_ITEMS[i];
      var checked = state.hygiene[item.id] === true;
      html +=
        '<label class="check"><input type="checkbox" data-hygiene="' +
        escapeHtml(item.id) +
        '"' +
        (checked ? " checked" : "") +
        "><span><strong>" +
        escapeHtml(item.title) +
        "</strong><span class=\"muted\">" +
        escapeHtml(item.detail) +
        "</span></span></label>";
    }
    box.innerHTML = html;
  }

  function render() {
    renderConnection();
    renderNetworks();
    renderDevices();
    renderJournal();
    renderHygiene();
    $("advice").textContent = "";
  }

  function showFormError(id, message) {
    var node = $(id);
    node.textContent = message || "";
  }

  function onAddNetwork(event) {
    event.preventDefault();
    var result = NS.addNetwork(state.networks, $("network-name").value, $("network-notes").value);
    if (!result.ok) {
      showFormError("network-error", result.error);
      return;
    }
    state.networks = result.list;
    $("network-form").reset();
    showFormError("network-error", "");
    persist();
    announce("Added " + result.item.name + " to your trusted Wi-Fi list.");
  }

  function onAddDevice(event) {
    event.preventDefault();
    var result = NS.addDevice(state.devices, {
      name: $("device-name").value,
      type: $("device-type").value,
      notes: $("device-notes").value
    });
    if (!result.ok) {
      showFormError("device-error", result.error);
      return;
    }
    state.devices = result.list;
    $("device-form").reset();
    showFormError("device-error", "");
    persist();
    announce("Added " + result.item.name + " to your device list.");
  }

  function onCheckIn(event) {
    event.preventDefault();
    var chosen = document.querySelector('input[name="checkin-status"]:checked');
    var result = NS.addCheckIn(state.journal, {
      status: chosen ? chosen.value : "",
      note: $("checkin-note").value
    });
    if (!result.ok) {
      showFormError("checkin-error", result.error);
      return;
    }
    state.journal = result.list;
    showFormError("checkin-error", "");
    $("checkin-note").value = "";
    persist();
    $("advice").textContent = NS.checkInAdvice(result.item.status);
    announce("Saved today's check-in.");
  }

  function onExport() {
    var blob = new Blob([NS.serializeState(state)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "netsentinel-backup.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    announce("Backup file downloaded. Keep it on this device or in a place you trust.");
  }

  function onImport(event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = NS.parseState(String(reader.result || ""));
      if (!parsed.ok) {
        showFormError("data-error", parsed.error);
        return;
      }
      state = parsed.state;
      store.save(state);
      state = store.load();
      showFormError("data-error", "");
      render();
      announce("Backup imported.");
    };
    reader.onerror = function () {
      showFormError("data-error", "The file could not be read.");
    };
    reader.readAsText(file);
  }

  function onWipe() {
    if (!window.confirm("Delete all NetSentinel data stored in this browser? This cannot be undone unless you have a backup file.")) {
      return;
    }
    state = store.clear();
    showFormError("data-error", "");
    render();
    announce("All local NetSentinel data was deleted.");
  }

  function onClick(event) {
    var networkId = event.target.getAttribute("data-remove-network");
    if (networkId) {
      var networks = NS.removeById(state.networks, networkId);
      if (networks.ok) {
        state.networks = networks.list;
        persist();
        announce("Removed a Wi-Fi name from your list.");
      }
      return;
    }
    var deviceId = event.target.getAttribute("data-remove-device");
    if (deviceId) {
      var devices = NS.removeById(state.devices, deviceId);
      if (devices.ok) {
        state.devices = devices.list;
        persist();
        announce("Removed a device from your list.");
      }
    }
  }

  function onHygieneChange(event) {
    var id = event.target.getAttribute("data-hygiene");
    if (!id) return;
    var result = NS.setHygiene(state.hygiene, id, event.target.checked);
    if (!result.ok) return;
    state.hygiene = result.checks;
    persist();
  }

  function init() {
    liveRegion = $("live");
    $("network-form").addEventListener("submit", onAddNetwork);
    $("device-form").addEventListener("submit", onAddDevice);
    $("checkin-form").addEventListener("submit", onCheckIn);
    $("export-btn").addEventListener("click", onExport);
    $("import-file").addEventListener("change", onImport);
    $("wipe-btn").addEventListener("click", onWipe);
    document.addEventListener("click", onClick);
    $("hygiene-list").addEventListener("change", onHygieneChange);
    window.addEventListener("online", renderConnection);
    window.addEventListener("offline", renderConnection);
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
