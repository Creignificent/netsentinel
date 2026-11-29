# NetSentinel — Operating Guide

Plain-English instructions for running NetSentinel, putting it online, and what to build next.
Sponsored by CREIGNIFICENT LLC.

**Contents:** [Part 1: How to operate](#part-1--how-to-operate) · [Part 2: How to get it live](#part-2--how-to-get-it-live) · [Part 3: Next steps](#part-3--next-steps-roadmap) · [QR code](#qr-code)

NetSentinel has two pieces:
- **The scanner** (`netsentinel_scan.py`) is a small program you run on your computer. It makes a list of every device on your home network and saves it as a file called `netsentinel-scan.json`.
- **The dashboard** (`dashboard.html`) is a page you open in your web browser. You give it that file, and it shows each device in plain English and warns you when something new appears.

Nothing is sent to the internet, and NetSentinel can't change your router or your devices. It only looks.

🌐 **Live site:** **https://netsentinel-five.vercel.app**. Open it, click **See my network**, and follow the 3 steps.

---

## Part 1 — How to operate

### Step 1. Make sure Python is installed (one time only)
The scanner needs **Python 3**, a free program that many computers already have.

**Windows**
1. Click Start, type `PowerShell` and open it.
2. Type `py --version` and press Enter.
3. If you see something like `Python 3.12.1`, you're done. If not, install Python using either:
   - **The Microsoft Store** (easiest): open the Microsoft Store app, search **Python 3.12** (or the newest version), and click **Get**.
   - **python.org**: download the Windows installer from python.org. On the first screen, **tick "Add python.exe to PATH"**, then click **Install Now**.
4. Close PowerShell, open it again, and re-check with `py --version`. (The Microsoft Store version may use `python` instead of `py`.)

**Mac**
1. Open **Terminal** (press ⌘ + Space, type `Terminal` and press Enter).
2. Type `python3 --version` and press Enter.
3. If your Mac offers to install "command line developer tools", click **Install** and wait. That includes Python 3. You can also install it from python.org.

**Linux**
Python 3 is almost always already installed. Check with `python3 --version`. If it's missing, install it with your package manager, for example `sudo apt install python3` on Ubuntu/Debian.

### Step 2. Download the scanner
- Open the NetSentinel **setup page** (https://netsentinel-five.vercel.app/setup.html, or `setup.html` in the repo) and click **Download netsentinel_scan.py**, or
- download `helper/netsentinel_scan.py` from the GitHub repo (open the file, then click the download button).

Save it to your **Downloads** folder.

### Step 3. Run the scanner
Make sure the computer is connected to your **home** Wi-Fi (or plugged into your router). Then:

| Computer | Open | Type this and press Enter |
|---|---|---|
| Windows | PowerShell | `cd $HOME\Downloads; py netsentinel_scan.py` |
| Mac / Linux | Terminal | `cd ~/Downloads && python3 netsentinel_scan.py` |

It takes about 5–20 seconds. At the end you'll see something like:
```
Found 12 device(s) (11 not counting the router).
Saved: C:\Users\you\Downloads\netsentinel-scan.json
```

### Step 4. Open the dashboard and load the file
1. Open the dashboard in **Google Chrome** or **Microsoft Edge**: https://netsentinel-five.vercel.app/dashboard.html, or double-click `dashboard.html` from the repo.
2. Click **Load scan file**.
3. Choose `netsentinel-scan.json` from your Downloads folder.

Each device appears as a card showing its name (or maker), type, IP address, MAC address and a badge.

### Step 5. Your first scan is your "baseline"
The **first** scan you load is treated as "these are my devices". Everything gets a green **RECOGNIZED** badge, and there are no alerts.
- Look through the list. If you see something you **don't** recognize, click **Mark unknown** and confirm. It turns red and an alert appears.
- Click **Rename** to give a device a friendly nickname like "Kids' iPad". The nickname is saved only in your browser.
- Tip: **Router / gateway** is your router itself, and **This computer** is the computer you ran the scan on.

### Step 6. Reviewing alerts
When a later scan finds a device that wasn't in your baseline, it gets a red **NEW** badge and a line in the **Alert feed**, for example:
> *New device on your network — not on your known list (maker: Raspberry Pi).*

Click **Review**. You have only two choices, and each asks "are you sure?":
- **Mark as known**: it's yours (or a guest's you trust). It turns green.
- **Ignore**: stop alerting about it. It stays marked as unrecognized.

NetSentinel **cannot** block or kick a device off. If something looks wrong, change your Wi-Fi password in your router's own app or admin page. NetSentinel will never do that for you.

### Step 7. Bluetooth devices (Chrome or Edge only)
1. Turn Bluetooth on.
2. In the dashboard, click **Add Bluetooth device**.
3. Chrome or Edge shows a list of nearby devices. Pick one and click **Pair** or **Connect**. NetSentinel only reads the name; it does **not** actually connect to or pair with the device.
4. Repeat for each device you want to track.

Good to know: web browsers can't scan Bluetooth on their own, so you add devices one at a time. Safari, Firefox and iPhone/iPad don't support this at all. If Chrome says Bluetooth isn't available because the page was opened as a file, use the hosted (live) page instead.

### Step 8. Re-scanning (v1 is manual refresh)
Whenever you want fresh results, **run Step 3 again**, then **Load scan file** again. New devices show up red with an alert. Loading the same file twice doesn't create duplicate alerts.
*v1: manual refresh. v2 will update live.*

If a device you know is missing, it may be asleep. Wake it up (unlock the phone, turn on the TV), wait 30 seconds and scan again.

### Step 9. Resetting the known list
Click the **gear icon** (top right), then **Clear all local data…**, and confirm. This erases your known list, alerts and nicknames **in this browser only**. The next scan you load becomes your new baseline.
To keep a copy first, click **Export known list** in the same menu.

---

## Part 2 — How to get it live

> ✅ **Status:** live at **https://netsentinel-five.vercel.app** since 2026-11-29 (Vercel project `netsentinel` on Terrence's team, `creigterrence-8552s-projects`; there is no Creignificent team on Vercel). Deployed straight from files with no Git connection, so pushes to GitHub do **not** auto-deploy. The steps below are for future updates.
>
> ⚠️ **Deploying needs Terrence's explicit approval every time.** These steps put the four pages, the icon and the scanner on a public website. Nothing in the repo deploys automatically.

What goes online: `index.html`, `landing.html`, `setup.html`, `dashboard.html`, `assets/` and `helper/netsentinel_scan.py`. `.vercelignore` keeps everything else, like tests and docs, off the website. The live dashboard works exactly like the local file. It can't connect to anything, and people still run the scanner on their own computer.

Full technical details are in [`DEPLOY.md`](DEPLOY.md).

1. **Get approval** from Terrence.
2. **Sign in and link** (one time). In a terminal, inside a copy of the repo:
   ```bash
   npx vercel@latest login
   npx vercel@latest link      # scope: Creignificent -> new project "netsentinel"
                               # Framework: Other, Build command: none, Output: default
   ```
3. **Preview deploy** (a private test link):
   ```bash
   npx vercel@latest deploy
   ```
4. **Check the preview:**
   ```bash
   curl -sI https://<preview-url>/dashboard.html          # should show Content-Security-Policy: connect-src 'none' ...
   curl -sI https://<preview-url>/helper/netsentinel_scan.py   # should show Content-Disposition: attachment
   curl -s -o /dev/null -w '%{http_code}\n' https://<preview-url>/tests/audit.py   # should print 404
   ```
   Then open the preview in Chrome, click through landing → setup → dashboard, and confirm the F12 Network tab shows no outside requests.
5. **Production deploy** (only after the preview looks right):
   ```bash
   npx vercel@latest deploy --prod
   ```
6. **Keep auto-deploy off.** Don't connect the GitHub repo to the Vercel project. If someone connects it later, turn off automatic deploys in Vercel → Project → Settings → Git so each deploy stays a deliberate, approved step.
7. **Optional custom domain.** In Vercel → Project → Settings → Domains, add one such as `netsentinel.creignificent.com` and create the DNS record Vercel shows. This needs separate approval.
8. **Regenerate the QR code for the live address** (see [QR code](#qr-code) below) so printed stickers and stream overlays point at the website instead of GitHub.
9. **Rollback** if something's wrong: Vercel → Project → Deployments → pick the previous deployment → **Promote to Production**.

---

## Part 3 — Next steps (roadmap)

In priority order. Each item goes through DESIGN → BUILD → SECURE → TEST → VERIFY → DOCUMENT → DEPLOY → MONITOR.

1. **Verify on a real home network (do this first).** Run the scanner at home and compare its count with the router's admin page, following [`VERIFY_WALKTHROUGH.md`](VERIFY_WALKTHROUGH.md) check 1. Run a one-hour packet capture (check 2). Write down both results. So far the scanner has only been tested on a cloud test machine with 2 devices.
2. **Test Bluetooth with real devices.** Use Chrome and Edge on Windows and Mac with earbuds, a speaker and a tracker. Check the name-based type guesses, and see whether signal strength shows up (it may need a Chrome flag). Fix any rough edges.
3. **Encrypt the known list.** Add an optional passphrase that uses the browser's built-in WebCrypto (PBKDF2 + AES-GCM) to encrypt the localStorage data. No new libraries are needed, and it stays fully offline.
4. **v2: live updates.** Let the dashboard refresh on its own. The safest design is a scanner mode that serves results only to this computer (127.0.0.1), with a strict allow-list. The dashboard's security policy would allow only that one local address. It would be audited again before shipping.
5. **Android app for passive Bluetooth.** Phones can scan for nearby Bluetooth devices continuously, which browsers can't. A small Android app (same read-only rules) would list everything nearby without picking devices one by one.
6. **One-click scanner.** Package the scanner as a Windows `.exe` and a Mac app so people don't need Python or a terminal. Sign the builds so the operating system trusts them.
7. **Privacy-safe landing-page analytics (optional).** Only if needed, and only cookieless, aggregate counts with no personal data, on `landing.html` only. **Never** on the dashboard. Document it in the operational card before adding it.
8. **User feedback.** Ask 5–10 friends, family members or customers to try it. Watch where they get stuck (installing Python, finding the file) and fix the top issues first.
9. **Pricing and monetization ideas** (consumer-friendly, keeping the free core):
   - **Free forever:** scanner + dashboard, so trust and word of mouth can grow.
   - **NetSentinel Plus (~$2–4/month or ~$20/year):** the one-click app, live alerts (v2), encrypted backup you hold yourself, and multiple homes.
   - **One-time "Home Network Check-up" (~$29–49):** a guided session or printable report for families and seniors who want help.
   - **Small-business tie-in:** offer it as a free value-add to Creignificent cleaning clients (medical offices, childcare centers), which builds trust and leads.
   - **Content:** YouTube walkthroughs and the QR code on stream overlays drive people to the free version.
   - Avoid ads and selling data. They would break the "Nothing leaves your home network. Nothing is sent to us or anyone else." promise.

---

## QR code

### Primary: the live site
These point to **https://netsentinel-five.vercel.app/landing.html**.

| Use | File | Look |
|---|---|---|
| Stream overlay (OBS, YouTube, X) | [`assets/qr/netsentinel-live-overlay-1080.png`](../assets/qr/netsentinel-live-overlay-1080.png) | 1080 × 1080 px, teal on near-black |
| Printed stickers and flyers | [`assets/qr/netsentinel-live-sticker-2400.png`](../assets/qr/netsentinel-live-sticker-2400.png) | 2400 × 2400 px, black on white |
| Print shop (any size) | [`assets/qr/netsentinel-live-sticker.svg`](../assets/qr/netsentinel-live-sticker.svg) | Vector, black on white |

<img src="../assets/qr/netsentinel-live-sticker-2400.png" alt="QR code to the NetSentinel live site" width="200"> <img src="../assets/qr/netsentinel-live-overlay-1080.png" alt="QR code to the NetSentinel live site, stream overlay" width="200">

- All three use error correction level H, so they still scan if up to ~30% is covered by a logo or a scratch. They have a full quiet-zone border and were decode-tested to the URL above.
- **Overlay tip:** it uses light squares on a dark background. Most phone cameras read that, but test it with your phone on the actual stream layout before you go live. Keep it at least about 250 px tall on a 1080p stream.
- **Sticker tip:** print at least 2.5 cm (1 inch) wide, and don't crop the white border.

### Secondary: the source code
[`assets/qr-code.svg`](../assets/qr-code.svg) and [`assets/qr-code.png`](../assets/qr-code.png) point to **https://github.com/Creignificent/netsentinel**. Use them for "see the code" moments.

<img src="../assets/qr-code.png" alt="QR code linking to github.com/Creignificent/netsentinel" width="140">

### How to regenerate (offline, on any computer with Python)
Do this if the live address changes, for example to a custom domain. The QR library is a build tool installed on your own computer; it is not part of NetSentinel.
```bash
python3 -m pip install --user segno
python3 -c "import segno; q=segno.make('https://NEW-URL/landing.html', error='h'); q.save('qr-live.svg', scale=10, border=4, dark='#000000', light='#ffffff'); q.save('qr-live.png', scale=48, border=4, dark='#000000', light='#ffffff')"
```
Scan the result with your phone's camera before printing.

---

Sponsored by CREIGNIFICENT LLC
