#!/usr/bin/env python3
"""Build a frozen static copy of petrolprice.xyz for GitHub Pages.

Usage: freeze.py <repo_dir> <out_dir>
"""
import concurrent.futures as cf
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request

REPO, OUT = sys.argv[1], sys.argv[2]
UA = "petrolprice-sre-probe/freeze"
MAIN = "https://petrolprice.xyz"
APP = "https://app.petrolprice.xyz"

EXCLUDE_TOP = {"api", "scripts", "node_modules", ".agents", ".claude", ".cursor",
               ".github", ".vercel", "partials", "investors"}
EXCLUDE_FILES = {"vercel.json", ".vercelignore", "package.json", "package-lock.json",
                 "local-dev-server.mjs", "refresh-log.txt", "skills-lock.json",
                 ".gitignore"}


def get(url, referer=MAIN + "/"):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": referer})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def frozen_name(key):
    # Must match assets/frozen-api.js
    return re.sub(r"[^A-Za-z0-9._-]", "_", key) + ".json"


# 1. tracked files from HEAD
if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(OUT)
files = subprocess.check_output(["git", "-C", REPO, "ls-files"], text=True).splitlines()
copied = 0
for f in files:
    top = f.split("/")[0]
    if top in EXCLUDE_TOP or f in EXCLUDE_FILES:
        continue
    if "/" not in f and f.endswith(".md") and f not in ("README.md",):
        continue
    src = os.path.join(REPO, f)
    if not os.path.isfile(src):
        continue
    dst = os.path.join(OUT, f)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy2(src, dst)
    copied += 1
print("copied", copied, "files")

# 2. replace each HTML page with what production serves right now
def live_url(rel):
    if rel == "landing/index.html":
        return MAIN + "/"
    if rel == "home/index.html":
        return APP + "/"
    if rel == "app.html":
        return APP + "/petrol"
    if rel == "404.html":
        return None
    if rel.endswith("/index.html"):
        return MAIN + "/" + rel[: -len("index.html")]
    return None

htmls = [os.path.relpath(os.path.join(d, n), OUT) for d, _, ns in os.walk(OUT) for n in ns if n.endswith(".html")]
def refresh(rel):
    u = live_url(rel)
    if not u:
        return rel, "skip"
    st, body = get(u)
    if st == 200 and body.lstrip()[:15].lower().startswith((b"<!doctype", b"<html")):
        open(os.path.join(OUT, rel), "wb").write(body)
        return rel, "live"
    return rel, f"kept ({st})"
with cf.ThreadPoolExecutor(12) as ex:
    res = list(ex.map(refresh, htmls))
kept = [r for r in res if r[1].startswith("kept")]
print("html pages:", len(res), "refreshed:", sum(1 for r in res if r[1] == "live"), "kept repo copy:", kept)

# 3. routes: / = landing, app routes = app shell
shutil.copy2(os.path.join(OUT, "landing/index.html"), os.path.join(OUT, "index.html"))
for route in ("petrol", "garage", "settings", "time-machine", "app", "dashboard"):
    os.makedirs(os.path.join(OUT, route), exist_ok=True)
    shutil.copy2(os.path.join(OUT, "app.html"), os.path.join(OUT, route, "index.html"))

# 4. API snapshot
api = {}
def snap(key):
    st, body = get(MAIN + "/api/" + key)
    if st == 200:
        try:
            json.loads(body)
        except Exception:
            return key, f"not json ({st})"
        api[key] = body
        return key, "ok"
    return key, f"HTTP {st}"

keys = ["home-bundle", "home-bundle?tier=summary", "v1/prices", "v1/brent", "overview?part=movers",
        "electricity-bundle", "water-bundle", "jetfuel-bundle", "gas-bundle", "intelligence-bundle",
        "my-fuel", "auth/config"]
with cf.ThreadPoolExecutor(6) as ex:
    first = list(ex.map(snap, keys))
print([r for r in first if r[1] != "ok"])

hb = json.loads(api["home-bundle"])
tabs = list(hb.get("sheets", {}).keys())
prices = json.loads(api["v1/prices"])
iso = set()
def walk(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ("iso2", "country_code", "code") and isinstance(v, str) and len(v) == 2:
                iso.add(v.upper())
            walk(v)
    elif isinstance(o, list):
        for v in o:
            walk(v)
walk(prices)
for f in os.listdir(os.path.join(REPO, "fuel-prices")):
    pass
more = ["sheet?sheet=" + urllib.parse.quote(t, safe="") for t in tabs]
more += ["overview?country=" + c for c in sorted(iso)]
with cf.ThreadPoolExecutor(12) as ex:
    second = list(ex.map(snap, more))
bad = [r for r in second if r[1] != "ok"]
print("sheets:", len(tabs), "countries:", len(iso), "failed:", len(bad), bad[:10])

api["dashboard-bundle"] = api["home-bundle"]
os.makedirs(os.path.join(OUT, "frozen-api"), exist_ok=True)
for key, body in api.items():
    open(os.path.join(OUT, "frozen-api", frozen_name(key)), "wb").write(body)
json.dump(sorted(api.keys()), open(os.path.join(OUT, "frozen-api", "index.json"), "w"))
print("api files:", len(api))
