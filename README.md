# NetSentinel

<img src="assets/icon.svg" alt="NetSentinel logo: a shield with an eye and Wi-Fi arcs" width="96" height="96">

Local-only home Wi-Fi and Bluetooth awareness companion. You type the network names and household devices you already trust, check in before you use a new connection, and walk through a short hygiene checklist. The app cannot see your current Wi-Fi name, cannot discover Bluetooth devices, and does not send your lists anywhere.

Sponsored by CREIGNIFICENT LLC.

## What this is
A static HTML and JavaScript scaffold you can open in a browser. It is a notebook and a reminder, not a scanner and not a security audit.

- Trusted Wi-Fi name roster (you enter the names)
- Known device roster (phones, laptops, earbuds, trackers, and other household gear)
- Today's check-in: trusted, not sure, or public
- Home-network hygiene checklist
- Browser connection context (`online` status and, when the browser provides it, coarse Network Information API estimates)
- Local backup, restore, and wipe

## What this is not
- Not a network mapper, port scanner, or packet capture tool
- Not a Wi-Fi or Bluetooth discovery app
- Not a router manager
- Not a verdict that a network is safe or genuine
- Not a hosted production service (this release is not deployed)

## How to run it
Open `index.html` in a modern browser, or serve the folder with any static file server:

```bash
python3 -m http.server 4173
```

Then visit `http://127.0.0.1:4173/`. Your data stays in that browser's local storage.

## Tests

```bash
npm test
```

This runs `node tests/run.js`. No extra packages are required.

## SECURE
- Data never leaves the device unless you download a backup file yourself.
- Content Security Policy disallows connections, plugins, and inline scripts.
- No accounts, no analytics, no API keys, and no backend.
- The code does not call WebBluetooth, WebUSB, or any scanning API.

## VERIFY
- Run `npm test` and confirm every case passes.
- Add a Wi-Fi name and a device, reload the page, and confirm they are still there.
- Download a backup, wipe local data, import the backup, and confirm the lists return.
- Confirm the connection panel does not display a Wi-Fi network name (browsers do not provide one to web pages).

## DOCUMENT
The one-page operational card is in [`docs/OPERATIONAL_CARD.md`](docs/OPERATIONAL_CARD.md). It covers purpose, trust boundaries, current enforcement, non-goals, verification points, and the next secure step.

## Project layout
```
netsentinel/
├── README.md
├── LICENSE
├── package.json
├── index.html
├── assets/icon.svg
├── assets/icon.png
├── css/styles.css
├── js/netsentinel.js
├── js/store.js
├── js/app.js
├── docs/OPERATIONAL_CARD.md
└── tests/run.js
```

## License
MIT. Free to use under Creignificent LLC sponsorship.

---

Sponsored by CREIGNIFICENT LLC
