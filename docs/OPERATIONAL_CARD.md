# NetSentinel Operational Card
**Read-only, local-only home network inventory: Wi-Fi/LAN plus Bluetooth**
Sponsored by CREIGNIFICENT LLC · Version 1.0.0 · Status: **live at https://netsentinel-five.vercel.app** (static, deployed 2026-11-29 with approval; Git auto-deploy off). The live site serves the files from that deploy; repo changes made after it (including the `--names on` fail-closed scanner fix) reach the site only after a separately approved redeploy.
Standard: repo operational card (locked 2026-11-07) · Lifecycle stage: DEPLOYED. MONITOR is next.

## Purpose
Give a non-technical person one plain-English list of every device on their home network and every Bluetooth device they choose to add. Devices they haven't seen before get a red badge and a one-line alert. v1 does discovery and alerting only. The flow is landing.html → setup.html → dashboard.html.

## Trust Boundaries
| Component | Reads | Writes | Network |
|---|---|---|---|
| `helper/netsentinel_scan.py` | The OS ARP/neighbor table (`ip neigh`, `/proc/net/arp`, `arp -an`, `arp -a`), local interface, route and DNS config | One JSON file the user asked for (`netsentinel-scan.json`, or `--out`; none with `--no-file`) | ICMP pings to the user's own private /24 only, or one empty UDP datagram to port 9 of each local address (ARP nudge) if there's no `ping` command. Reverse DNS is **off by default**. `--names auto` and `--names on` both use it only when every configured DNS server is private, loopback or link-local; `auto` quietly skips names otherwise, and `on` **fails closed**: it exits non-zero with an error before any ping or lookup. **No server, no internet, no router login.** (What the home router's own DNS does with a query is outside NetSentinel.) |
| `dashboard.html` | A scan file the user picks or pastes. Bluetooth devices the user picks in the browser chooser, previously picked devices re-attached on load with `navigator.bluetooth.getDevices()`, and their advertised signal strength via `watchAdvertisements()` (read-only). | `localStorage` key `netsentinel.v1`; a user-clicked **Export known list** JSON download (`netsentinel-known-devices.json`, created in the browser) | **None.** CSP `connect-src 'none'` |
| `setup.html` | Nothing | Clipboard only, when the user clicks a **Copy** button | **None** from page code (CSP `default-src 'none'`). Its links, including the scanner download, are user-clicked same-origin navigations. |
| `landing.html`, `index.html` | Nothing | Nothing | **None.** CSP `default-src 'none'` |

The two data sources are the router-facing ARP table (read through the OS) and the browser's Bluetooth stack (user-picked devices). Nothing is sent off the device.

## Current Enforcement
- **Browser-enforced:** every page has a CSP with `default-src 'none'`, which blocks all network connections; dashboard, setup and landing also state `connect-src 'none'` explicitly, and the hosting header adds `connect-src 'none'` to every page. Inline scripts are allowed only by `sha256` hash, with no `unsafe-inline` and no `unsafe-eval`. The dashboard has zero network calls.
- **Build-enforced (`tests/audit.py`):** the build fails on any non-localhost URL in the pages or scanner (the only exception is the three official URLs `https://netsentinel-five.vercel.app/`, `.../landing.html` and `.../assets/social/og-card-1200x630.png`, allowed only as the `content` of `og:`/`twitter:` `<meta>` tags), any network API (`fetch`, XHR, WebSocket, `sendBeacon`, EventSource, WebRTC, workers), external resources or off-site links, a loosened CSP, `innerHTML`, `eval` or navigation sinks, or non-localStorage storage. Bluetooth `gatt.connect`, `writeValue` and `forget()` are also banned. For the scanner, it bans `http.server`, `socketserver`, `bind`, `listen`, outbound `connect`, network client modules, router-login strings, and more than one `sendto` (the local ARP nudge). `tests/test_scanner.py` injects violations into a copy of the repo and confirms the audit catches them.
- **Social preview:** `index.html` and `landing.html` carry Open Graph/Twitter `<meta>` tags pointing at the hosted `assets/social/og-card-1200x630.png`. Social-media crawlers fetch that image; the pages themselves make no request (verified by the e2e test).
- **Scanner rules in code:** it pings only private networks (public `--subnet` values are refused), caps the sweep at one /24, filters ARP results to the detected subnet, and drops multicast, broadcast and incomplete entries. The `--names` decision (`check_names_allowed`) runs before any traffic; `--names on` with a non-local or missing DNS server exits with `refusing --names on: DNS server … is outside your home network`.
- **UI guardrails:** Block and Unpair are permanently disabled and labeled "Not available: read-only by design". Mark known, mark unknown, ignore, local rename and clear data each need a tap plus a `confirm()`. Alert review offers only *Ignore* or *Mark as known*, and the logic throws on any other action. The first scan seeds every device as known. Later scans raise one alert per unknown device, with no duplicates.
- **Input handling:** scan JSON is validated (tool name, IP and MAC formats, role allowlist, 1024-device cap, 5 MB file cap). All rendering uses `textContent`, so device names can't inject HTML.
- **Hosting headers (deployed):** `vercel.json` adds a CSP header (`connect-src 'none'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'none'`), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, a Permissions-Policy allowing only Bluetooth for itself, and HSTS; the scanner is served as a plain-text download. `.vercelignore` ships only the four pages, `vercel.json`, `assets/` (icon, QR images, social card) and `helper/` (the scanner); tests, docs and fixtures stay in the repo. Deploy from a clean checkout so no local cache files are included.

## Explicit Non-Goals
- Cloud sync, accounts, multi-user or telemetry
- Automatic remediation: no blocking, disconnecting, unpairing or router changes, ever
- Logging in to the router, or more than one router or subnet
- Machine-learning classification beyond the small inline MAC-vendor table and name patterns
- Live/background updates (**v1: manual refresh. v2: live updates.**)
- Passive Bluetooth discovery of devices the user hasn't picked (browsers don't allow it); signal strength is read only for user-picked devices
- Connecting, pairing or writing to Bluetooth devices

## Verification Points
1. **Device count matches the router.** The scanner's `device_count_excluding_router` and the dashboard's "(M excl. router)" figure should match the router admin page's connected-device list, with every router-listed MAC present. Legitimate differences are listed in the README's Limits section.
2. **Zero outbound traffic.** The DevTools Network tab shows no requests from any page. A console `fetch('https://example.com')` is refused by CSP. A packet capture during a scanner run shows only local-subnet ICMP/ARP (and DNS to a local resolver, if names are on). See `docs/VERIFY_WALKTHROUGH.md`.
3. **The write-action guard refuses without confirmation.** Block and Unpair are disabled. Cancelling a confirm leaves state unchanged. Review offers only Ignore or Mark known.
4. **Names fail closed.** `--names on` with a DNS server outside the home network exits non-zero before any ping or lookup.
- Automated: `npm test` (audit, CSP hashes, 14 logic tests, 23 scanner/audit tests) and `npm run test:e2e` (real scan plus headless Chrome, 24 checks, including a count match and zero off-device requests).

## Next Secure Step
1. Terrence runs the manual walkthrough on his home network and records the router-count match (check 1) and a one-hour packet capture (check 2).
2. The site is already live. With approval, redeploy so the hosted scanner includes the `--names on` fail-closed fix, then check the response headers with `curl -I https://netsentinel-five.vercel.app/` and repeat check 2 against the hosted pages.
3. Registry: pin `CARD_VERIFIED_AT` to the verified commit in the master registry (pending Terrence's approval).
4. v2 design review: live updates. The leading option is a loopback-only helper with a strict Host and Origin allowlist, plus a CSP `connect-src` limited to `http://127.0.0.1:<port>`. It would be re-audited before any code ships.
