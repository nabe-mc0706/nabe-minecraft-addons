#!/usr/bin/env python3
"""
addons/ に入っているアドオンから、
  1. ダウンロード用の .mcaddon ファイル
  2. 配布サイト（Google検索に出るページ）
を _site/ フォルダに自動で作るスクリプト。

GitHub Actions が push のたびに自動で実行するので、普段は触らなくてOK。
手元で確認したいとき:
    python3 scripts/build.py
    python3 -m http.server -d _site 8000   # → http://localhost:8000
"""
from __future__ import annotations

import base64
import datetime as dt
import html
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ADDONS_DIR = ROOT / "addons"
SITE_SRC = ROOT / "site"
OUT = ROOT / "_site"
CONFIG_PATH = ROOT / "site.config.json"

# zip に入れないファイル
IGNORE_NAMES = {".DS_Store", "Thumbs.db", "desktop.ini", "addon.json", "README.md"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}

# pack_icon.png が無いパックに自動で入れる、なべアイコン（128x128 PNG）
DEFAULT_ICON_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACWElEQVR4Xu3dIVLDUBRAUcpUYTA1"
    "7KCmBtMdYEDUYGowYGKwWQIWRA01mOquAE0MhkXUdA8wwwL+E2/+fMK9xwJJk955Mz8k7aR/X3+f"
    "COsUe+T6ZQBwBgBnAHAGAGcAcAYANx378feXm+IhPH12qUOsvf3WnABwBgBnAHAGAGcAcAYAZwBw"
    "f/46QO11+Ni3n+UEgDMAOAOAMwA4A4AzADgDgJuM/bkA+jo+ywkAZwBwBgBnAHAGAGcAcAYAV/06"
    "wL77gp/inNVmkdtAwAkAZwBwBgBnAHAGAGcAcAYAl34uIFrnP29e4ae47LF7aHp+nABwBgBnAHAG"
    "AGcAcAYAZwBw4f0A0Tp/fXcPP4Vt7d62xRcQ3U/gBIAzADgDgDMAOAOAMwA4A4CbzOeL4vcGzmYX"
    "xVN0PB6KP//oz6ue4uO+vPnZquruq+//ZnuWOv/R++cEgDMAOAOAMwA4A4AzADgDgEs/FxB5OdxG"
    "v5KzDP68fJkir/L+r67LLzG6HyDiBIAzADgDgDMAOAOAMwA4A4CbRveNR/Zd7YU2W7TOz75/TgA4"
    "A4AzADgDgDMAOAOAMwC46vcDRJbL6B/qZcMwRLtQgRMAzgDgDADOAOAMAM4A4AwArvl1ANfxbTkB"
    "4AwAzgDgDADOAOAMAM4A4AwAzgDgDADOAOAMAM4A4AwAzgDgwu8NzPJ7B8tqP/8fcQLAGQCcAcAZ"
    "AJwBwBkAnAHAVb8OEImuE/x32c/5y3ICwBkAnAHAGQCcAcAZAJwBwDX/fIDW62A6JwCcAcAZAJwB"
    "wBkAnAHAGQDcD16yXQR/GYdsAAAAAElFTkSuQmCC"
)

errors: list[str] = []


# ---------- 小さな道具 ----------
def esc(s) -> str:
    return html.escape(str(s), quote=True)


def load_json(path: Path) -> dict:
    """Minecraft の json はコメント(//)が入っていることがあるので取り除いて読む"""
    text = path.read_text(encoding="utf-8-sig")
    text = re.sub(r"^\s*//.*$", "", text, flags=re.M)
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return json.loads(text)


def version_str(v) -> str:
    if isinstance(v, list):
        return ".".join(str(x) for x in v)
    return str(v or "1.0.0")


def last_updated(path: Path) -> str:
    """git の最終更新日（取れなければ今日）"""
    try:
        out = subprocess.run(
            ["git", "log", "-1", "--format=%cs", "--", str(path)],
            cwd=ROOT, capture_output=True, text=True, timeout=10,
        ).stdout.strip()
        if out:
            return out
    except Exception:
        pass
    return dt.date.today().isoformat()


def site_base_url(config: dict) -> str:
    url = (config.get("site_url") or "").strip()
    if url:
        return url.rstrip("/") + "/"
    repo = os.environ.get("GITHUB_REPOSITORY", "")  # 例: nabe/nabe-minecraft-addons
    if "/" in repo:
        owner, name = repo.split("/", 1)
        if name.lower() == f"{owner.lower()}.github.io":
            return f"https://{owner.lower()}.github.io/"
        return f"https://{owner.lower()}.github.io/{name}/"
    return "/"


# ---------- アドオンを読む ----------
def find_packs(addon_dir: Path) -> list[dict]:
    packs = []
    for manifest in sorted(addon_dir.rglob("manifest.json")):
        pack_dir = manifest.parent
        try:
            m = load_json(manifest)
        except Exception as e:
            errors.append(f"[{addon_dir.name}] {manifest.relative_to(ROOT)} が読めない: {e}")
            continue
        header = m.get("header", {})
        modules = m.get("modules", [])
        mtype = modules[0].get("type", "?") if modules else "?"
        packs.append({
            "dir": pack_dir,
            "manifest": m,
            "uuid": header.get("uuid"),
            "module_uuids": [mod.get("uuid") for mod in modules],
            "type": mtype,
            "name": header.get("name", pack_dir.name),
            "description": header.get("description", ""),
            "version": version_str(header.get("version")),
            "min_engine": version_str(header.get("min_engine_version", "")),
        })
    return packs


def read_addon(addon_dir: Path) -> dict | None:
    packs = find_packs(addon_dir)
    if not packs:
        errors.append(f"[{addon_dir.name}] manifest.json が1つも見つからない（BP/RP フォルダごと入れてね）")
        return None

    info = {}
    if (addon_dir / "addon.json").exists():
        try:
            info = load_json(addon_dir / "addon.json")
        except Exception as e:
            errors.append(f"[{addon_dir.name}] addon.json の書き方が間違ってるかも: {e}")

    main = next((p for p in packs if p["type"] in ("data", "script")), packs[0])

    # アイコン: addon.json の icon → BP の pack_icon → どれかの pack_icon
    icon = None
    if info.get("icon") and (addon_dir / info["icon"]).exists():
        icon = addon_dir / info["icon"]
    else:
        for p in [main] + packs:
            if (p["dir"] / "pack_icon.png").exists():
                icon = p["dir"] / "pack_icon.png"
                break

    # スクショ: images/ フォルダの画像
    images = []
    img_dir = addon_dir / "images"
    if img_dir.is_dir():
        images = sorted(f for f in img_dir.iterdir() if f.suffix.lower() in IMAGE_EXTS)

    min_engine = main["min_engine"]
    return {
        "id": addon_dir.name,
        "dir": addon_dir,
        "name": info.get("name") or main["name"],
        "description": info.get("description") or main["description"],
        "version": str(info.get("version") or main["version"]),
        "minecraft": info.get("minecraft") or (f"{min_engine} 以上" if min_engine else ""),
        "tags": info.get("tags", []),
        "usage": info.get("usage", []),
        "notes": info.get("notes", []),
        "experimental": bool(info.get("experimental", False)),
        "packs": packs,
        "icon": icon,
        "images": images,
        "updated": last_updated(addon_dir),
    }


def check_uuids(addons: list[dict]) -> None:
    """UUID のかぶりはマイクラで読み込めない原因 No.1 なのでチェック"""
    seen: dict[str, str] = {}
    for a in addons:
        for p in a["packs"]:
            label = f"{a['id']}/{p['dir'].name}"
            for u in [p["uuid"], *p["module_uuids"]]:
                if not u:
                    errors.append(f"[{label}] manifest.json に uuid が無いところがある")
                    continue
                key = u.lower()
                if key in seen and seen[key] != label:
                    errors.append(
                        f"[{label}] UUID {u} が {seen[key]} とかぶってる！"
                        " → `python3 scripts/new_uuid.py` で新しいのを作って差し替えてね"
                    )
                seen.setdefault(key, label)


# ---------- .mcaddon を作る ----------
def build_mcaddon(addon: dict, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for p in addon["packs"]:
            base = p["dir"]
            arc_root = f"{addon['id']}_{base.name}" if base != addon["dir"] else addon["id"]
            for f in sorted(base.rglob("*")):
                if f.is_dir() or f.name in IGNORE_NAMES or f.name.startswith("."):
                    continue
                z.write(f, f"{arc_root}/{f.relative_to(base).as_posix()}")
            if not (base / "pack_icon.png").exists():
                z.writestr(f"{arc_root}/pack_icon.png", base64.b64decode(DEFAULT_ICON_B64))
    return dest.stat().st_size


def human_size(n: int) -> str:
    return f"{n / 1024:.0f} KB" if n < 1024 * 1024 else f"{n / 1024 / 1024:.1f} MB"


# ---------- サイトを作る ----------
def render(template: str, **values) -> str:
    def repl(m):
        return str(values.get(m.group(1), ""))
    return re.sub(r"\{\{(\w+)\}\}", repl, template)


def pack_label(t: str) -> str:
    return {"data": "ビヘイビアパック", "script": "ビヘイビアパック", "resources": "リソースパック",
            "skin_pack": "スキンパック", "world_template": "ワールドテンプレート"}.get(t, t)


def build_site(config: dict, addons: list[dict]) -> None:
    base_url = site_base_url(config)
    layout = (SITE_SRC / "layout.html").read_text(encoding="utf-8")
    site_name = config.get("site_name", "なべのマイクラアドオン")
    author = config.get("author", "なべ")

    for f in SITE_SRC.iterdir():
        if f.name != "layout.html" and f.is_file():
            shutil.copy2(f, OUT / f.name)

    def page(path: str, title: str, description: str, body: str, depth: int, jsonld: dict) -> None:
        root = "../" * depth
        out = render(
            layout,
            TITLE=esc(title), DESCRIPTION=esc(description), SITE_NAME=esc(site_name),
            AUTHOR=esc(author), KEYWORDS=esc(", ".join(config.get("keywords", []))),
            CANONICAL=esc(base_url + path if base_url != "/" else "/" + path),
            ROOT=root, BODY=body, YEAR=dt.date.today().year,
            JSONLD=json.dumps(jsonld, ensure_ascii=False).replace("</", "<\\/"),
            GSC=(f'<meta name="google-site-verification" content="{esc(config["google_site_verification"])}">'
                 if config.get("google_site_verification") else ""),
        )
        target = OUT / path / "index.html" if path else OUT / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")

    # --- アドオンごとのページ ---
    cards = []
    for a in addons:
        aid = a["id"]
        dl = f"downloads/{aid}.mcaddon"
        size = human_size(a["size"])
        icon_out = OUT / "addons" / aid / "icon.png"
        icon_out.parent.mkdir(parents=True, exist_ok=True)
        if a["icon"]:
            shutil.copy2(a["icon"], icon_out)
        else:
            icon_out.write_bytes(base64.b64decode(DEFAULT_ICON_B64))
        icon_html = f'<img class="icon" src="{{R}}addons/{esc(aid)}/icon.png" alt="{esc(a["name"])} のアイコン" width="96" height="96">'

        shots = []
        for i, img in enumerate(a["images"]):
            name = f"shot{i + 1}{img.suffix.lower()}"
            shutil.copy2(img, OUT / "addons" / aid / name)
            shots.append(f'<img src="{name}" alt="{esc(a["name"])} のスクリーンショット{i + 1}" loading="lazy">')

        tags = "".join(f'<span class="tag">{esc(t)}</span>' for t in a["tags"])
        exp = '<span class="tag tag-warn">実験的機能ON が必要</span>' if a["experimental"] else ""

        cards.append(f"""
<article class="card">
  {icon_html.replace("{R}", "")}
  <div class="card-body">
    <h2><a href="addons/{esc(aid)}/">{esc(a["name"])}</a></h2>
    <p>{esc(a["description"])}</p>
    <div class="tags">{tags}{exp}</div>
    <div class="meta">v{esc(a["version"])} ・ 更新 {esc(a["updated"])}</div>
  </div>
  <a class="btn" href="{dl}" download>ダウンロード</a>
</article>""")

        usage = "".join(f"<li>{esc(u)}</li>" for u in a["usage"])
        notes = "".join(f"<li>{esc(n)}</li>" for n in a["notes"])
        packs = "".join(f"<li>{esc(pack_label(p['type']))}：{esc(p['name'])}</li>" for p in a["packs"])
        body = f"""
<nav class="crumb"><a href="../../">{esc(site_name)}</a> › {esc(a["name"])}</nav>
<section class="detail">
  <div class="detail-head">
    {icon_html.replace("{R}", "../../")}
    <div>
      <h1>{esc(a["name"])}</h1>
      <p class="lead">{esc(a["description"])}</p>
      <div class="tags">{tags}{exp}</div>
    </div>
  </div>
  <a class="btn btn-big" href="../../{dl}" download>⬇ {esc(a["name"])} をダウンロード（{size}）</a>
  <table class="spec">
    <tr><th>バージョン</th><td>v{esc(a["version"])}</td></tr>
    <tr><th>対応バージョン</th><td>{esc(a["minecraft"] or "-")}</td></tr>
    <tr><th>最終更新</th><td>{esc(a["updated"])}</td></tr>
    <tr><th>中身</th><td><ul class="plain">{packs}</ul></td></tr>
  </table>
  {f'<h2>あそびかた</h2><ol>{usage}</ol>' if usage else ''}
  {f'<h2>ちゅうい</h2><ul>{notes}</ul>' if notes else ''}
  {f'<h2>スクリーンショット</h2><div class="shots">{"".join(shots)}</div>' if shots else ''}
  <p><a href="../../#how">▶ アドオンの入れ方はこちら</a></p>
</section>"""
        page(
            f"addons/{aid}/",
            f"{a['name']} | {site_name}（マイクラ統合版アドオン）",
            f"{a['description']} マインクラフト統合版（Bedrock）向けの無料アドオン。",
            body, 2,
            {
                "@context": "https://schema.org", "@type": "SoftwareApplication",
                "name": a["name"], "description": a["description"],
                "applicationCategory": "GameApplication", "operatingSystem": "Minecraft Bedrock Edition",
                "softwareVersion": a["version"], "dateModified": a["updated"],
                "author": {"@type": "Person", "name": author},
                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "JPY"},
                "downloadUrl": base_url + dl,
            },
        )

    # --- トップページ ---
    body = f"""
<header class="hero">
  <h1>{esc(site_name)}</h1>
  <p>{esc(config.get("description", ""))}</p>
</header>
<section class="list">
  {"".join(cards) if cards else '<p class="empty">まだアドオンはないよ。準備中！</p>'}
</section>
<section id="how" class="how">
  <h2>アドオンの入れ方</h2>
  <ol>
    <li><b>ダウンロード</b>ボタンを押して <code>.mcaddon</code> ファイルを保存</li>
    <li>保存したファイルを開く（タップ／ダブルクリック）と、マイクラが起動して自動で読み込まれる</li>
    <li>ワールドの<b>設定 → ビヘイビアパック / リソースパック</b>から有効にする</li>
    <li>「実験的機能ON が必要」と書いてあるアドオンは、ワールド設定の<b>実験</b>もONにしてね</li>
  </ol>
  <p class="small">対応：Windows・Android・iPhone/iPad など（Switch・PS・Xbox は自作アドオンを入れられないよ）</p>
  <p class="small">iPhone の場合：Safari でダウンロード →「ファイル」アプリで開く → Minecraft を選ぶ</p>
</section>"""
    page(
        "", f"{site_name} | マイクラ統合版の無料アドオン配布", config.get("description", ""), body, 0,
        {"@context": "https://schema.org", "@type": "WebSite", "name": site_name, "url": base_url,
         "author": {"@type": "Person", "name": author}},
    )

    # --- 検索エンジン用 ---
    if base_url.startswith("http"):
        urls = [base_url] + [f"{base_url}addons/{a['id']}/" for a in addons]
        sitemap = "\n".join(f"  <url><loc>{esc(u)}</loc></url>" for u in urls)
        (OUT / "sitemap.xml").write_text(
            f'<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{sitemap}\n</urlset>\n',
            encoding="utf-8",
        )
        (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {base_url}sitemap.xml\n", encoding="utf-8")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")

    # 機械向けの一覧（あとでアプリやBotから使える）
    (OUT / "addons.json").write_text(json.dumps([
        {"id": a["id"], "name": a["name"], "description": a["description"], "version": a["version"],
         "download": f"{base_url}downloads/{a['id']}.mcaddon", "updated": a["updated"]}
        for a in addons
    ], ensure_ascii=False, indent=2), encoding="utf-8")


# ---------- メイン ----------
def main() -> int:
    config = load_json(CONFIG_PATH) if CONFIG_PATH.exists() else {}
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()

    addon_dirs = sorted(
        d for d in ADDONS_DIR.iterdir()
        if d.is_dir() and not d.name.startswith(("_", "."))
    ) if ADDONS_DIR.exists() else []

    for d in addon_dirs:
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", d.name):
            errors.append(f"[{d.name}] フォルダ名は 半角小文字・数字・ハイフン だけにしてね（例: super-sword）")

    addons = [a for a in (read_addon(d) for d in addon_dirs) if a]
    check_uuids(addons)

    if errors:
        print("❌ 直してほしいところがあるよ:\n")
        for e in errors:
            print("  - " + e)
        return 1

    for a in addons:
        a["size"] = build_mcaddon(a, OUT / "downloads" / f"{a['id']}.mcaddon")
        print(f"✅ {a['id']}.mcaddon  ({human_size(a['size'])}, パック{len(a['packs'])}個)")

    # 新しい順に並べる
    addons.sort(key=lambda a: a["updated"], reverse=True)
    build_site(config, addons)
    print(f"\n🎉 完成！ {len(addons)}個のアドオン → {OUT.relative_to(ROOT)}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
