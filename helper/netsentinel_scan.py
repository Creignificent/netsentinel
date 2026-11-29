#!/usr/bin/env python3
"""
NetSentinel scanner (v1.0.0) - Sponsored by CREIGNIFICENT LLC.

READ-ONLY, LOCAL-ONLY, ONE-SHOT network inventory. No server, no background
process: run it, it scans once, writes JSON, and exits.

What it does
  1. Finds this computer's local IPv4 network (private ranges only).
  2. Pings every address in that /24 so devices show up in the operating
     system's ARP / neighbor table (on by default; --no-sweep to skip).
     If no `ping` command exists it sends one empty UDP packet to port 9 of
     each LOCAL address instead, which makes the OS fill in the ARP table.
  3. Reads the ARP / neighbor table (`ip neigh`, `arp -an`, `arp -a`).
  4. Device name lookups (reverse DNS) are OFF by default. --names auto and
     --names on both use them only when every configured DNS server is a
     private/loopback/link-local address. --names auto quietly skips names
     otherwise; --names on refuses to run (exits with an error) otherwise.
  5. Prints the JSON to the screen AND saves it as netsentinel-scan.json in
     the current folder (change with --out). Load that file in dashboard.html.

What it never does
  - No router admin login, no router API calls, no settings changes.
  - No internet traffic: only pings to your own private /24. PTR / hostname
     lookups run only if you pass --names on or --names auto, and only when
     every DNS server is inside your home network (private/loopback/link-local).
  - No server, no open ports, no downloads (the vendor table is inline).
  - The only thing it writes is the one JSON file you asked for.
  - Python 3.8+ standard library only. Windows, macOS, Linux.

Usage
  python3 netsentinel_scan.py                 # scan, print JSON, save netsentinel-scan.json
                                              # (name lookups off by default)
  python3 netsentinel_scan.py --no-sweep      # only read the existing ARP table (faster)
  python3 netsentinel_scan.py --names on      # reverse DNS; refuses to run if any DNS server is not local
  python3 netsentinel_scan.py --names auto    # reverse DNS only if every DNS server is local, else skip
  python3 netsentinel_scan.py --out scan.json # save somewhere else
  (On Windows use `py netsentinel_scan.py`.)
"""

import argparse
import concurrent.futures
import datetime
import ipaddress
import json
import os
import platform
import re
import shutil
import socket
import time
import subprocess
import sys
import threading

VERSION = "1.0.0"
DEFAULT_OUT = "netsentinel-scan.json"
SYSTEM = platform.system()        # 'Windows', 'Darwin', 'Linux'

# --------------------------------------------------------------------------
# Small inline OUI -> vendor table (first 3 bytes of a MAC). Best effort only;
# deliberately a small subset. Unknown prefixes show "Unknown vendor".
# --------------------------------------------------------------------------
OUI_VENDORS = {
    # Apple
    "000393": "Apple", "000A95": "Apple", "001B63": "Apple", "001EC2": "Apple",
    "002500": "Apple", "28CFE9": "Apple", "3C0754": "Apple", "406C8F": "Apple",
    "705681": "Apple", "7CD1C3": "Apple", "8866A5": "Apple", "A45E60": "Apple",
    "ACBC32": "Apple", "F01898": "Apple", "D0817A": "Apple",
    # Samsung
    "0012FB": "Samsung", "001599": "Samsung", "001632": "Samsung", "5C0A5B": "Samsung",
    "8C7712": "Samsung",
    # Google / Nest
    "3C5AB4": "Google", "546009": "Google", "F4F5D8": "Google", "F4F5E8": "Google",
    "18B430": "Google Nest", "641666": "Google Nest",
    # Amazon
    "74C246": "Amazon", "6854FD": "Amazon", "44650D": "Amazon", "FC65DE": "Amazon",
    "F0D2F1": "Amazon", "84D6D0": "Amazon",
    # Raspberry Pi
    "B827EB": "Raspberry Pi", "DCA632": "Raspberry Pi", "E45F01": "Raspberry Pi",
    "D83ADD": "Raspberry Pi", "28CDC1": "Raspberry Pi",
    # Espressif (many smart plugs, bulbs, IoT gadgets)
    "240AC4": "Espressif (IoT)", "30AEA4": "Espressif (IoT)", "246F28": "Espressif (IoT)",
    "84F3EB": "Espressif (IoT)", "A4CF12": "Espressif (IoT)", "ECFABC": "Espressif (IoT)",
    "5CCF7F": "Espressif (IoT)", "600194": "Espressif (IoT)", "18FE34": "Espressif (IoT)",
    # Networking
    "00146C": "Netgear", "001B2F": "Netgear", "0024B2": "Netgear", "A040A0": "Netgear",
    "204E7F": "Netgear", "50C7BF": "TP-Link", "F4F26D": "TP-Link", "14CC20": "TP-Link",
    "00156D": "Ubiquiti", "24A43C": "Ubiquiti", "0418D6": "Ubiquiti", "788A20": "Ubiquiti",
    "F09FC2": "Ubiquiti", "FCECDA": "Ubiquiti", "00000C": "Cisco",
    # Media / entertainment
    "B0A737": "Roku", "DC3A5E": "Roku", "CC6DA0": "Roku", "AC3A7A": "Roku",
    "000E58": "Sonos", "5CAAFD": "Sonos", "949F3E": "Sonos", "48A6B8": "Sonos",
    "B8E937": "Sonos", "0009BF": "Nintendo", "0017AB": "Nintendo", "001F32": "Nintendo",
    "98B6E9": "Nintendo", "7CBB8A": "Nintendo",
    # Smart home
    "001788": "Philips Hue (Signify)", "ECB5FA": "Philips Hue (Signify)",
    "2CAA8E": "Wyze", "7C78B2": "Wyze",
    # PCs
    "0050F2": "Microsoft", "281878": "Microsoft", "7C1E52": "Microsoft",
    "001422": "Dell", "F8B156": "Dell", "18DBF2": "Dell",
    "001E0B": "HP", "3CD92B": "HP", "9C8E99": "HP", "001B21": "Intel", "3CA9F4": "Intel",
    # Virtual machines
    "005056": "VMware (virtual)", "000C29": "VMware (virtual)", "000569": "VMware (virtual)",
    "080027": "VirtualBox (virtual)",
}

IP_RE = r"(\d{1,3}(?:\.\d{1,3}){3})"
MAC_RE = r"([0-9A-Fa-f]{1,2}(?:[:-][0-9A-Fa-f]{1,2}){5})"


def run(cmd, timeout=10, want_code=False):
    """Run a read-only OS command, return stdout text ('' on any failure)."""
    kwargs = {}
    if SYSTEM == "Windows":
        kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        out = subprocess.run(cmd, capture_output=True, timeout=timeout, **kwargs)
        text = out.stdout.decode(errors="replace")
        return (text, out.returncode) if want_code else text
    except (OSError, subprocess.SubprocessError):
        return ("", -1) if want_code else ""


def normalize_mac(mac):
    parts = re.split(r"[:-]", mac.strip())
    if len(parts) != 6:
        return None
    try:
        return ":".join("%02x" % int(p, 16) for p in parts)
    except ValueError:
        return None


def mac_info(mac):
    """Return (vendor, randomized) for a normalized MAC."""
    first = int(mac[0:2], 16)
    randomized = bool(first & 0x02)   # locally administered bit
    if randomized:
        return "Private (randomized) address", True
    return OUI_VENDORS.get(mac.replace(":", "")[:6].upper(), "Unknown vendor"), False


def is_unusable_mac(mac):
    if mac in ("ff:ff:ff:ff:ff:ff", "00:00:00:00:00:00"):
        return True
    return bool(int(mac[0:2], 16) & 0x01)   # multicast bit


# --------------------------------------------------------------------------
# Local network detection (read-only OS commands)
# --------------------------------------------------------------------------
def detect_network():
    """Return dict(ip, network, gateway, interface, mac) or None."""
    try:
        if SYSTEM == "Linux":
            return _detect_linux()
        if SYSTEM == "Darwin":
            return _detect_macos()
        if SYSTEM == "Windows":
            return _detect_windows()
    except Exception:  # noqa: BLE001 - detection is best effort
        return None
    return None


def _detect_linux():
    route = run(["ip", "-4", "route", "show", "default"])
    m = re.search(r"default via " + IP_RE + r" dev (\S+)", route)
    if not m:
        return None
    gateway, iface = m.group(1), m.group(2)
    addr = run(["ip", "-4", "-o", "addr", "show", "dev", iface])
    a = re.search(r"inet " + IP_RE + r"/(\d+)", addr)
    if not a:
        return None
    mac = None
    try:
        with open("/sys/class/net/%s/address" % iface) as f:
            mac = normalize_mac(f.read())
    except OSError:
        pass
    net = ipaddress.ip_network("%s/%s" % (a.group(1), a.group(2)), strict=False)
    return {"ip": a.group(1), "network": net, "gateway": gateway, "interface": iface, "mac": mac}


def _detect_macos():
    route = run(["route", "-n", "get", "default"])
    g = re.search(r"gateway:\s*" + IP_RE, route)
    i = re.search(r"interface:\s*(\S+)", route)
    if not (g and i):
        return None
    iface = i.group(1)
    cfg = run(["ifconfig", iface])
    a = re.search(r"inet " + IP_RE + r" netmask (0x[0-9a-fA-F]+)", cfg)
    if not a:
        return None
    prefix = bin(int(a.group(2), 16)).count("1")
    e = re.search(r"ether " + MAC_RE, cfg)
    net = ipaddress.ip_network("%s/%d" % (a.group(1), prefix), strict=False)
    return {"ip": a.group(1), "network": net, "gateway": g.group(1), "interface": iface,
            "mac": normalize_mac(e.group(1)) if e else None}


def _detect_windows():
    text = run(["ipconfig", "/all"])
    # Split into adapter blocks; pick the first with an IPv4 address + gateway.
    for block in re.split(r"\r?\n(?=\S)", text):
        ip = re.search(r"IPv4 Address[ .]*:\s*" + IP_RE, block)
        mask = re.search(r"Subnet Mask[ .]*:\s*" + IP_RE, block)
        gw = re.search(r"Default Gateway[ .]*:\s*(?:[0-9a-fA-F:%.]+\s*\r?\n\s*)?" + IP_RE, block)
        if ip and mask and gw:
            mac = re.search(r"Physical Address[ .]*:\s*" + MAC_RE, block)
            net = ipaddress.ip_network("%s/%s" % (ip.group(1), mask.group(1)), strict=False)
            name = block.splitlines()[0].strip().rstrip(":") if block.strip() else "adapter"
            return {"ip": ip.group(1), "network": net, "gateway": gw.group(1), "interface": name,
                    "mac": normalize_mac(mac.group(1)) if mac else None}
    return None


def sweep_network(network, own_ip):
    """The /24 we will ping. Capped at 254 hosts, private ranges only."""
    if not network.is_private or network.is_loopback:
        return None
    if network.prefixlen < 24:
        network = ipaddress.ip_network("%s/24" % own_ip, strict=False)
    return network


# --------------------------------------------------------------------------
# Ping sweep (ICMP to local private /24 only)
# --------------------------------------------------------------------------
def ping_once(ip):
    """One ICMP echo via the OS ping command. True if the host replied."""
    if SYSTEM == "Windows":
        cmd = ["ping", "-n", "1", "-w", "800", ip]
    elif SYSTEM == "Darwin":
        cmd = ["ping", "-c", "1", "-W", "800", ip]
    else:
        cmd = ["ping", "-c", "1", "-W", "1", ip]
    text, code = run(cmd, timeout=3, want_code=True)
    # Windows can return 0 for "Destination host unreachable"; require a TTL.
    return code == 0 and "ttl" in text.lower()


def nudge_once(ip):
    """Fallback when no ping command exists: one empty UDP datagram to the
    discard port (9) of a LOCAL address. The OS must ARP-resolve the address
    to send it, which fills the neighbor table. Nothing is read back."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.sendto(b"", (ip, 9))
        finally:
            s.close()
    except OSError:
        pass
    return False


def ping_sweep(network, own_ip, workers=64):
    """Return (hosts_probed, hosts_replied, method)."""
    hosts = [str(h) for h in network.hosts() if str(h) != own_ip]
    if shutil.which("ping"):
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            replied = sum(1 for ok in pool.map(ping_once, hosts) if ok)
        return len(hosts), replied, "icmp-ping"
    for ip in hosts:
        nudge_once(ip)
    time.sleep(2.0)   # give ARP time to resolve
    return len(hosts), None, "udp-arp-nudge"


# --------------------------------------------------------------------------
# ARP / neighbor table
# --------------------------------------------------------------------------
def read_neighbors():
    """Return list of (ip, mac, state) from the OS neighbor table."""
    rows = []
    if SYSTEM == "Linux":
        text = run(["ip", "neigh", "show"])
        for line in text.splitlines():
            m = re.match(IP_RE + r"\s.*lladdr " + MAC_RE + r"\s*(\S+)?", line)
            if m:
                rows.append((m.group(1), m.group(2), (m.group(3) or "").upper()))
        if not rows:  # fallback for systems without iproute2
            try:
                with open("/proc/net/arp") as f:
                    for line in f.readlines()[1:]:
                        p = line.split()
                        if len(p) >= 4 and p[2] != "0x0":
                            rows.append((p[0], p[3], "ARP"))
            except OSError:
                pass
    elif SYSTEM == "Darwin":
        text = run(["arp", "-an"])
        for line in text.splitlines():
            m = re.search(r"\(" + IP_RE + r"\) at " + MAC_RE, line)
            if m:
                rows.append((m.group(1), m.group(2), "ARP"))
    elif SYSTEM == "Windows":
        text = run(["arp", "-a"])
        for line in text.splitlines():
            m = re.match(r"\s*" + IP_RE + r"\s+" + MAC_RE + r"\s+(\w+)", line)
            if m:
                rows.append((m.group(1), m.group(2), m.group(3).upper()))
    return rows


# --------------------------------------------------------------------------
# Reverse DNS - only via a private/loopback resolver
# --------------------------------------------------------------------------
def dns_servers():
    servers = []
    if SYSTEM in ("Linux", "Darwin"):
        paths = ["/etc/resolv.conf"]
        for path in paths:
            try:
                with open(path) as f:
                    servers += re.findall(r"^\s*nameserver\s+(\S+)", f.read(), re.M)
            except OSError:
                pass
        # systemd-resolved stub forwards elsewhere; check its real upstreams.
        if any(s.startswith("127.0.0.53") for s in servers):
            try:
                with open("/run/systemd/resolve/resolv.conf") as f:
                    servers = re.findall(r"^\s*nameserver\s+(\S+)", f.read(), re.M) or servers
            except OSError:
                pass
    elif SYSTEM == "Windows":
        text = run(["ipconfig", "/all"])
        for m in re.finditer(r"DNS Servers[ .]*:\s*((?:\S+\s*\r?\n(?:\s{20,}\S+\s*\r?\n)*))", text):
            servers += re.findall(r"[0-9a-fA-F:.]+", m.group(1))
    return servers


def resolver_is_local(servers):
    if not servers:
        return False
    for s in servers:
        try:
            a = ipaddress.ip_address(s.split("%")[0])
        except ValueError:
            return False
        if not (a.is_private or a.is_loopback or a.is_link_local):
            return False
    return True


def reverse_lookup(ip, timeout=1.5):
    result = [None]

    def work():
        try:
            result[0] = socket.gethostbyaddr(ip)[0]
        except (OSError, UnicodeError):
            pass

    t = threading.Thread(target=work, daemon=True)
    t.start()
    t.join(timeout)
    return result[0]


# --------------------------------------------------------------------------
# One full scan
# --------------------------------------------------------------------------
def check_names_allowed(names):
    """Decide reverse DNS before any network activity. Returns (use_names, note).
    'on' fails closed: if any DNS server is outside the home network, exit
    with an error rather than send PTR queries (or silently drop names)."""
    if names not in ("on", "auto"):
        return False, None
    servers = dns_servers()
    if resolver_is_local(servers):
        return True, None
    outside = [s for s in servers if not resolver_is_local([s])]
    where = ", ".join(outside) or "none found"
    if names == "on":
        raise SystemExit("refusing --names on: DNS server %s is outside your home network; "
                         "names would leave your network. Run without --names, or use a "
                         "DNS server on your home network (for example your router)." % where)
    return False, ("Hostnames skipped: DNS server is not on the local network (%s)." % where)


def scan(sweep=True, names="off", subnet=None):
    notes = []
    use_names, names_note = check_names_allowed(names)   # before any traffic
    net_info = detect_network()
    if subnet:
        network = ipaddress.ip_network(subnet, strict=False)
        if not network.is_private:
            raise SystemExit("Refusing: --subnet must be a private (RFC 1918) range.")
        if net_info is None:
            net_info = {"ip": None, "network": network, "gateway": None, "interface": None, "mac": None}
        else:
            net_info["network"] = network
    if net_info is None:
        notes.append("Could not detect the local network; showing the raw ARP table only.")

    network = net_info["network"] if net_info else None
    own_ip = net_info["ip"] if net_info else None
    swept, replied, method = 0, None, None
    if sweep and network is not None:
        target = sweep_network(network, own_ip or str(next(network.hosts())))
        if target is None:
            notes.append("Ping sweep skipped: network is not a private range.")
        else:
            if target != network:
                notes.append("Network is larger than /24; ping sweep limited to %s." % target)
            swept, replied, method = ping_sweep(target, own_ip)
            if method == "udp-arp-nudge":
                notes.append("No 'ping' command found; used a UDP ARP nudge to the local /24 instead.")
    elif not sweep:
        notes.append("Ping sweep disabled (--no-sweep); only devices already in the ARP table are listed.")

    if names_note:
        notes.append(names_note)

    seen = {}
    for ip, raw_mac, state in read_neighbors():
        mac = normalize_mac(raw_mac)
        if not mac or is_unusable_mac(mac):
            continue
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            continue
        if addr.is_multicast or addr.is_loopback:
            continue
        if network is not None and addr not in network:
            continue
        if network is not None and addr == network.broadcast_address:
            continue
        if state in ("FAILED", "INCOMPLETE"):
            continue
        vendor, randomized = mac_info(mac)
        role = "router" if net_info and ip == net_info.get("gateway") else "device"
        seen[ip] = {"ip": ip, "mac": mac, "vendor": vendor, "randomized_mac": randomized,
                    "hostname": None, "role": role, "source": "arp", "state": state or "ARP"}

    if own_ip:
        own_mac = net_info.get("mac")
        vendor, randomized = mac_info(own_mac) if own_mac else ("Unknown vendor", False)
        seen[own_ip] = {"ip": own_ip, "mac": own_mac, "vendor": vendor, "randomized_mac": randomized,
                        "hostname": socket.gethostname(), "role": "this-computer", "source": "self",
                        "state": "SELF"}

    if use_names:
        targets = [d for d in seen.values() if not d["hostname"]]
        with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
            for d, name in zip(targets, pool.map(lambda d: reverse_lookup(d["ip"]), targets)):
                d["hostname"] = name

    devices = sorted(seen.values(), key=lambda d: tuple(int(x) for x in d["ip"].split(".")))
    return {
        "tool": "netsentinel-scan",
        "version": VERSION,
        "scanned_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "platform": SYSTEM,
        "subnet": str(network) if network else None,
        "gateway": net_info.get("gateway") if net_info else None,
        "interface": net_info.get("interface") if net_info else None,
        "ping_sweep": bool(sweep), "hosts_pinged": swept,
        "hosts_replied_to_ping": replied, "sweep_method": method,
        "names": "on" if use_names else "off",
        "device_count": len(devices),
        "device_count_excluding_router": sum(1 for d in devices if d["role"] != "router"),
        "devices": devices,
        "notes": notes,
        "read_only": True,
    }


# --------------------------------------------------------------------------
# Command line
# --------------------------------------------------------------------------
def main(argv=None):
    p = argparse.ArgumentParser(description="NetSentinel read-only, one-shot local network scan.")
    p.add_argument("--out", default=DEFAULT_OUT, help="JSON file to save (default netsentinel-scan.json)")
    p.add_argument("--no-file", action="store_true", help="print JSON only, do not save a file")
    p.add_argument("--no-sweep", action="store_true", help="do not ping the local /24 first")
    p.add_argument("--names", choices=["auto", "on", "off"], default="off",
                   help="reverse DNS: off = never (default); auto = only if every DNS server is "
                        "private/loopback/link-local, else skip; on = same check, but refuse to run "
                        "(non-zero exit) if any DNS server is outside your home network")
    p.add_argument("--subnet", help="override the detected private subnet, e.g. 192.168.1.0/24")
    args = p.parse_args(argv)

    sys.stderr.write("NetSentinel scan %s (read-only). Scanning your local network...\n" % VERSION)
    result = scan(sweep=not args.no_sweep, names=args.names, subnet=args.subnet)
    text = json.dumps(result, indent=2)
    print(text)
    if not args.no_file:
        out = os.path.abspath(args.out)
        with open(out, "w", encoding="utf-8") as f:
            f.write(text + "\n")
        sys.stderr.write("\nFound %d device(s) (%d not counting the router).\nSaved: %s\n"
                         "Next: open dashboard.html and click 'Load scan file'.\n"
                         % (result["device_count"], result["device_count_excluding_router"], out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
