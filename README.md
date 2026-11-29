# NetSentinel

<img src="assets/icon.svg" alt="NetSentinel logo: a shield with an eye and Wi-Fi arcs" width="96" height="96">

**See every device on your home network, in plain English, and get told when something new shows up.**
Nothing leaves your home network. Nothing is sent to us or anyone else. Every line of code is public.

> 🌐 **Live:** **https://netsentinel-five.vercel.app** (landing → setup → dashboard). It's a static site with no network access from the pages.
>
> 📘 **New here? Start with the [Operating Guide](docs/OPERATING_GUIDE.md)**: how to operate it, how to get it live, and the roadmap, in plain English.

NetSentinel v1 has two parts:

1. **`helper/netsentinel_scan.py`**: one Python file (standard library only, Windows/macOS/Linux). It pings your home network once, reads your computer's ARP/neighbor table, and saves the result as `netsentinel-scan.json`. It has no server and no internet traffic, and it never logs in to your router.
2. **`dashboard.html`**: one HTML file with no dependencies. You load the scan file (or paste it), and the dashboard merges it with any Bluetooth devices you add through Chrome/Edge's Web Bluetooth chooser. It keeps your known-device list in `localStorage` and flags anything new with a red badge and an alert.

> **v1: manual refresh. v2: live updates.** In v1 you re-run the scanner and reload the file whenever you want fresh results. Live, automatic updates are planned for v2.

| Landing | Setup | Dashboard (sample data) |
|---|---|---|
| <img src="docs/img/landing.png" width="260" alt="Landing page"> | <img src="docs/img/setup.png" width="260" alt="Setup page"> | <img src="docs/img/dashboard.png" width="260" alt="Dashboard with sample data"> |

The dashboard screenshot uses `tests/fixtures/sample-home-scan.json`, which is sample data and not a real home.

## The funnel: landing → setup → dashboard

| File | What it does |
|---|---|
| `index.html` | Redirects to `landing.html`. |
| `landing.html` | The pitch: *"Every device in your home is connected to one box. You've never seen what's on it."* plus a **See my network** button that goes to setup. No scripts. |
| `setup.html` | Three steps: download the scanner, run one copyable command (Windows or Mac/Linux), open the dashboard. Also has a "Why it's safe" section. Its only script is the Copy buttons. |
| `dashboard.html` | The real app: Wi-Fi/LAN inventory, Bluetooth inventory, alert feed, and the known-device list. |
| `helper/netsentinel_scan.py` | The read-only scanner. |

## Quick start

```bash
# 1. Scan (run on a computer connected to your home Wi-Fi)
python3 helper/netsentinel_scan.py          # Windows: py helper\netsentinel_scan.py
#    -> prints the JSON and saves netsentinel-scan.json in the current folder

# 2. Open dashboard.html in Chrome or Edge, click "Load scan file", and pick netsentinel-scan.json
```

Scanner options: `--no-sweep` reads only the existing ARP table, `--out FILE` saves the JSON somewhere else, `--no-file` prints only, and `--subnet 192.168.1.0/24` overrides the detected subnet (private ranges only). Device-name lookups (reverse DNS) are off by default. `--names auto` turns them on only when every DNS server is on your home network and quietly skips them otherwise. `--names on` does the same check but refuses to run if any DNS server is outside your home network.

**Bluetooth:** click **Add Bluetooth device** in Chrome or Edge on desktop or Android, then pick a device from the browser's chooser. Chrome may block Bluetooth on pages opened as `file://`. If that happens, serve the folder on loopback with `python3 -m http.server 8000 --bind 127.0.0.1` and open `127.0.0.1:8000/dashboard.html`, or use the hosted page.

## SECURE

Trust is enforced by the code's structure and the browser, not just promised in a policy. Full details are in [`docs/OPERATIONAL_CARD.md`](docs/OPERATIONAL_CARD.md).

- **No network from the pages.** Every page sets a Content-Security-Policy with `default-src 'none'` and `connect-src 'none'`, so the browser refuses any `fetch`, XHR, WebSocket or beacon. Scripts run only if they match a `sha256` hash, never `unsafe-inline`. The dashboard contains **zero** network calls, and scans arrive as a local file or a paste.
- **No URLs outside the device.** `tests/audit.py` fails the build if any page or the scanner contains a URL other than localhost/127.0.0.1. The only exception is the three official `https://netsentinel-five.vercel.app` addresses, allowed only inside Open Graph/Twitter social-preview `<meta>` tags; the pages never load them. It also fails on any network API (`fetch`, XHR, WebSocket, `sendBeacon`, EventSource, WebRTC, workers), an external resource, an off-site link, a loosened CSP, or HTML-injection sinks.
- **No write access anywhere.** The scanner has no router login, no router API and no server (`http.server`, `socketserver`, `bind`, `listen` and outbound `connect` are all banned by the audit). The dashboard never calls Bluetooth `gatt.connect`, `writeValue` or `forget()`. The Block and Unpair buttons are permanently disabled and labeled *"Not available: read-only by design"*.
- **Nothing changes without a tap and a confirm.** Mark known, mark unknown, ignore, rename (a local nickname) and clear data each need a click plus a confirmation dialog. There is no auto-block and no background enforcement.
- **Scanner traffic stays inside your home.** It sends ICMP pings to your own private /24 only, and refuses public ranges. If there is no `ping` command, it sends one empty UDP packet to port 9 of each local address instead, so the OS fills its ARP table. Hostname lookups are off by default, and even when turned on they run only when every configured DNS server is a private, loopback or link-local address.
- **Local storage only.** Dashboard data lives in `localStorage` under `netsentinel.v1`. Browsers don't offer encryption for `localStorage`, so protect it with your OS account and disk encryption (BitLocker/FileVault). The scan file is plain JSON on your disk, and `netsentinel-scan.json` is gitignored.
- **Visible promise.** The dashboard banner reads *"Nothing leaves your home network. Nothing is sent to us or anyone else. Every line of code is public."*

## VERIFY

Run the automated checks:

```bash
npm test              # static audit + CSP hashes + 14 logic tests + 17 scanner/audit tests (no packages needed)
npm run test:e2e      # real scan + headless Chrome: 24 checks (needs Google Chrome; set CHROME=/path if needed)
```

### Manual walkthrough (about 10 minutes)

There is a longer version with packet-capture commands in [`docs/VERIFY_WALKTHROUGH.md`](docs/VERIFY_WALKTHROUGH.md).

1. **Run the scanner.** On a computer connected to your home Wi-Fi, run `python3 helper/netsentinel_scan.py` (Windows: `py helper\netsentinel_scan.py`). It ends with `Found N device(s) (M not counting the router)` and saves `netsentinel-scan.json`.
2. **Open the dashboard.** Open `dashboard.html` in Chrome or Edge, click **Load scan file** and pick `netsentinel-scan.json`. The first load says *"First scan saved: all N devices were added to your known list."*
3. **Match the router's count.** Log in to your router's admin page yourself (usually `192.168.1.1` or `192.168.0.1`, or the router's phone app) and open its connected-devices list. Compare it with the dashboard's **"(M excl. router)"** number, since routers don't list themselves. Wake any sleeping phones or tablets and re-run step 1 if the numbers differ. Every MAC on the router's list should appear on a dashboard card (hover the MAC to see it in full). See *Limits* below for legitimate differences.
4. **Confirm zero outbound traffic.** Press F12, open the **Network** tab, tick **Preserve log**, and reload `dashboard.html`. Load the scan, add a Bluetooth device, mark something unknown and review the alert. The Network tab should show only the page's own file and no requests to any website. For proof, open the **Console** and type `fetch('https://example.com')`. It fails with *"Refused to connect … violates the Content Security Policy directive: connect-src 'none'"*.
5. **Confirm the write-action guard.** Every **Block** and **Unpair** button is greyed out and labeled *"Not available: read-only by design"*, and clicking does nothing. Click **Mark unknown**, then **Cancel**, and nothing changes. Click it again and choose **OK**: the card turns red with a NEW badge and an alert appears. Click **Review** on the alert. The only choices are *Cancel*, *Ignore* and *Mark as known*, and each asks you to confirm. The gear menu says router settings are *"Not available: read-only by design."*
6. **New-device alert.** Connect a device that wasn't on the network during step 1, such as a guest's phone. Re-run the scanner and load the new file. That device gets a red **NEW** badge and one alert: *"New device on your network — not on your known list."* Loading the same file again doesn't create a duplicate.

## DOCUMENT

- [`docs/OPERATIONAL_CARD.md`](docs/OPERATIONAL_CARD.md) covers purpose, trust boundaries, current enforcement, explicit non-goals, verification points and the next secure step. It follows the 2026-11-07 repo standard.
- [`docs/VERIFY_WALKTHROUGH.md`](docs/VERIFY_WALKTHROUGH.md) has the three acceptance checks step by step, with packet-capture commands.
- [`docs/OPERATING_GUIDE.md`](docs/OPERATING_GUIDE.md) is the plain-English guide: how to operate it, how to get it live, and next steps.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) has the exact Vercel static-deploy steps (live at https://netsentinel-five.vercel.app).

## QR code

**Primary: the live site.** It points to **https://netsentinel-five.vercel.app/landing.html**.

| Stream overlay (1080 px, teal on dark) | Printable sticker (2400 px, black on white) |
|---|---|
| <img src="assets/qr/netsentinel-live-overlay-1080.png" width="180" alt="QR code to the NetSentinel live site, teal on dark"> | <img src="assets/qr/netsentinel-live-sticker-2400.png" width="180" alt="QR code to the NetSentinel live site, black on white"> |
| [`assets/qr/netsentinel-live-overlay-1080.png`](assets/qr/netsentinel-live-overlay-1080.png) | [`assets/qr/netsentinel-live-sticker-2400.png`](assets/qr/netsentinel-live-sticker-2400.png) · [`assets/qr/netsentinel-live-sticker.svg`](assets/qr/netsentinel-live-sticker.svg) (vector, for print shops) |

All three use error correction H and a 4-module quiet zone, and each was decode-tested to the URL above. The overlay uses light modules on a dark background. Most phone cameras read it, but test it on your stream before going live, and use the black-on-white sticker when in doubt.

**Secondary: the source code.** [`assets/qr-code.svg`](assets/qr-code.svg) and [`assets/qr-code.png`](assets/qr-code.png) point to **https://github.com/Creignificent/netsentinel**.

**Regenerate** offline with `segno`, a build tool you install on your own computer, not a repo dependency. Use this if the live address changes, for example to a custom domain:
`python3 -m pip install --user segno && python3 -c "import segno; segno.make('https://NEW-URL/landing.html', error='h').save('qr-live.svg', scale=10, border=4)"`.
Full steps are in the [Operating Guide](docs/OPERATING_GUIDE.md#qr-code).

## Limits (honest)

- **Browsers can't scan Bluetooth passively.** Web Bluetooth only shows a device after you pick it from Chrome's chooser, one at a time. It gives a random per-site ID instead of the hardware address, and it can't tell paired from unpaired devices. Signal strength (RSSI) appears only where Chrome supports `watchAdvertisements` (often behind `chrome://flags/#enable-experimental-web-platform-features`). Otherwise the card says "signal not available". Safari, Firefox and all iPhone/iPad browsers have no Web Bluetooth.
- **The ARP table only lists devices that talked recently or answered.** Sleeping phones, devices on a guest network or another subnet, and devices behind mesh nodes that answer for them can be missing. Re-run the scan after waking devices.
- **Some devices ignore ping.** Many still answer ARP, which is what the scanner reads, but a few stay hidden until they send traffic.
- **The router's own count can differ.** Routers may list offline devices, DHCP reservations or recently disconnected leases, and they usually leave themselves out. Phones with private (randomized) MACs can show up as a "new" device after they rotate their address.
- **Connection type (2.4 GHz, 5 GHz or wired) isn't available from ARP.** Only the router knows it, and NetSentinel never logs in to the router.
- **Vendor names come from a small built-in list** of common makers. Unknown prefixes show "Unknown vendor".
- **The scanner's ICMP path is tested on real OS command output with unit tests. The live smoke test ran on a Linux VM without `ping`,** so it exercised the UDP ARP-nudge fallback.
- **`localStorage` isn't encrypted by the browser.**

## Lifecycle

DESIGN → BUILD → SECURE → TEST → VERIFY → DOCUMENT → DEPLOY → MONITOR. Current stage: **DEPLOYED** to https://netsentinel-five.vercel.app (approved by Terrence on 2026-11-29). Git auto-deploy is off. **MONITOR** is next: the real home-network verification in the Operating Guide.

## Project layout

```
netsentinel/
├── index.html                 # redirects to landing.html
├── landing.html               # pitch + "See my network"
├── setup.html                 # 3-step setup + why it's safe
├── dashboard.html             # the real app (single file, zero dependencies)
├── helper/netsentinel_scan.py # read-only one-shot scanner (Python stdlib)
├── assets/icon.svg, icon.png  # project logo
├── assets/qr/                 # QR codes -> live site (overlay 1080px, sticker 2400px + SVG)
├── assets/qr-code.svg, .png   # secondary QR code -> GitHub repo
├── docs/
│   ├── OPERATING_GUIDE.md     # plain-English: operate, go live, roadmap
│   ├── OPERATIONAL_CARD.md
│   ├── VERIFY_WALKTHROUGH.md
│   ├── DEPLOY.md
│   └── img/                   # screenshots (sample data)
├── tests/
│   ├── audit.py               # static trust audit
│   ├── csp_hash.py            # CSP script-hash check / --write
│   ├── logic.test.js          # merge / known-new / alert logic
│   ├── test_scanner.py        # scanner parsers + audit negative tests
│   ├── e2e_headless.mjs       # real scan + headless Chrome
│   └── fixtures/sample-home-scan.json
├── vercel.json, .vercelignore # static deploy config (not deployed)
├── package.json, LICENSE (MIT), README.md
```

## License

MIT. Free to use under Creignificent LLC sponsorship.

---

Sponsored by CREIGNIFICENT LLC
