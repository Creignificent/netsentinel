#!/usr/bin/env node
"use strict";

var assert = require("assert");
var path = require("path");
var NS = require(path.join(__dirname, "..", "js", "netsentinel.js"));
var Store = require(path.join(__dirname, "..", "js", "store.js"));

var passed = 0;
var failed = 0;
var failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("PASS  " + name);
  } catch (err) {
    failed += 1;
    failures.push({ name: name, error: err });
    console.log("FAIL  " + name);
    console.log("      " + (err && err.stack ? err.stack.split("\n").slice(0, 4).join("\n      ") : err));
  }
}

test("rejects an empty Wi-Fi name", function () {
  var result = NS.addNetwork([], "   ");
  assert.strictEqual(result.ok, false);
});

test("adds a unique Wi-Fi name and trims space", function () {
  var result = NS.addNetwork([], "  Home Net  ", " upstairs ");
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.list.length, 1);
  assert.strictEqual(result.item.name, "Home Net");
  assert.strictEqual(result.item.notes, "upstairs");
  assert.ok(result.item.id);
});

test("rejects a duplicate Wi-Fi name case-insensitively", function () {
  var first = NS.addNetwork([], "HomeNet");
  var second = NS.addNetwork(first.list, "homenet");
  assert.strictEqual(second.ok, false);
});

test("matches trusted names without regard to case", function () {
  var first = NS.addNetwork([], "CafeWiFi");
  assert.strictEqual(NS.isTrustedNetworkName(first.list, "cafewifi"), true);
  assert.strictEqual(NS.isTrustedNetworkName(first.list, "other"), false);
});

test("removes a network by id", function () {
  var first = NS.addNetwork([], "A");
  var removed = NS.removeById(first.list, first.item.id);
  assert.strictEqual(removed.ok, true);
  assert.strictEqual(removed.list.length, 0);
});

test("does not remove an unknown id", function () {
  var first = NS.addNetwork([], "A");
  var removed = NS.removeById(first.list, "missing");
  assert.strictEqual(removed.ok, false);
  assert.strictEqual(removed.list.length, 1);
});

test("rejects a device without a valid type", function () {
  var result = NS.addDevice([], { name: "Phone", type: "toaster" });
  assert.strictEqual(result.ok, false);
});

test("adds a device and blocks the same name+type", function () {
  var first = NS.addDevice([], { name: "Maya's iPhone", type: "phone" });
  assert.strictEqual(first.ok, true);
  var second = NS.addDevice(first.list, { name: "maya's iphone", type: "phone" });
  assert.strictEqual(second.ok, false);
  var otherType = NS.addDevice(first.list, { name: "Maya's iPhone", type: "tablet" });
  assert.strictEqual(otherType.ok, true);
});

test("hygiene score starts at zero and updates", function () {
  var start = NS.hygieneScore(NS.defaultState().hygiene);
  assert.strictEqual(start.done, 0);
  assert.strictEqual(start.total, NS.HYGIENE_ITEMS.length);
  assert.strictEqual(start.percent, 0);
  var next = NS.setHygiene({}, "router-password", true);
  assert.strictEqual(next.ok, true);
  var score = NS.hygieneScore(next.checks);
  assert.strictEqual(score.done, 1);
  assert.ok(score.percent > 0);
});

test("rejects an unknown hygiene id", function () {
  var result = NS.setHygiene({}, "not-a-real-item", true);
  assert.strictEqual(result.ok, false);
});

test("check-in requires a known status and keeps the newest first", function () {
  var bad = NS.addCheckIn([], { status: "maybe" });
  assert.strictEqual(bad.ok, false);
  var first = NS.addCheckIn([], { status: "public", note: "airport", at: "2026-11-28T12:00:00.000Z" });
  var second = NS.addCheckIn(first.list, { status: "trusted", note: "home", at: "2026-11-28T18:00:00.000Z" });
  assert.strictEqual(second.ok, true);
  assert.strictEqual(second.list[0].status, "trusted");
  assert.strictEqual(second.list[1].status, "public");
});

test("journal rotates at the max length", function () {
  var list = [];
  for (var i = 0; i < NS.MAX_JOURNAL + 5; i++) {
    var result = NS.addCheckIn(list, { status: "trusted", note: "n" + i });
    assert.strictEqual(result.ok, true);
    list = result.list;
  }
  assert.strictEqual(list.length, NS.MAX_JOURNAL);
});

test("serialize and parse round-trip a valid state", function () {
  var state = NS.defaultState();
  state.networks = NS.addNetwork([], "Home").list;
  state.devices = NS.addDevice([], { name: "Laptop", type: "laptop", notes: "work" }).list;
  state.journal = NS.addCheckIn([], { status: "unsure", note: "hotel" }).list;
  state.hygiene = NS.setHygiene(state.hygiene, "guest-network", true).checks;
  var raw = NS.serializeState(state);
  var parsed = NS.parseState(raw);
  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.state.networks[0].name, "Home");
  assert.strictEqual(parsed.state.devices[0].type, "laptop");
  assert.strictEqual(parsed.state.journal[0].status, "unsure");
  assert.strictEqual(parsed.state.hygiene["guest-network"], true);
  assert.strictEqual(parsed.state.hygiene["router-password"], false);
});

test("parse rejects invalid JSON and the wrong version", function () {
  assert.strictEqual(NS.parseState("nope").ok, false);
  assert.strictEqual(NS.parseState("").ok, false);
  var badVersion = JSON.parse(NS.serializeState(NS.defaultState()));
  badVersion.version = 99;
  assert.strictEqual(NS.parseState(JSON.stringify(badVersion)).ok, false);
});

test("parse rejects an invalid device in a backup", function () {
  var state = NS.defaultState();
  state.devices = [{ id: "1", name: "X", type: "phone", notes: "" }];
  var data = JSON.parse(NS.serializeState(state));
  data.devices[0].type = "scanner";
  assert.strictEqual(NS.parseState(JSON.stringify(data)).ok, false);
});

test("connection context never claims to know an SSID", function () {
  var info = NS.readConnectionContext({
    onLine: true,
    connection: { type: "wifi", effectiveType: "4g", downlink: 10, rtt: 50, saveData: false }
  });
  assert.strictEqual(info.supported, true);
  assert.strictEqual(info.type, "wifi");
  assert.ok(info.notice.indexOf("Wi-Fi name") !== -1);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(info, "ssid"), false);
});

test("check-in advice is defined for each status", function () {
  NS.CHECKIN_STATUSES.forEach(function (status) {
    assert.ok(NS.checkInAdvice(status).length > 20);
  });
});

test("in-memory store saves, loads, and clears without leaking leftover keys", function () {
  var store = Store.createStore();
  var state = store.load();
  state.networks = NS.addNetwork([], "Office").list;
  store.save(state);
  var loaded = store.load();
  assert.strictEqual(loaded.networks[0].name, "Office");
  var cleared = store.clear();
  assert.strictEqual(cleared.networks.length, 0);
  assert.strictEqual(store.load().networks.length, 0);
});

test("store recovers from corrupt storage by returning a default state", function () {
  var backend = {
    data: {},
    getItem: function (k) { return this.data[k] || null; },
    setItem: function (k, v) { this.data[k] = v; },
    removeItem: function (k) { delete this.data[k]; }
  };
  backend.data[Store.KEY] = "{bad";
  var store = Store.createStore(backend);
  var state = store.load();
  assert.strictEqual(state.version, NS.SCHEMA_VERSION);
  assert.deepStrictEqual(state.networks, []);
});

test("names longer than the limit are truncated", function () {
  var longName = Array(NS.MAX_NAME + 20).join("a");
  var result = NS.addNetwork([], longName);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.item.name.length, NS.MAX_NAME);
});

console.log("");
console.log(passed + " passed, " + failed + " failed, " + (passed + failed) + " total");
process.exit(failed ? 1 : 0);
