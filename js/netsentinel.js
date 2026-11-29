/**
 * NetSentinel core logic. Works in the browser and in Node tests.
 * All data is local. This module never performs network scans,
 * packet capture, or Bluetooth/Wi-Fi discovery.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NetSentinel = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SCHEMA_VERSION = 1;
  var MAX_NAME = 80;
  var MAX_NOTES = 280;
  var MAX_NETWORKS = 100;
  var MAX_DEVICES = 200;
  var MAX_JOURNAL = 90;

  var DEVICE_TYPES = [
    "phone",
    "laptop",
    "tablet",
    "watch",
    "speaker",
    "headphones",
    "tv",
    "camera",
    "tracker",
    "router",
    "other"
  ];

  var CHECKIN_STATUSES = ["trusted", "unsure", "public"];

  var HYGIENE_ITEMS = [
    {
      id: "router-password",
      title: "Default router password changed",
      detail:
        "Log into your router from a device already on your home network and replace the factory admin password with a unique one. Use the official manual or the label on the router — this app never logs into routers for you."
    },
    {
      id: "unique-admin",
      title: "Router admin password is unique",
      detail:
        "Do not reuse a password you use for email, banking, or shopping. A password manager helps you keep a unique one."
    },
    {
      id: "guest-network",
      title: "Guest network for visitors",
      detail:
        "Most home routers can offer a separate guest Wi-Fi name. Visitors and temporary devices can use that instead of your main network."
    },
    {
      id: "autojoin-off",
      title: "Auto-join is off for open networks",
      detail:
        "On iPhone: Settings → Wi-Fi → (i) next to a network → Auto-Join. On Android: Wi-Fi network details → Auto-connect. Turn auto-join off for cafes, airports, and other open or public networks."
    },
    {
      id: "bt-discoverable",
      title: "Bluetooth is not left discoverable",
      detail:
        "Keep Bluetooth on when you need it (earbuds, watches, cars), but avoid leaving the phone in a 'visible to all' or pairing mode when you are done. Use your phone's own Bluetooth settings."
    },
    {
      id: "tracker-scan",
      title: "I know how to scan for unknown trackers",
      detail:
        "Use the built-in tools: Apple's Tracker Detect / Find My unknown-tracker alerts, and Google's 'Unknown trackers' or 'Find unknown trackers' on Android. This app does not scan Bluetooth devices."
    },
    {
      id: "iot-segment",
      title: "Cameras and smart plugs are separated if I can",
      detail:
        "If your router supports it, put cameras, plugs, and other smart-home gear on a guest or IoT network so they cannot reach your phones and laptops directly."
    },
    {
      id: "router-updates",
      title: "Router software is up to date",
      detail:
        "Check the router's admin page or the maker's official app for firmware updates. Replace equipment that no longer gets updates."
    }
  ];

  function nowIso() {
    return new Date().toISOString();
  }

  function makeId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "ns-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function sanitizeText(value, max) {
    if (typeof value !== "string") return "";
    var text = value.replace(/\s+/g, " ").trim();
    if (text.length > max) text = text.slice(0, max).trim();
    return text;
  }

  function normalizeKey(value) {
    return sanitizeText(value, MAX_NAME).toLowerCase();
  }

  function defaultHygiene() {
    var checks = {};
    for (var i = 0; i < HYGIENE_ITEMS.length; i++) {
      checks[HYGIENE_ITEMS[i].id] = false;
    }
    return checks;
  }

  function defaultState() {
    return {
      version: SCHEMA_VERSION,
      networks: [],
      devices: [],
      journal: [],
      hygiene: defaultHygiene(),
      updatedAt: null
    };
  }

  function addNetwork(list, name, notes) {
    var networks = Array.isArray(list) ? list.slice() : [];
    var cleanName = sanitizeText(name, MAX_NAME);
    var cleanNotes = sanitizeText(notes || "", MAX_NOTES);
    if (!cleanName) {
      return { ok: false, error: "Enter a Wi-Fi name." };
    }
    if (networks.length >= MAX_NETWORKS) {
      return { ok: false, error: "The trusted list is full (100 names)." };
    }
    var key = normalizeKey(cleanName);
    for (var i = 0; i < networks.length; i++) {
      if (normalizeKey(networks[i].name) === key) {
        return { ok: false, error: "That Wi-Fi name is already on your list." };
      }
    }
    var item = {
      id: makeId(),
      name: cleanName,
      notes: cleanNotes,
      addedAt: nowIso()
    };
    networks.push(item);
    return { ok: true, list: networks, item: item };
  }

  function removeById(list, id) {
    var items = Array.isArray(list) ? list.slice() : [];
    var next = [];
    var removed = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === id) {
        removed = items[i];
      } else {
        next.push(items[i]);
      }
    }
    if (!removed) return { ok: false, error: "Item not found.", list: items };
    return { ok: true, list: next, item: removed };
  }

  function isTrustedNetworkName(list, name) {
    var key = normalizeKey(name);
    if (!key || !Array.isArray(list)) return false;
    for (var i = 0; i < list.length; i++) {
      if (normalizeKey(list[i].name) === key) return true;
    }
    return false;
  }

  function addDevice(list, input) {
    var devices = Array.isArray(list) ? list.slice() : [];
    var src = input && typeof input === "object" ? input : {};
    var cleanName = sanitizeText(src.name, MAX_NAME);
    var type = typeof src.type === "string" ? src.type.trim().toLowerCase() : "";
    var cleanNotes = sanitizeText(src.notes || "", MAX_NOTES);
    if (!cleanName) {
      return { ok: false, error: "Enter a device name." };
    }
    if (DEVICE_TYPES.indexOf(type) === -1) {
      return { ok: false, error: "Choose a device type." };
    }
    if (devices.length >= MAX_DEVICES) {
      return { ok: false, error: "The device list is full (200 devices)." };
    }
    var key = normalizeKey(cleanName);
    for (var i = 0; i < devices.length; i++) {
      if (normalizeKey(devices[i].name) === key && devices[i].type === type) {
        return { ok: false, error: "That device is already on your list." };
      }
    }
    var item = {
      id: makeId(),
      name: cleanName,
      type: type,
      notes: cleanNotes,
      addedAt: nowIso()
    };
    devices.push(item);
    return { ok: true, list: devices, item: item };
  }

  function setHygiene(checks, id, value) {
    var next = defaultHygiene();
    var src = checks && typeof checks === "object" ? checks : {};
    for (var i = 0; i < HYGIENE_ITEMS.length; i++) {
      var key = HYGIENE_ITEMS[i].id;
      next[key] = src[key] === true;
    }
    if (!Object.prototype.hasOwnProperty.call(next, id)) {
      return { ok: false, error: "Unknown checklist item.", checks: next };
    }
    next[id] = value === true;
    return { ok: true, checks: next };
  }

  function hygieneScore(checks) {
    var total = HYGIENE_ITEMS.length;
    var done = 0;
    var src = checks && typeof checks === "object" ? checks : {};
    for (var i = 0; i < HYGIENE_ITEMS.length; i++) {
      if (src[HYGIENE_ITEMS[i].id] === true) done += 1;
    }
    return {
      done: done,
      total: total,
      percent: total === 0 ? 0 : Math.round((done / total) * 100)
    };
  }

  function addCheckIn(list, input) {
    var journal = Array.isArray(list) ? list.slice() : [];
    var src = input && typeof input === "object" ? input : {};
    var status = typeof src.status === "string" ? src.status.trim().toLowerCase() : "";
    if (CHECKIN_STATUSES.indexOf(status) === -1) {
      return { ok: false, error: "Choose how this connection feels." };
    }
    var item = {
      id: makeId(),
      status: status,
      note: sanitizeText(src.note || "", MAX_NOTES),
      at: src.at && !isNaN(Date.parse(src.at)) ? new Date(src.at).toISOString() : nowIso()
    };
    journal.unshift(item);
    if (journal.length > MAX_JOURNAL) journal = journal.slice(0, MAX_JOURNAL);
    return { ok: true, list: journal, item: item };
  }

  function serializeState(state) {
    var base = defaultState();
    var src = isPlainObject(state) ? state : {};
    base.networks = Array.isArray(src.networks) ? src.networks : [];
    base.devices = Array.isArray(src.devices) ? src.devices : [];
    base.journal = Array.isArray(src.journal) ? src.journal : [];
    var hygiene = setHygiene(src.hygiene, HYGIENE_ITEMS[0].id, (src.hygiene || {})[HYGIENE_ITEMS[0].id]);
    base.hygiene = hygiene.checks;
    base.updatedAt = src.updatedAt || nowIso();
    return JSON.stringify(base, null, 2);
  }

  function isValidNetwork(item) {
    return (
      isPlainObject(item) &&
      typeof item.id === "string" &&
      item.id.length > 0 &&
      typeof item.name === "string" &&
      sanitizeText(item.name, MAX_NAME) === item.name &&
      item.name.length > 0 &&
      typeof item.notes === "string" &&
      item.notes.length <= MAX_NOTES
    );
  }

  function isValidDevice(item) {
    return (
      isPlainObject(item) &&
      typeof item.id === "string" &&
      item.id.length > 0 &&
      typeof item.name === "string" &&
      sanitizeText(item.name, MAX_NAME) === item.name &&
      item.name.length > 0 &&
      DEVICE_TYPES.indexOf(item.type) !== -1 &&
      typeof item.notes === "string" &&
      item.notes.length <= MAX_NOTES
    );
  }

  function isValidJournal(item) {
    return (
      isPlainObject(item) &&
      typeof item.id === "string" &&
      item.id.length > 0 &&
      CHECKIN_STATUSES.indexOf(item.status) !== -1 &&
      typeof item.note === "string" &&
      item.note.length <= MAX_NOTES &&
      typeof item.at === "string"
    );
  }

  function parseState(raw) {
    var data;
    if (isPlainObject(raw)) {
      data = raw;
    } else if (typeof raw === "string") {
      if (!raw.trim()) return { ok: false, error: "Nothing to import." };
      try {
        data = JSON.parse(raw);
      } catch (err) {
        return { ok: false, error: "That file is not valid JSON." };
      }
    } else {
      return { ok: false, error: "Nothing to import." };
    }
    if (!isPlainObject(data)) {
      return { ok: false, error: "The file does not look like a NetSentinel backup." };
    }
    if (data.version !== SCHEMA_VERSION) {
      return { ok: false, error: "This backup is from an unsupported version." };
    }
    if (!Array.isArray(data.networks) || !Array.isArray(data.devices) || !Array.isArray(data.journal)) {
      return { ok: false, error: "The backup is missing required lists." };
    }
    if (data.networks.length > MAX_NETWORKS || data.devices.length > MAX_DEVICES || data.journal.length > MAX_JOURNAL) {
      return { ok: false, error: "The backup exceeds size limits." };
    }
    for (var i = 0; i < data.networks.length; i++) {
      if (!isValidNetwork(data.networks[i])) {
        return { ok: false, error: "The backup has an invalid Wi-Fi entry." };
      }
    }
    for (var j = 0; j < data.devices.length; j++) {
      if (!isValidDevice(data.devices[j])) {
        return { ok: false, error: "The backup has an invalid device entry." };
      }
    }
    for (var k = 0; k < data.journal.length; k++) {
      if (!isValidJournal(data.journal[k])) {
        return { ok: false, error: "The backup has an invalid check-in." };
      }
    }
    var hygiene = defaultHygiene();
    if (data.hygiene && typeof data.hygiene === "object") {
      for (var h = 0; h < HYGIENE_ITEMS.length; h++) {
        var hid = HYGIENE_ITEMS[h].id;
        hygiene[hid] = data.hygiene[hid] === true;
      }
    }
    var state = defaultState();
    state.networks = data.networks;
    state.devices = data.devices;
    state.journal = data.journal;
    state.hygiene = hygiene;
    state.updatedAt = typeof data.updatedAt === "string" ? data.updatedAt : nowIso();
    return { ok: true, state: state };
  }

  function readConnectionContext(nav) {
    var source = nav || (typeof navigator !== "undefined" ? navigator : {});
    var info = {
      online: source.onLine !== false,
      type: "unknown",
      effectiveType: "unknown",
      downlink: null,
      rtt: null,
      saveData: false,
      supported: false,
      notice:
        "Browsers do not share your Wi-Fi name or nearby Bluetooth devices with a web page. This panel only shows what this browser already knows about its own connection."
    };
    var conn = source.connection || source.mozConnection || source.webkitConnection;
    if (conn) {
      info.supported = true;
      if (typeof conn.type === "string" && conn.type) info.type = conn.type;
      if (typeof conn.effectiveType === "string" && conn.effectiveType) info.effectiveType = conn.effectiveType;
      if (typeof conn.downlink === "number") info.downlink = conn.downlink;
      if (typeof conn.rtt === "number") info.rtt = conn.rtt;
      info.saveData = conn.saveData === true;
    }
    return info;
  }

  function checkInAdvice(status) {
    if (status === "trusted") {
      return "You marked this as a network you trust. Still useful: confirm the name on your phone matches a name on your list, and keep auto-join off for public networks.";
    }
    if (status === "unsure") {
      return "If you are not sure, avoid banking or work logins until you can confirm the network name with the official desk, staff, or your own router label. Prefer your phone's cellular connection when it matters.";
    }
    if (status === "public") {
      return "On public Wi-Fi, skip sensitive logins, ignore password prompts that appear as pop-up pages unless you started them, and turn auto-join off when you leave. A personal hotspot is often safer.";
    }
    return "";
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    DEVICE_TYPES: DEVICE_TYPES,
    CHECKIN_STATUSES: CHECKIN_STATUSES,
    HYGIENE_ITEMS: HYGIENE_ITEMS,
    MAX_NAME: MAX_NAME,
    MAX_NOTES: MAX_NOTES,
    MAX_NETWORKS: MAX_NETWORKS,
    MAX_DEVICES: MAX_DEVICES,
    MAX_JOURNAL: MAX_JOURNAL,
    sanitizeText: sanitizeText,
    defaultState: defaultState,
    addNetwork: addNetwork,
    removeById: removeById,
    isTrustedNetworkName: isTrustedNetworkName,
    addDevice: addDevice,
    setHygiene: setHygiene,
    hygieneScore: hygieneScore,
    addCheckIn: addCheckIn,
    serializeState: serializeState,
    parseState: parseState,
    readConnectionContext: readConnectionContext,
    checkInAdvice: checkInAdvice
  };
});
