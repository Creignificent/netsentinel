#!/usr/bin/env node
// End-to-end test in real headless Chrome via the DevTools protocol.
// No npm packages: uses Node's built-in fetch/WebSocket (Node 22+) to talk to
// Chrome's LOCAL debugging port only.
//
//  1. Runs helper/netsentinel_scan.py for a REAL scan of this machine's LAN.
//  2. Opens landing.html, setup.html, index.html, dashboard.html from file://
//     and records every network request the pages make (must be zero).
//  3. Loads the real scan file through the dashboard's file picker and checks
//     the device count matches the scanner's JSON exactly.
//  4. Proves CSP blocks a fetch to an outside site.
//  5. Write-action guard: block/unpair buttons are disabled; "Mark unknown"
//     does nothing when the confirm is cancelled and works only when accepted;
//     review offers only known/ignore.
//  6. Paste mode: a scan with one extra device raises exactly one alert.
//
// Usage: node tests/e2e_headless.mjs [--chrome /path/to/chrome] [--shots DIR] [--scan saved.json]
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CHROME = arg("--chrome", process.env.CHROME || "google-chrome");
const SHOTS = arg("--shots", null);
const PORT = 9333 + Math.floor(Math.random() * 500);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ns-e2e-"));
let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) { passed++; console.log("PASS  " + msg); } else { failed++; console.log("FAIL  " + msg); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. real scan
const python = process.platform === "win32" ? "py" : "python3";
const FIXTURE = arg("--scan", null);   // optional: use a saved scan instead of a live one (for screenshots)
const scanPath = FIXTURE ? path.resolve(FIXTURE) : path.join(tmp, "netsentinel-scan.json");
if (!FIXTURE) execFileSync(python, [path.join(ROOT, "helper", "netsentinel_scan.py"), "--out", scanPath], { stdio: ["ignore", "ignore", "inherit"] });
const scan = JSON.parse(fs.readFileSync(scanPath, "utf8"));
console.log(`${FIXTURE ? "Fixture" : "Real"} scan: ${scan.device_count} device(s) on ${scan.subnet} (${scan.device_count_excluding_router} excluding router), method ${scan.sweep_method}`);
ok(scan.tool === "netsentinel-scan" && Array.isArray(scan.devices) && scan.devices.length === scan.device_count, "scanner produced valid JSON file");

// 2. chrome
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-features=OptimizationHints,MediaRouter",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(tmp, "profile")}`, "--window-size=1366,1000", "about:blank"], { stdio: "ignore" });
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try { const t = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); wsUrl = t.find((x) => x.type === "page")?.webSocketDebuggerUrl; } catch { await sleep(200); }
}
if (!wsUrl) { console.log("FAIL  could not start Chrome"); chrome.kill(); process.exit(1); }
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map(); const listeners = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  else listeners.forEach((l) => l(m));
});
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

const requests = []; const blocked = new Map();
let dialogAnswers = []; const dialogs = [];
listeners.push((m) => {
  if (m.method === "Network.requestWillBeSent") requests.push({ id: m.params.requestId, url: m.params.request.url });
  if (m.method === "Network.loadingFailed" && m.params.blockedReason) blocked.set(m.params.requestId, m.params.blockedReason);
  if (m.method === "Page.javascriptDialogOpening") {
    dialogs.push(m.params.message);
    const accept = dialogAnswers.length ? dialogAnswers.shift() : false;
    send("Page.handleJavaScriptDialog", { accept, promptText: m.params.defaultPrompt || "" });
  }
});
await send("Network.enable"); await send("Page.enable"); await send("Runtime.enable"); await send("DOM.enable");

async function open(file) {
  const loaded = new Promise((r) => { const l = (m) => { if (m.method === "Page.loadEventFired") { listeners.splice(listeners.indexOf(l), 1); r(); } }; listeners.push(l); });
  await send("Page.navigate", { url: pathToFileURL(path.join(ROOT, file)).href });
  await loaded; await sleep(400);
}
async function shot(name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(data, "base64"));
}
const offDevice = () => requests.filter((r) => !/^(file|data|blob|about|chrome-error):/.test(r.url));

for (const page of ["landing.html", "setup.html", "index.html"]) {
  await open(page);
  ok(offDevice().length === 0, `${page}: zero network requests`);
  if (page !== "index.html") await shot(page.replace(".html", ".png"));
}
ok((await evaluate("location.pathname")).endsWith("/landing.html"), "index.html redirects to landing.html");
await open("setup.html");
ok(await evaluate(`!!document.querySelector('a[href="helper/netsentinel_scan.py"][download]')`), "setup.html links the scanner download");
ok(fs.existsSync(path.join(ROOT, "helper", "netsentinel_scan.py")), "linked scanner file exists in repo");

// 3. dashboard + real scan via file picker
await open("dashboard.html");
await evaluate("localStorage.clear(); location.reload(); true"); await sleep(800);
ok(await evaluate("document.body.innerText.includes('Nothing leaves your home network. Nothing is sent to us or anyone else. Every line of code is public.')"), "trust banner visible");
ok(await evaluate("document.body.innerText.includes('Sponsored by CREIGNIFICENT LLC')"), "sponsor footer visible");
const { root } = await send("DOM.getDocument");
const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "#scan-file" });
await send("DOM.setFileInputFiles", { nodeId, files: [scanPath] });
await sleep(800);
const wifiCount = Number(await evaluate("document.getElementById('st-wifi').textContent"));
const cards = await evaluate("document.querySelectorAll('#wifi-list .card').length");
ok(wifiCount === scan.device_count && cards === scan.device_count, `dashboard shows ${cards} Wi-Fi cards = scanner device_count ${scan.device_count}`);
const st = await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1'))");
ok(st.seeded.wifi && Object.keys(st.known).length === scan.device_count && st.alerts.length === 0, "first load seeds every device as known, no alerts");
await shot("dashboard-real-scan.png");

// 4. CSP blocks outside requests
const probe = await evaluate("fetch('https://example.com/probe').then(() => 'ALLOWED', e => 'BLOCKED')");
ok(probe === "BLOCKED", "CSP blocks fetch to an outside site from dashboard.html");

// 5. write-action guard
ok(await evaluate("[...document.querySelectorAll('button')].filter(b => /^(Block|Unpair)/.test(b.textContent)).every(b => b.disabled && /read-only by design/.test(b.title))"), "every Block/Unpair button is disabled and labeled read-only");
await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Block').click(); true");
ok((await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1')).alerts.length")) === 0, "clicking a disabled Block button changes nothing");
dialogAnswers = [false];
await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Mark unknown').click(); true"); await sleep(300);
let s2 = await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1'))");
ok(dialogs.length === 1 && Object.keys(s2.known).length === scan.device_count, "Mark unknown + Cancel on confirm: nothing changed");
dialogAnswers = [true];
await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Mark unknown').click(); true"); await sleep(300);
s2 = await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1'))");
ok(Object.keys(s2.known).length === scan.device_count - 1 && s2.alerts.length === 1, "Mark unknown + OK: device unrecognized, one alert");
ok(await evaluate("document.querySelectorAll('#wifi-list .badge.new').length") === 1, "red NEW badge shown");

// 6. paste mode with one extra device
const extra = JSON.parse(JSON.stringify(scan));
extra.devices.push({ ip: (scan.subnet || "192.168.1.0/24").replace(/\.0\/\d+$/, ".222"), mac: "b8:27:eb:de:ad:01", vendor: "Raspberry Pi", randomized_mac: false, hostname: null, role: "device" });
await evaluate(`document.getElementById('btn-import').click(); document.getElementById('import-text').value = ${JSON.stringify(JSON.stringify(extra))}; document.getElementById('import-ok').click(); true`);
await sleep(400);
s2 = await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1'))");
ok(s2.alerts.length === 2 && s2.alerts[0].reason.includes("not on your known list"), "pasted scan with a new device raises exactly one new alert");
await evaluate(`document.getElementById('btn-import').click(); document.getElementById('import-text').value = ${JSON.stringify(JSON.stringify(extra))}; document.getElementById('import-ok').click(); true`);
await sleep(300);
ok((await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1')).alerts.length")) === 2, "re-loading the same scan does not duplicate alerts");
await shot("dashboard-alerts.png");

// review: only known / ignore, each confirmed
await evaluate("[...document.querySelectorAll('#feed button')].find(b => b.textContent === 'Review').click(); true"); await sleep(200);
const reviewButtons = await evaluate("[...document.querySelectorAll('#dlg-review button')].filter(b => !b.disabled).map(b => b.textContent)");
ok(JSON.stringify(reviewButtons) === JSON.stringify(["Cancel", "Ignore", "Mark as known"]), "review dialog offers only Cancel / Ignore / Mark as known");
dialogAnswers = [false];
await evaluate("document.getElementById('review-known').click(); true"); await sleep(200);
ok((await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1')).alerts.filter(a => a.status === 'open').length")) === 2, "Mark as known + Cancel: alert stays open");
dialogAnswers = [true];
await evaluate("document.getElementById('review-known').click(); true"); await sleep(200);
ok((await evaluate("JSON.parse(localStorage.getItem('netsentinel.v1')).alerts.filter(a => a.status === 'open').length")) === 1, "Mark as known + OK: alert resolved");

// Bluetooth UI degrades gracefully in headless (no adapter)
ok(await evaluate("typeof document.getElementById('bt-list').textContent === 'string'"), "Bluetooth panel rendered without errors");

// final: no off-device traffic except the deliberate CSP probe, which was blocked
const out = offDevice();
const unblocked = out.filter((r) => !blocked.has(r.id));
console.log(`Requests recorded: ${requests.length} total, ${out.length} off-device (${out.map((r) => r.url + " [" + (blocked.get(r.id) || "not blocked") + "]").join(", ") || "none"})`);
ok(unblocked.length === 0, "no off-device request ever left the browser (the CSP probe was stopped before any request was created)");

ws.close(); chrome.kill();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
