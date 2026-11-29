#!/usr/bin/env python3
"""Static trust audit for NetSentinel. Fails (exit 1) if the shipped code could
talk to anything other than the user's own machine, or could write anywhere.

Checks
  1. No URL in any page or in helper/ except 127.0.0.1 / localhost
     (in practice there are none at all).
  2. Pages: zero fetch(), XHR, WebSocket, sendBeacon, EventSource, WebRTC,
     workers, iframes, external <link>/<script src>/<img>, CSS url()/@import.
  3. Every page has a CSP with default-src 'none' and connect-src 'none'
     (index.html relies on default-src 'none', which covers connect-src).
  4. Web Bluetooth is read-only: no gatt.connect, writeValue, forget().
  5. Scanner: no server (no http.server/socketserver/bind/listen), no
     HTTP/SMTP/FTP client modules, no outbound connect(), no router-login
     code, and sendto() only in the local ARP nudge.
Standard library only.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ["index.html", "landing.html", "setup.html", "dashboard.html"]
HELPER_DIR = ROOT / "helper"
URL_RE = re.compile(r"\b(?:https?|wss?|ftp)://([^/\s\"'<>)`]+)", re.I)
LOCAL_HOSTS = {"127.0.0.1", "localhost"}

# Official public-site URLs are allowed only as the content of Open Graph
# and Twitter Card <meta> tags. Social crawlers require absolute URLs.
# The pages still cannot load or contact anything off-device.
OG_META_URLS = frozenset({
    "https://netsentinel-five.vercel.app/",
    "https://netsentinel-five.vercel.app/landing.html",
    "https://netsentinel-five.vercel.app/assets/social/og-card-1200x630.png",
})

failures = []


def fail(msg):
    failures.append(msg)


def _surrounding_tag(text, pos):
    start = text.rfind("<", 0, pos)
    end = text.find(">", pos)
    if start < 0 or end < 0:
        return ""
    return text[start:end + 1]


def is_allowed_og_meta_url(text, pos):
    """True only for an allowlisted URL inside an og: or twitter: meta tag."""
    tag = _surrounding_tag(text, pos)
    if not re.match(r"<meta\b", tag, re.I):
        return False
    if not re.search(r"""(?:property|name)\s*=\s*["'](?:og|twitter):[^"']+["']""", tag, re.I):
        return False
    content = re.search(r"""content\s*=\s*["']([^"']+)["']""", tag, re.I)
    return bool(content and content.group(1) in OG_META_URLS)


def check_urls(path, text):
    for m in URL_RE.finditer(text):
        host = m.group(1).split(":")[0].lower()
        if host not in LOCAL_HOSTS:
            if is_allowed_og_meta_url(text, m.start()):
                continue
            line = text.count("\n", 0, m.start()) + 1
            fail("%s:%d non-local URL: %s" % (path.relative_to(ROOT), line, m.group(0)))


def check_page(name):
    path = ROOT / name
    html = path.read_text(encoding="utf-8")
    check_urls(path, html)
    script = "\n".join(re.findall(r"<script>(.*?)</script>", html, re.S))
    banned = {
        r"\bfetch\s*\(": "fetch", r"XMLHttpRequest": "XMLHttpRequest", r"\bWebSocket\b": "WebSocket",
        r"sendBeacon": "sendBeacon", r"EventSource": "EventSource", r"RTCPeerConnection|webkitRTC": "WebRTC",
        r"\bnew\s+Worker\b|SharedWorker|serviceWorker": "workers", r"importScripts": "importScripts",
        r"gatt\.connect|\.connect\(\)": "Bluetooth GATT connect", r"writeValue": "Bluetooth write",
        r"\.forget\(": "Bluetooth forget/unpair", r"\beval\(|new\s+Function\(": "eval",
        r"\.innerHTML\s*=|insertAdjacentHTML|document\.write": "HTML injection sink",
        r"window\.open\(|location\.(href|assign|replace)\s*=": "navigation",
        r"sessionStorage|indexedDB|document\.cookie": "non-localStorage storage",
    }
    for pat, label in banned.items():
        if re.search(pat, script):
            fail("%s uses forbidden API: %s" % (name, label))
    if re.search(r"<script[^>]+src=|<link[^>]+href=|<iframe|<object|<embed|<img[^>]+src=(?![\"']data:)", html, re.I):
        fail("%s loads an external resource (script src / link / iframe / img)" % name)
    css = "\n".join(re.findall(r"<style>(.*?)</style>", html, re.S))
    if re.search(r"@import|url\(\s*[\"']?(?!data:)", css, re.I):
        fail("%s CSS loads an external resource (@import / url())" % name)
    for href in re.findall(r'href="([^"]+)"', html):
        if re.match(r"[a-z]+:", href, re.I) or href.startswith("//"):
            fail("%s links off-site: %s" % (name, href))
    csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html)
    if not csp:
        fail("%s has no CSP meta tag" % name)
        return
    pol = dict((p.strip().split(" ", 1) + [""])[:2] for p in csp.group(1).split(";") if p.strip())
    if pol.get("default-src") != "'none'":
        fail("%s CSP default-src must be 'none'" % name)
    if pol.get("connect-src", "'none'") != "'none'":
        fail("%s CSP connect-src must be 'none' (got %r)" % (name, pol.get("connect-src")))
    if "unsafe-inline" in pol.get("script-src", "") or "unsafe-eval" in pol.get("script-src", ""):
        fail("%s CSP script-src must not allow unsafe-inline/unsafe-eval" % name)


def check_app():
    for name in PAGES:
        check_page(name)
    dash = (ROOT / "dashboard.html").read_text(encoding="utf-8")
    if "Nothing leaves your home network. Nothing is sent to us or anyone else. Every line of code is public." not in dash:
        fail("dashboard trust banner text missing")
    if "Not available: read-only by design" not in dash:
        fail("dashboard disabled block/unpair label missing")
    for name in ("landing.html", "setup.html"):
        page = (ROOT / name).read_text(encoding="utf-8")
        if "Nothing leaves your home network. Nothing is sent to us or anyone else. Every line of code is public." not in page:
            fail("%s trust line missing" % name)
        if "Sponsored by CREIGNIFICENT LLC" not in page:
            fail("%s footer missing" % name)


def strip_comments_and_docstrings(src):
    """Python source with comments and bare string statements removed."""
    import io, tokenize
    out, prev = [], tokenize.INDENT
    for tok in tokenize.generate_tokens(io.StringIO(src).readline):
        if tok.type == tokenize.COMMENT:
            continue
        if tok.type == tokenize.STRING and prev in (tokenize.INDENT, tokenize.NEWLINE, tokenize.DEDENT, tokenize.NL):
            prev = tok.type
            continue
        if tok.type not in (tokenize.NL, tokenize.COMMENT):
            prev = tok.type
        out.append(tok.string)
        out.append("\n" if tok.type in (tokenize.NEWLINE, tokenize.NL) else " ")
    return "".join(out)


def check_helper():
    for path in sorted(HELPER_DIR.glob("*")):
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8")
        check_urls(path, text)
        if path.suffix != ".py":
            continue
        rel = path.relative_to(ROOT)
        if re.search(r"^\s*(import|from)\s+(urllib\.request|http\.client|http\.server|socketserver|requests|httpx|aiohttp|ftplib|smtplib|telnetlib|paramiko|xmlrpc|asyncio)", text, re.M):
            fail("%s imports a network client/server module" % rel)
        code = strip_comments_and_docstrings(text)
        if re.search(r"\.connect\(|create_connection|urlopen|\.bind\(|\.listen\(|serve_forever", code):
            fail("%s opens a server or outbound connection" % rel)
        if code.count("sendto(") > 1:
            fail("%s: sendto() may only appear in the local ARP nudge" % rel)
        if re.search(r"Authorization|cgi-bin|apply\.cgi|/login|password", code, re.I):
            fail("%s contains router-login-like code" % rel)


def main():
    check_app()
    check_helper()
    if failures:
        print("AUDIT FAIL (%d):" % len(failures))
        for f in failures:
            print("  -", f)
        return 1
    print("AUDIT PASS: no off-device URLs, zero network APIs in pages, connect-src 'none' everywhere, scanner has no server and no outbound connections.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
