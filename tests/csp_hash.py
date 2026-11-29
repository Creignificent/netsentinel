#!/usr/bin/env python3
"""Check (or --write) that every page's CSP script-src allows exactly its one
inline <script> by sha256 hash. Pages with no script must use script-src 'none'
(or omit it under default-src 'none'). Standard library only."""
import base64, hashlib, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ["index.html", "landing.html", "setup.html", "dashboard.html"]


def digest(script):
    return base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()


def main():
    write, bad = "--write" in sys.argv, 0
    for name in PAGES:
        path = ROOT / name
        html = path.read_text(encoding="utf-8")
        scripts = re.findall(r"<script>(.*?)</script>", html, re.S)
        if len(scripts) > 1:
            print("FAIL %s: more than one inline script" % name); bad += 1; continue
        if not scripts:
            m = re.search(r"script-src ([^;\"]+)", html)
            ok = (m is None and "default-src 'none'" in html) or (m and m.group(1).strip() == "'none'")
            print(("PASS" if ok else "FAIL") + " %s: no scripts, script-src blocked" % name); bad += 0 if ok else 1
            continue
        d = digest(scripts[0])
        if write:
            html = re.sub(r"script-src 'sha256-[^']+'", "script-src 'sha256-%s'" % d, html)
            path.write_text(html, encoding="utf-8")
        cur = re.search(r"script-src 'sha256-([^']+)'", html)
        ok = cur and cur.group(1) == d
        print(("PASS" if ok else "FAIL") + " %s: script-src sha256-%s" % (name, d)); bad += 0 if ok else 1
    if bad:
        print("Stale CSP hash. Run: python3 tests/csp_hash.py --write")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
