#!/usr/bin/env python3
"""Build ye's AltStore/SideStore source from 9 GitHub repos' latest IPA releases.
No GitHub API (rate limits): uses releases/latest redirect + expanded_assets.
Author-provided source JSON is reused where available (Cloudn/MiniWatts/LiveContainer).
Otherwise downloads the IPA and reads Info.plist for bundleID/version/build/minOS.
Writes source.json next to this script; prints CHANGED lines for cron notify.
"""
import json, os, plistlib, re, sys, urllib.request, zipfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ICONS = {'Erosion': 'https://raw.githubusercontent.com/Kianuni/Erosion-CN/HEAD/PreviewIcon.png', 'FlClash': 'https://raw.githubusercontent.com/WWW-MuYu-Love/FlClash/HEAD/assets/images/icon.png', 'HentaiPark': 'https://raw.githubusercontent.com/twobirdsfly/Hentai-Park/HEAD/assets/branding/app_icon.png', 'iosdm': 'https://raw.githubusercontent.com/amiamii1983/iosdm/HEAD/iosdm/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png', 'TiebaPure': 'https://raw.githubusercontent.com/infinityf4p/TiebaPure-iOS/HEAD/TiebaPure/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png', 'XMGO': 'https://raw.githubusercontent.com/juzinailao/XMGO/HEAD/ios/Runner/Assets.xcassets/AppIcon.appiconset/XMGO-1024.png'}
SOURCE_URL = "https://raw.githubusercontent.com/sulirourou/Script/main/AltStore/source.json"
UA = {"User-Agent": "Mozilla/5.0"}
if os.environ.get("GITHUB_TOKEN"):
    UA["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]

# repo, ipa asset regex, display name, subtitle, tint, author-json asset (optional)
APPS = [
    ("mengangs/Cloudn", r"Cloudn-.*\.ipa$", "Cloudn", "网盘分享与短视频高速解析下载", "B4532F", "altstore.json"),
    ("Kianuni/Erosion-CN", r"Erosion.*\.ipa$", "Erosion", "国行 Apple 智能、eSIM 与 MobileGestalt 工具箱", "5E5CE6", None),
    ("WWW-MuYu-Love/FlClash", r"FlClash-unsigned\.ipa$", "FlClash", "Clash 代理客户端（iOS 版）", "2E7CF6", None),
    ("twobirdsfly/Hentai-Park", r".*ios.*\.ipa$", "HentaiPark", "成人内容聚合客户端", "E5484D", None),
    ("amiamii1983/iosdm", r"iosdm-iPhone\.ipa$", "iosdm", "多线程断点续传下载器", "30A46C", None),
    ("123huaiyy/LiveContainer-Ultimate", r"LiveContainer-SideStore-.*-Ultimate-ThemeMod\.ipa$",
     "LiveContainer Ultimate-ThemeMod", "LiveContainer + SideStore + StikDebug", "8E4EC6", "ultimate-thememod.json"),
    ("ResistanceTo/MiniWatts", r"MiniWatts-unsigned\.ipa$", "MiniWatts", "充电功率、电池与温度传感器", "0086B3", "apps.json"),
    ("infinityf4p/TiebaPure-iOS", r"TiebaPure-.*\.ipa$", "TiebaPure", "非官方贴吧客户端", "3E63DD", None),
    ("juzinailao/XMGO", r"XMGO\.ipa$", "XMGO", "喜马拉雅第三方听书", "F76B15", None),
]

def fetch(url, binary=False):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
        return (data, r.geturl()) if binary else (data.decode("utf-8", "ignore"), r.geturl())

def latest_assets(repo):
    _, final = fetch(f"https://github.com/{repo}/releases/latest")
    tag = final.rstrip("/").split("/")[-1]
    html, _ = fetch(f"https://github.com/{repo}/releases/expanded_assets/{tag}")
    urls = ["https://github.com" + m for m in re.findall(r'href="(/[^"]+/releases/download/[^"]+)"', html)]
    page, _ = fetch(final)
    m = re.search(r'datetime="([^"]+)"', page)
    date = m.group(1) if m else datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return tag, urls, date

def inspect_ipa(url):
    path = os.path.join(HERE, "tmp.ipa")
    data, _ = fetch(url, binary=True)
    with open(path, "wb") as f:
        f.write(data)
    z = zipfile.ZipFile(path)
    info = [n for n in z.namelist() if re.match(r"Payload/[^/]+\.app/Info\.plist$", n)][0]
    p = plistlib.loads(z.read(info))
    os.remove(path)
    return {
        "bundleIdentifier": p["CFBundleIdentifier"],
        "version": str(p["CFBundleShortVersionString"]),
        "buildVersion": str(p.get("CFBundleVersion", "1")),
        "minOSVersion": str(p.get("MinimumOSVersion", "15.0")),
        "size": len(data),
    }

# author official source JSON (non-GitHub): name, source url, subtitle override
EXTERNAL = [
    ("iPak", "https://ipak.app/source.json", "免 JIT App Store 下载与降级"),
]

def build():
    apps = []
    for repo, pattern, name, subtitle, tint, author_json in APPS:
        tag, urls, date = latest_assets(repo)
        ipa = next((u for u in urls if re.search(pattern, u)), None)
        if not ipa:
            print(f"NO-IPA {repo} {tag}", file=sys.stderr)
            continue
        entry = None
        if author_json:
            aj = next((u for u in urls if u.endswith("/" + author_json)), None)
            if aj:
                try:
                    src = json.loads(fetch(aj)[0])
                    entry = src["apps"][0]
                    # keep only latest version, ensure downloadURL matches chosen IPA
                    entry["versions"] = [v for v in entry["versions"] if v.get("downloadURL") == ipa] or entry["versions"][:1]
                except Exception as e:
                    print(f"author-json fail {repo}: {e}", file=sys.stderr)
                    entry = None
        if entry is None:
            meta = inspect_ipa(ipa)
            entry = {
                "name": name,
                "bundleIdentifier": meta.pop("bundleIdentifier"),
                "developerName": repo.split("/")[0],
                "subtitle": subtitle,
                "localizedDescription": subtitle,
                "iconURL": ICONS[name.split()[0]],
                "tintColor": tint,
                "versions": [{
                    "version": meta["version"],
                    "buildVersion": meta["buildVersion"],
                    "date": date,
                    "localizedDescription": f"Release notes: https://github.com/{repo}/releases/tag/{tag}",
                    "downloadURL": ipa,
                    "size": meta["size"],
                    "minOSVersion": meta["minOSVersion"],
                }],
            }
        entry["name"] = name
        entry.setdefault("subtitle", subtitle)
        apps.append(entry)
        print(f"{name} {entry['versions'][0]['version']} ({tag})")
    for name, url, subtitle in EXTERNAL:
        try:
            src = json.loads(fetch(url)[0])
            entry = src["apps"][0]
            entry["versions"] = entry["versions"][:1]
            entry["name"] = name
            entry["subtitle"] = subtitle
            if entry.get("tintColor", "").startswith("#"):
                entry["tintColor"] = entry["tintColor"][1:]
            apps.append(entry)
            print(f"{name} {entry['versions'][0]['version']} (author source)")
        except Exception as e:
            print(f"external fail {name}: {e}", file=sys.stderr)
    if len(apps) < len(APPS) + len(EXTERNAL):
        print(f"ABORT only {len(apps)} apps, keep old source.json", file=sys.stderr)
        sys.exit(1)
    # pinyin order: names are English, alphabetical == pinyin order
    apps.sort(key=lambda a: a["name"].lower())
    source = {
        "name": "sulirourou",
        "identifier": "com.sulirourou.source",
        "subtitle": "App · 每日自动更新",
        "description": "常用的侧载 App 合集，自动抓取各作者最新版 IPA。",
        "iconURL": "https://github.com/sulirourou.png",
        "website": "https://github.com/sulirourou/Script",
        "tintColor": "2E7CF6",
        "sourceURL": SOURCE_URL,
        "apps": apps,
        "news": [],
    }
    out = os.path.join(HERE, "source.json")
    old = None
    if os.path.exists(out):
        try:
            old = {a["name"]: a["versions"][0]["version"] for a in json.load(open(out))["apps"]}
        except Exception:
            pass
    with open(out, "w") as f:
        json.dump(source, f, ensure_ascii=False, indent=2)
    if old:
        for a in apps:
            v = a["versions"][0]["version"]
            if old.get(a["name"]) != v:
                print(f"CHANGED {a['name']} {old.get(a['name'])} -> {v}")
    return source

if __name__ == "__main__":
    build()
