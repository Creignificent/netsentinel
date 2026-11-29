#!/usr/bin/env node
// Unit tests for the pure logic block inside dashboard.html (between the
// ==LOGIC-START== / ==LOGIC-END== markers). No packages needed.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "dashboard.html"), "utf8");
const m = html.match(/\/\/ ==LOGIC-START==[^\n]*\n([\s\S]*?)\/\/ ==LOGIC-END==/);
if (!m) throw new Error("logic markers not found in dashboard.html");
const ctx = {};
vm.createContext(ctx);
vm.runInContext(m[1] + "\nthis.NS = NS;", ctx);
const NS = ctx.NS;

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + e.message); }
}
const scan = (devices) => ({ tool: "netsentinel-scan", devices });
const D = (ip, mac, extra) => Object.assign({ ip, mac, vendor: "Unknown vendor", hostname: null, role: "device" }, extra || {});
const T0 = 1700000000000;

test("logic exposes no network address", () => assert.strictEqual(NS.HELPER, undefined));

test("normalizeScan rejects non-helper JSON", () => {
  assert.throws(() => NS.normalizeScan({ devices: [] }), /not NetSentinel/);
  assert.throws(() => NS.normalizeScan(null));
  assert.throws(() => NS.normalizeScan({ tool: "netsentinel-scan" }), /no devices/);
});

test("normalizeScan drops bad IPs, nulls bad MACs, keys by MAC", () => {
  const s = NS.normalizeScan(scan([D("192.168.1.5", "AA:BB:CC:DD:EE:FF"), D("<img src=x>", "aa:bb:cc:dd:ee:00"), D("192.168.1.9", "zz")]));
  assert.strictEqual(s.devices.length, 2);
  assert.strictEqual(s.devices[0].key, "wifi:aa:bb:cc:dd:ee:ff");
  assert.strictEqual(s.devices[1].mac, null);
  assert.strictEqual(s.devices[1].key, "wifi:ip-192.168.1.9");
});

test("normalizeScan caps at 1024 devices and forces unknown roles to 'device'", () => {
  const many = []; for (let i = 0; i < 1100; i++) many.push(D("10.0." + (i >> 8) + "." + (i & 255), null, { role: "admin" }));
  const s = NS.normalizeScan(scan(many));
  assert.strictEqual(s.devices.length, 1024);
  assert.ok(s.devices.every((d) => d.role === "device"));
});

test("first scan seeds every device as known, no alerts", () => {
  const st = NS.emptyState();
  const s = NS.normalizeScan(scan([D("192.168.1.1", "11:11:11:11:11:11", { role: "router" }), D("192.168.1.2", "22:22:22:22:22:22")]));
  const r = NS.applyScan(st, "wifi", s.devices, T0);
  assert.strictEqual(r.seeded, true);
  assert.strictEqual(Object.keys(st.known).length, 2);
  assert.strictEqual(st.alerts.length, 0);
});

test("later scan flags new device with one alert; repeat scan does not duplicate", () => {
  const st = NS.emptyState();
  NS.applyScan(st, "wifi", NS.normalizeScan(scan([D("192.168.1.2", "22:22:22:22:22:22")])).devices, T0);
  const s2 = NS.normalizeScan(scan([D("192.168.1.2", "22:22:22:22:22:22"), D("192.168.1.7", "3a:33:33:33:33:33", { randomized_mac: true })])).devices;
  const r = NS.applyScan(st, "wifi", s2, T0 + 1);
  assert.deepStrictEqual(Array.from(r.created), ["wifi:3a:33:33:33:33:33"]);
  assert.strictEqual(st.alerts.length, 1);
  assert.match(st.alerts[0].reason, /private MAC/);
  assert.strictEqual(NS.statusOf(st, "wifi:3a:33:33:33:33:33"), "new");
  NS.applyScan(st, "wifi", s2, T0 + 2);
  assert.strictEqual(st.alerts.length, 1);
});

test("Wi-Fi and Bluetooth seed independently", () => {
  const st = NS.emptyState();
  NS.applyScan(st, "wifi", NS.normalizeScan(scan([D("192.168.1.2", "22:22:22:22:22:22")])).devices, T0);
  const r = NS.applyScan(st, "bt", [{ key: "bt:abc", source: "bt", id: "abc", name: "JBL Flip 5" }], T0);
  assert.strictEqual(r.seeded, true);
  const r2 = NS.applyScan(st, "bt", [{ key: "bt:def", source: "bt", id: "def", name: "Tile" }], T0 + 1);
  assert.strictEqual(r2.created.length, 1);
  assert.match(st.alerts[0].reason, /Bluetooth/);
});

test("review 'known' resolves the alert and makes the device recognized", () => {
  const st = NS.emptyState(); st.seeded.wifi = true;
  const d = NS.normalizeScan(scan([D("192.168.1.8", "44:44:44:44:44:44")])).devices;
  NS.applyScan(st, "wifi", d, T0);
  assert.ok(NS.reviewAlert(st, st.alerts[0].id, "known", T0 + 5));
  assert.strictEqual(st.alerts[0].status, "known");
  assert.strictEqual(NS.statusOf(st, d[0].key), "known");
  assert.strictEqual(NS.reviewAlert(st, st.alerts[0].id, "known", T0 + 6), false, "already resolved");
});

test("review 'ignore' silences future alerts but keeps device unrecognized", () => {
  const st = NS.emptyState(); st.seeded.wifi = true;
  const d = NS.normalizeScan(scan([D("192.168.1.8", "44:44:44:44:44:44")])).devices;
  NS.applyScan(st, "wifi", d, T0);
  NS.reviewAlert(st, st.alerts[0].id, "ignore", T0 + 1);
  assert.strictEqual(NS.statusOf(st, d[0].key), "ignored");
  NS.applyScan(st, "wifi", d, T0 + 2);
  assert.strictEqual(st.alerts.length, 1);
});

test("review only allows 'known' or 'ignore'", () => {
  const st = NS.emptyState();
  for (const bad of ["block", "unpair", "rename", "", undefined]) assert.throws(() => NS.reviewAlert(st, "x", bad, T0));
});

test("markUnknown removes from known list and raises one alert", () => {
  const st = NS.emptyState();
  const d = NS.normalizeScan(scan([D("192.168.1.2", "22:22:22:22:22:22")])).devices;
  NS.applyScan(st, "wifi", d, T0);
  NS.markUnknown(st, d[0], T0 + 1);
  NS.markUnknown(st, d[0], T0 + 2);
  assert.strictEqual(NS.statusOf(st, d[0].key), "new");
  assert.strictEqual(st.alerts.length, 1);
  assert.match(st.alerts[0].reason, /marked this device as unknown/);
});

test("mergeInventory combines Wi-Fi and Bluetooth with statuses and names", () => {
  const st = NS.emptyState();
  const s = NS.normalizeScan(scan([D("192.168.1.1", "11:11:11:11:11:11", { role: "router" }), D("192.168.1.3", "b8:27:eb:00:00:01", { vendor: "Raspberry Pi" })]));
  st.lastWifi = s; NS.applyScan(st, "wifi", s.devices, T0);
  st.bt["bt:x"] = { key: "bt:x", source: "bt", id: "x", name: "AirPods Pro" };
  const all = NS.mergeInventory(st);
  assert.strictEqual(all.length, 3);
  assert.deepStrictEqual(Array.from(all).map((d) => d.display), ["Router / gateway", "Raspberry Pi device", "AirPods Pro"]);
  assert.deepStrictEqual(Array.from(all).map((d) => d.status), ["known", "known", "new"]);
  st.labels["wifi:11:11:11:11:11:11"] = "Living Room Router";
  assert.strictEqual(NS.mergeInventory(st)[0].display, "Living Room Router");
});

test("type guesses from names", () => {
  assert.strictEqual(NS.guessBtType("AirPods Pro").type, "earbuds");
  assert.strictEqual(NS.guessBtType("JBL Flip 6").type, "speaker");
  assert.strictEqual(NS.guessBtType("Tile Mate").type, "tracker");
  assert.strictEqual(NS.guessBtType("MX Keys keyboard").type, "keyboard");
  assert.strictEqual(NS.guessBtType("").type, "bluetooth device");
  assert.strictEqual(NS.guessWifiType({ hostname: "Living-Room-Roku", vendor: "Roku" }).type, "tv");
  assert.strictEqual(NS.guessWifiType({ hostname: null, vendor: "Espressif (IoT)" }).type, "smart-home");
});

test("signal bars and MAC truncation", () => {
  assert.deepStrictEqual([-50, -65, -75, -90, undefined].map(NS.signalBars), [4, 3, 2, 1, 0]);
  assert.strictEqual(NS.truncMac("aa:bb:cc:dd:ee:ff"), "aa:bb:cc:…:ee:ff");
  assert.strictEqual(NS.truncMac(null), "not reported");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
