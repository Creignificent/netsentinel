#!/usr/bin/env python3
"""Unit tests for helper/netsentinel_scan.py (parsers, filters, safety rules)
plus negative tests proving tests/audit.py catches violations.
Standard library only: python3 -m unittest tests/test_scanner.py"""
import importlib.util
import ipaddress
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("nss", ROOT / "helper" / "netsentinel_scan.py")
nss = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nss)

LINUX_NEIGH = """192.168.1.1 dev wlan0 lladdr 50:c7:bf:11:22:33 REACHABLE
192.168.1.20 dev wlan0 lladdr b8:27:eb:aa:bb:cc STALE
192.168.1.30 dev wlan0 FAILED
192.168.1.31 dev wlan0  INCOMPLETE
192.168.1.40 dev wlan0 lladdr 3a:11:22:33:44:55 DELAY
172.17.0.5 dev docker0 lladdr 02:42:ac:11:00:05 REACHABLE
192.168.1.255 dev wlan0 lladdr ff:ff:ff:ff:ff:ff PERMANENT
"""
MAC_ARP = """? (192.168.1.1) at 50:c7:bf:11:22:33 on en0 ifscope [ethernet]
? (192.168.1.21) at 0:17:88:a:b:c on en0 ifscope [ethernet]
? (192.168.1.22) at (incomplete) on en0 ifscope [ethernet]
? (224.0.0.251) at 1:0:5e:0:0:fb on en0 ifscope permanent [ethernet]
"""
WIN_ARP = """
Interface: 192.168.1.10 --- 0x7
  Internet Address      Physical Address      Type
  192.168.1.1           50-c7-bf-11-22-33     dynamic
  192.168.1.23          b0-a7-37-01-02-03     dynamic
  192.168.1.255         ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static
"""
WIN_IPCONFIG = """
Windows IP Configuration

Wireless LAN adapter Wi-Fi:

   Connection-specific DNS Suffix  . : lan
   Physical Address. . . . . . . . . : A4-5E-60-01-02-03
   IPv4 Address. . . . . . . . . . . : 192.168.1.10(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.1.1
   DNS Servers . . . . . . . . . . . : 192.168.1.1
"""


class Parsers(unittest.TestCase):
    def neighbors(self, system, text):
        with mock.patch.object(nss, "SYSTEM", system), mock.patch.object(nss, "run", return_value=text):
            return nss.read_neighbors()

    def test_linux_ip_neigh(self):
        rows = self.neighbors("Linux", LINUX_NEIGH)
        ips = [r[0] for r in rows]
        self.assertIn("192.168.1.1", ips)
        self.assertNotIn("192.168.1.30", ips)   # FAILED has no lladdr
        self.assertEqual(dict((r[0], r[2]) for r in rows)["192.168.1.20"], "STALE")

    def test_macos_arp(self):
        rows = self.neighbors("Darwin", MAC_ARP)
        self.assertEqual([r[0] for r in rows], ["192.168.1.1", "192.168.1.21", "224.0.0.251"])
        self.assertEqual(nss.normalize_mac(rows[1][1]), "00:17:88:0a:0b:0c")

    def test_windows_arp(self):
        rows = self.neighbors("Windows", WIN_ARP)
        self.assertEqual(rows[0], ("192.168.1.1", "50-c7-bf-11-22-33", "DYNAMIC"))
        self.assertEqual(len(rows), 4)

    def test_windows_network_detection(self):
        with mock.patch.object(nss, "run", return_value=WIN_IPCONFIG):
            info = nss._detect_windows()
        self.assertEqual(info["ip"], "192.168.1.10")
        self.assertEqual(str(info["network"]), "192.168.1.0/24")
        self.assertEqual(info["gateway"], "192.168.1.1")
        self.assertEqual(info["mac"], "a4:5e:60:01:02:03")


class Rules(unittest.TestCase):
    def test_mac_info(self):
        self.assertEqual(nss.mac_info("b8:27:eb:00:00:01"), ("Raspberry Pi", False))
        self.assertEqual(nss.mac_info("3a:11:22:33:44:55"), ("Private (randomized) address", True))
        self.assertEqual(nss.mac_info("12:34:56:78:9a:bc")[1], True)
        self.assertEqual(nss.mac_info("00:aa:bb:cc:dd:ee")[0], "Unknown vendor")

    def test_unusable_macs(self):
        for m in ("ff:ff:ff:ff:ff:ff", "00:00:00:00:00:00", "01:00:5e:00:00:16"):
            self.assertTrue(nss.is_unusable_mac(m))
        self.assertFalse(nss.is_unusable_mac("50:c7:bf:11:22:33"))

    def test_resolver_must_be_local(self):
        self.assertTrue(nss.resolver_is_local(["192.168.1.1", "127.0.0.53"]))
        self.assertFalse(nss.resolver_is_local(["192.168.1.1", "8.8.8.8"]))
        self.assertFalse(nss.resolver_is_local([]))

    def test_sweep_only_private_and_capped(self):
        self.assertIsNone(nss.sweep_network(ipaddress.ip_network("8.8.8.0/24"), "8.8.8.8"))
        self.assertEqual(str(nss.sweep_network(ipaddress.ip_network("10.0.0.0/16"), "10.0.5.9")), "10.0.5.0/24")

    def test_scan_filters_and_roles(self):
        info = {"ip": "192.168.1.50", "network": ipaddress.ip_network("192.168.1.0/24"),
                "gateway": "192.168.1.1", "interface": "wlan0", "mac": "a4:5e:60:00:00:01"}
        with mock.patch.object(nss, "SYSTEM", "Linux"), \
             mock.patch.object(nss, "detect_network", return_value=info), \
             mock.patch.object(nss, "run", return_value=LINUX_NEIGH):
            r = nss.scan(sweep=False, names="off")
        ips = [d["ip"] for d in r["devices"]]
        self.assertEqual(ips, ["192.168.1.1", "192.168.1.20", "192.168.1.40", "192.168.1.50"])
        roles = dict((d["ip"], d["role"]) for d in r["devices"])
        self.assertEqual(roles["192.168.1.1"], "router")
        self.assertEqual(roles["192.168.1.50"], "this-computer")
        self.assertEqual(r["device_count_excluding_router"], 3)
        self.assertEqual(r["tool"], "netsentinel-scan")
        self.assertTrue(r["read_only"])

    def test_public_subnet_override_refused(self):
        with self.assertRaises(SystemExit):
            nss.scan(sweep=False, names="off", subnet="8.8.8.0/24")

    # ---- --names: off by default; auto skips quietly; on fails closed ----
    INFO = {"ip": "192.168.1.50", "network": ipaddress.ip_network("192.168.1.0/24"),
            "gateway": "192.168.1.1", "interface": "wlan0", "mac": "a4:5e:60:00:00:01"}

    def scan_names(self, names, servers):
        lookup = mock.MagicMock(return_value="host.lan")
        sweep = mock.MagicMock(return_value=(0, 0, "icmp-ping"))
        with mock.patch.object(nss, "SYSTEM", "Linux"), \
             mock.patch.object(nss, "detect_network", return_value=dict(self.INFO)), \
             mock.patch.object(nss, "run", return_value=LINUX_NEIGH), \
             mock.patch.object(nss, "dns_servers", return_value=servers), \
             mock.patch.object(nss, "ping_sweep", sweep), \
             mock.patch.object(nss, "reverse_lookup", lookup):
            try:
                return nss.scan(sweep=True, names=names), lookup, sweep, None
            except SystemExit as e:
                return None, lookup, sweep, e

    def test_names_on_public_resolver_refused_before_any_traffic(self):
        r, lookup, sweep, err = self.scan_names("on", ["192.168.1.1", "8.8.8.8"])
        self.assertIsNone(r)
        self.assertIsNotNone(err)
        self.assertIsInstance(err.code, str)            # message -> stderr, exit status 1
        self.assertIn("refusing --names on", err.code)
        self.assertIn("8.8.8.8", err.code)
        self.assertNotIn("192.168.1.1", err.code)
        lookup.assert_not_called()                      # no PTR lookup attempted
        sweep.assert_not_called()                       # refused before the ping sweep

    def test_names_on_no_resolver_found_refused(self):
        r, lookup, _, err = self.scan_names("on", [])
        self.assertIsNotNone(err); self.assertIn("none found", err.code)
        lookup.assert_not_called()

    def test_names_on_cli_exits_nonzero(self):
        with mock.patch.object(nss, "dns_servers", return_value=["1.1.1.1"]), \
             mock.patch.object(nss, "reverse_lookup") as lookup, \
             mock.patch.object(nss, "ping_sweep") as sweep:
            with self.assertRaises(SystemExit) as cm:
                nss.main(["--names", "on", "--no-file"])
        self.assertNotIn(cm.exception.code, (0, None))
        lookup.assert_not_called(); sweep.assert_not_called()

    def test_names_on_local_resolver_allowed(self):
        r, lookup, _, err = self.scan_names("on", ["192.168.1.1", "127.0.0.53", "fe80::1%wlan0"])
        self.assertIsNone(err)
        self.assertEqual(r["names"], "on")
        self.assertTrue(lookup.called)
        self.assertEqual(dict((d["ip"], d["hostname"]) for d in r["devices"])["192.168.1.1"], "host.lan")

    def test_names_auto_unchanged(self):
        r, lookup, _, err = self.scan_names("auto", ["8.8.8.8"])
        self.assertIsNone(err)                          # auto never exits
        self.assertEqual(r["names"], "off")
        lookup.assert_not_called()
        self.assertTrue(any("Hostnames skipped" in n for n in r["notes"]))
        r, lookup, _, err = self.scan_names("auto", ["192.168.1.1"])
        self.assertIsNone(err); self.assertEqual(r["names"], "on"); self.assertTrue(lookup.called)

    def test_names_off_and_default_never_look_up(self):
        r, lookup, _, err = self.scan_names("off", ["8.8.8.8"])
        self.assertIsNone(err); self.assertEqual(r["names"], "off"); lookup.assert_not_called()
        with mock.patch.object(nss, "scan", return_value={}) as sc, \
             mock.patch("builtins.print"), mock.patch.object(nss.sys, "stderr"):
            nss.main(["--no-file"])                     # no --names given
        self.assertEqual(sc.call_args.kwargs["names"], "off")

    def test_no_server_in_scanner(self):
        self.assertFalse(hasattr(nss, "make_handler"))
        self.assertNotIn("http.server", (ROOT / "helper" / "netsentinel_scan.py").read_text())


class AuditCatchesViolations(unittest.TestCase):
    """Copy the repo, inject one violation, and confirm audit.py fails."""
    def audit_with(self, rel, old, new):
        with tempfile.TemporaryDirectory() as tmp:
            dst = pathlib.Path(tmp) / "repo"
            shutil.copytree(ROOT, dst, ignore=shutil.ignore_patterns(".git"))
            p = dst / rel
            text = p.read_text()
            self.assertIn(old, text)
            p.write_text(text.replace(old, new, 1))
            r = subprocess.run([sys.executable, str(dst / "tests" / "audit.py")], capture_output=True, text=True)
            return r.returncode, r.stdout

    def test_clean_repo_passes(self):
        r = subprocess.run([sys.executable, str(ROOT / "tests" / "audit.py")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_fetch_is_caught(self):
        code, out = self.audit_with("dashboard.html", '"use strict";', '"use strict"; fetch("/x");')
        self.assertEqual(code, 1); self.assertIn("fetch", out)

    def test_external_url_is_caught(self):
        code, out = self.audit_with("landing.html", "<main", '<a href="https://example.com">x</a><main')
        self.assertEqual(code, 1); self.assertIn("non-local URL", out)

    def test_connect_src_loosened_is_caught(self):
        code, out = self.audit_with("dashboard.html", "connect-src 'none'; base-uri", "connect-src *; base-uri")
        self.assertEqual(code, 1); self.assertIn("connect-src", out)

    def test_scanner_server_is_caught(self):
        code, out = self.audit_with("helper/netsentinel_scan.py", "import socket\n", "import socket\nimport http.server\n")
        self.assertEqual(code, 1); self.assertIn("network client/server", out)

    def test_bluetooth_write_is_caught(self):
        code, out = self.audit_with("dashboard.html", '"use strict";', '"use strict"; x.gatt.connect();')
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
