# NetSentinel — Verification Walkthrough

These are the three acceptance checks from the project brief. Do them on your real home network, on a computer connected to it by Wi-Fi or cable.

## 0. Automated checks (2 minutes)

```bash
npm test            # audit + CSP hashes + logic tests + scanner tests
npm run test:e2e    # real scan + headless Chrome (needs Google Chrome)
```

All of them should print `PASS`. The e2e test prints `Real scan: N device(s) on <subnet>` and checks that the dashboard shows exactly N cards.

## Check 1: the list matches the router's admin page

1. Run the scanner:
   - Windows (PowerShell): `cd $HOME\Downloads; py netsentinel_scan.py`
   - Mac/Linux: `cd ~/Downloads && python3 netsentinel_scan.py`
2. Note the last lines: `Found N device(s) (M not counting the router)`.
3. Open `dashboard.html` in Chrome or Edge, click **Load scan file** and choose `netsentinel-scan.json`. The Wi-Fi stat shows `N` and "(M excl. router)".
4. Open your router's admin page or app yourself, typing its address into the browser (often `192.168.1.1`, `192.168.0.1` or `10.0.0.1`). Go to **Connected devices** / **Attached devices** / **DHCP clients**. NetSentinel never does this step for you.
5. Compare: the router's online-device count should equal **M**. For each MAC on the router's list, find the matching card. Hover a card's MAC to see the full address.
6. If they differ:
   - Router shows more: wake sleeping phones and tablets, wait 30 seconds and re-run. Check that the router isn't counting offline devices, DHCP reservations or guest-network devices (a separate subnet that NetSentinel can't see).
   - NetSentinel shows more: some routers hide wired devices or mesh satellites, or list a device under a randomized MAC that has since changed.
   - Record both numbers and any explained difference in your test notes.

## Check 2: zero outbound traffic

**Dashboard and pages (browser):**
1. Open `dashboard.html`, press F12 → **Network**, tick **Preserve log**, and reload.
2. Load a scan, paste a scan, add a Bluetooth device, mark a device unknown, review an alert, then open the landing and setup pages.
3. Expect only the HTML file itself (`file://…` or the page's own address). There should be **no** requests to any other host.
4. In **Console**, run `fetch('https://example.com')`. It must fail with a Content Security Policy `connect-src 'none'` violation.

**Scanner (packet capture):** replace `192.168.1.0/24` with your subnet (printed in the JSON as `subnet`).
- macOS/Linux: `sudo tcpdump -n -i any 'not net 192.168.1.0/24 and not arp and not net 127.0.0.0/8'`. Run the scanner in a second terminal. Expect no lines caused by the scanner. Your OS's own background traffic may appear, so match by timing or run it with nothing else open.
- Windows: Wireshark with the display filter `!(ip.dst == 192.168.1.0/24) && !arp && !(ip.dst == 255.255.255.255)` while the scanner runs.
- One-hour run: repeat the scanner every few minutes for an hour with the capture running, and with the dashboard open and in use. The scanner exits after each run, so there's nothing left running in between.

## Check 3: the write-action guard

1. Every **Block** (Wi-Fi) and **Unpair** (Bluetooth) button is greyed out. Hover shows "Not available: read-only by design", and clicking does nothing.
2. Click **Mark unknown** on any card, then **Cancel**: nothing changes. Click again and choose **OK**: the card turns red with **NEW**, and an alert appears.
3. Click **Review** on that alert. The only enabled choices are **Cancel**, **Ignore** and **Mark as known**. The Block button in the dialog is disabled. Choose **Mark as known**, then **Cancel** on the confirm, and the alert stays open. Choose it again and press **OK**, and the alert is resolved.
4. The gear menu says "Router settings: Not available: read-only by design." **Clear all local data…** asks for confirmation.
5. Code check: `python3 tests/audit.py` must print `AUDIT PASS`.
