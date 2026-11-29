# NetSentinel Operational Card
**Local-only home Wi-Fi and Bluetooth awareness companion**  
Sponsored by CREIGNIFICENT LLC · Status: Public scaffold (HTML/JS). Not deployed to production.

## Purpose
Help a person keep a private roster of Wi-Fi names and household devices they already trust, record a simple "does this connection feel trusted?" check-in, and follow a home-network hygiene checklist. The app is a reminder and a notebook, not a detector.

## Trust Boundaries
- All lists, check-ins, and checklist state stay in the browser's local storage on the user's device. There is no account and no backend.
- The page uses a lock-down Content Security Policy (`default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `img-src 'self'`, `connect-src 'none'`). It makes no network requests of its own.
- The "What this browser can see" panel uses only `navigator.onLine` and, when present, the Network Information API (connection type and coarse speed estimates). Browsers do not expose the current SSID or nearby Bluetooth devices to a web page, and this app does not try to obtain them.
- Backup files are created only when the user downloads them, and are imported only from a file the user selects.
- This repository contains no API keys, tokens, or service credentials.

## Current Enforcement
- Rosters and check-ins are validated in `js/netsentinel.js` (length limits, allowed device types, schema version on import).
- Import rejects malformed JSON, the wrong schema version, and entries that fail validation.
- The UI never initiates a scan, socket, WebBluetooth request, or router login.
- A wipe control deletes the local storage key used by the app.

## Explicit Non-Goals
- Does not scan, probe, or map any network.
- Does not capture packets, handshake data, or Wi-Fi passwords.
- Does not use WebBluetooth, WebUSB, or native helpers to discover devices.
- Does not log into routers or change anyone's equipment.
- Does not give a safety verdict or claim that a network is legitimate.
- Does not send telemetry, analytics, or backups to a server.
- Is not a production service and is not deployed (no Vercel or other public hosting in this release).

## Verification Points
1. `npm test` (or `node tests/run.js`) passes the roster, hygiene, import/export, and store tests.
2. Opening `index.html` as a local file or local static server stores data only under the `netsentinel.v1` localStorage key.
3. The page source and CSP contain no `connect-src` destinations other than `'none'`.
4. A secret scan of the repository finds no API keys, tokens, or `.env` secrets.
5. The app still functions if the Network Information API is missing; it does not invent an SSID.

## Next Secure Step
If this scaffold is later hosted, serve it over HTTPS with the same CSP, keep `connect-src 'none'` unless a documented, user-initiated feature needs a specific origin, and re-run the test suite plus a secret scan before any release. Do not add scanning, packet capture, or Bluetooth discovery features to this public repo.
