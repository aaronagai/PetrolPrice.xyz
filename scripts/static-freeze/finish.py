#!/usr/bin/env python3
"""Second pass over the frozen site: sheets from bundle, shim injection, URL rewrites.

Usage: finish.py <out_dir> <shim_path>
"""
import json
import os
import re
import shutil
import sys
import urllib.parse

OUT, SHIM = sys.argv[1], sys.argv[2]
FROZEN = os.path.join(OUT, "frozen-api")


def frozen_name(key):
    return re.sub(r"[^A-Za-z0-9._-]", "_", key) + ".json"


# per-tab sheet CSVs from the home bundle (same payloads the /api/sheet proxy served)
hb = json.load(open(os.path.join(FROZEN, "home-bundle.json")))
n = 0
for tab, csv in hb["sheets"].items():
    if not isinstance(csv, str):
        continue
    for enc in {urllib.parse.quote(tab, safe=""), urllib.parse.quote(tab, safe="").replace("%20", "+")}:
        open(os.path.join(FROZEN, frozen_name("sheet?sheet=" + enc)), "w").write(csv)
    n += 1
print("sheet files:", n)

shutil.copy2(SHIM, os.path.join(OUT, "assets", "frozen-api.js"))
TAG = '<script src="/assets/frozen-api.js"></script>'

html_n = rewrite_n = 0
for d, _, names in os.walk(OUT):
    if d.startswith(FROZEN):
        continue
    for name in names:
        if not name.endswith((".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".xml", ".txt")):
            continue
        p = os.path.join(d, name)
        try:
            s = open(p, encoding="utf-8").read()
        except UnicodeDecodeError:
            continue
        o = s
        s = s.replace("https://app.staging.petrolprice.xyz", "https://petrolprice.xyz")
        s = s.replace("https://staging.petrolprice.xyz", "https://petrolprice.xyz")
        s = s.replace("https://app.petrolprice.xyz/\"", "https://petrolprice.xyz/home/\"")
        s = s.replace("https://app.petrolprice.xyz/'", "https://petrolprice.xyz/home/'")
        s = s.replace("https://app.petrolprice.xyz\"", "https://petrolprice.xyz/home/\"")
        s = s.replace("https://app.petrolprice.xyz", "https://petrolprice.xyz")
        if name.endswith(".html") and "frozen-api.js" not in s:
            m = re.search(r"<head[^>]*>", s, re.I)
            if m:
                s = s[: m.end()] + "\n" + TAG + s[m.end():]
                html_n += 1
        if s != o:
            open(p, "w", encoding="utf-8").write(s)
            rewrite_n += 1
print("shim injected:", html_n, "files rewritten:", rewrite_n)

open(os.path.join(OUT, "CNAME"), "w").write("petrolprice.xyz\n")
open(os.path.join(OUT, ".nojekyll"), "w").write("")

# pass 2: absolute asset paths, preload links -> frozen files, drop Vercel analytics
def fix_html(s):
    s = re.sub(r'((?:src|href)=["\'])(assets/|frozen-api/)', r'\1/\2', s)
    s = re.sub(r'href="/api/([^"]+)"', lambda m: 'href="/frozen-api/' + frozen_name(m.group(1).replace("&amp;", "&")) + '"', s)
    s = s.replace("'/_vercel/insights/script.js', '/_vercel/speed-insights/script.js', ", "")
    s = re.sub(r'<script[^>]*/_vercel/[^>]*>\s*</script>\s*', "", s)
    s = re.sub(r'<script>\s*window\.va\s*=[^<]*</script>\s*', "", s)
    s = re.sub(r'<script>\s*window\.si\s*=[^<]*</script>\s*', "", s)
    return s
fixed = 0
for d, _, names in os.walk(OUT):
    for name in names:
        if name.endswith(".html"):
            p = os.path.join(d, name)
            s = open(p, encoding="utf-8").read()
            t = fix_html(s)
            if t != s:
                open(p, "w", encoding="utf-8").write(t); fixed += 1
print("html fixed (paths/preload/analytics):", fixed)

# old Vercel redirects -> static redirect stubs
REDIRECTS = {
    "brand": "/", "mediakit": "/", "media-kit": "/", "landingtest": "/", "investors": "/blog/",
    "dashboard": "/petrol/", "ev": "/electricity/", "api": "/mcp/",
    "fuel-prices/cote-divoire": "/fuel-prices/ivory-coast/", "fuel-prices/cote-d-ivoire": "/fuel-prices/ivory-coast/",
    "fuel-log": "/home/", "me": "/home/",
}
STUB = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Redirecting…</title>'
        '<link rel="canonical" href="https://petrolprice.xyz{t}"><meta name="robots" content="noindex">'
        '<meta http-equiv="refresh" content="0; url={t}"><script>location.replace("{t}"+location.search+location.hash)</script>'
        '</head><body><a href="{t}">Continue</a></body></html>')
made = 0
for src, t in REDIRECTS.items():
    d = os.path.join(OUT, src)
    if os.path.exists(os.path.join(d, "index.html")) and src != "dashboard":
        continue
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "index.html"), "w").write(STUB.format(t=t)); made += 1
for name in ("about", "careers", "faq", "privacy", "terms", "home", "app", "dashboard"):
    p = os.path.join(OUT, name + ".html")
    if not os.path.exists(p):
        t = {"home": "/home/", "app": "/petrol/", "dashboard": "/petrol/"}.get(name, "/" + name + "/")
        open(p, "w").write(STUB.format(t=t)); made += 1
print("redirect stubs:", made)
