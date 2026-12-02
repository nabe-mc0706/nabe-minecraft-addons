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
from io import BytesIO
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from urllib.parse import quote

from install_guide import DOWNLOAD_NAME
from audience import page_layout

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
def unpack_release(release: Path, source_dir: Path) -> None:
    """Open the supplied packs for validation and the browser's source viewer."""
    with zipfile.ZipFile(release) as outer:
        folders = set()
        for member in outer.infolist():
            if member.is_dir() or not member.filename.endswith(".mcpack"):
                continue
            with zipfile.ZipFile(BytesIO(outer.read(member))) as pack:
                manifest = json.loads(pack.read("manifest.json").decode("utf-8-sig"))
                types = {module["type"] for module in manifest["modules"]}
                folder = "BP" if types & {"data", "script"} else "RP" if "resources" in types else None
                if folder is None or folder in folders:
                    raise ValueError("ビヘイビアパックとリソースパックの構成を確認してください")
                folders.add(folder)
                paths = set()
                for entry in pack.infolist():
                    name = PurePosixPath(entry.filename)
                    if entry.is_dir():
                        continue
                    if name.is_absolute() or ".." in name.parts or "\\" in entry.filename or name in paths:
                        raise ValueError(f"パック内のファイル名が無効です: {entry.filename}")
                    paths.add(name)
                    dest = source_dir / folder / name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(pack.read(entry))
        if folders != {"BP", "RP"}:
            raise ValueError("配布ファイルには両方のパックが必要です")


def find_packs(addon_dir: Path) -> list[dict]:
    packs = []
    for manifest in sorted(addon_dir.rglob("manifest.json")):
        pack_dir = manifest.parent
        try:
            m = load_json(manifest)
        except Exception as e:
            errors.append(f"[{addon_dir.name}] {manifest.relative_to(addon_dir)} が読めない: {e}")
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


def read_addon(addon_dir: Path, unpacked: Path) -> dict | None:
    info = {}
    info_path = addon_dir / "addon.json"
    if info_path.exists():
        try:
            info = load_json(info_path)
        except Exception as e:
            errors.append(f"[{addon_dir.name}] addon.json を読み込めません: {e}")
            return None
        if not isinstance(info, dict) or not isinstance(info.get("listed", True), bool):
            errors.append(f"[{addon_dir.name}] addon.json はオブジェクト形式で、listed は true または false で指定してください")
            return None
        if info.get("listed") is False:
            return None

    source_dir = addon_dir
    packs = find_packs(source_dir)
    if not packs and info.get("release"):
        source_dir = unpacked / addon_dir.name
        try:
            unpack_release(addon_dir / info["release"], source_dir)
        except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
            errors.append(f"[{addon_dir.name}] 配布ファイルを開けません: {error}")
            return None
        packs = find_packs(source_dir)
    if not packs:
        errors.append(f"[{addon_dir.name}] manifest.json が1つも見つからない（BP/RP フォルダごと入れてね）")
        return None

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
    download_name = info.get("download_name") or (DOWNLOAD_NAME if addon_dir.name == "stacked-frames" else f"{addon_dir.name}.mcaddon")
    if not isinstance(download_name, str) or not re.fullmatch(r'[^/?#\\]+\.mcaddon', download_name):
        errors.append(f"[{addon_dir.name}] 配布ファイル名は .mcaddon で終わる名前を指定してください")
        return None
    return {
        "id": addon_dir.name,
        "download_name": download_name,
        "dir": addon_dir,
        "source_dir": source_dir,
        "kids": info.get("kids", {}),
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
        "gallery": info.get("gallery", []),
        "hero": info.get("hero"),
        "release": info.get("release"),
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
    if addon["release"]:
        release = addon["dir"] / addon["release"]
        expected = {p["uuid"]: p["dir"] for p in addon["packs"]}
        with zipfile.ZipFile(release) as outer:
            for name in outer.namelist():
                with zipfile.ZipFile(BytesIO(outer.read(name))) as packed:
                    header = json.loads(packed.read("manifest.json"))["header"]
                    folder = expected.pop(header["uuid"])
                    files = {f.relative_to(folder).as_posix(): f for f in folder.rglob("*")
                             if f.is_file() and not any(part.startswith(".") for part in f.relative_to(folder).parts)}
                    if sorted(packed.namelist()) != sorted(files) or any(packed.read(n) != f.read_bytes() for n, f in files.items()):
                        raise ValueError(f"{name} の内容と公開用のソースが一致しません")
        if expected:
            raise ValueError("配布ファイルに必要なパックがありません")
        shutil.copyfile(release, dest)
        return dest.stat().st_size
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
    site_name = config.get("site_name", "なべのマイクラアドオン")
    author = config.get("author", "なべ")

    for f in SITE_SRC.iterdir():
        if f.name != "layout.html" and f.is_file():
            shutil.copy2(f, OUT / f.name)

    media = SITE_SRC / "guide-media"
    shutil.copytree(media, OUT / "guide-media", ignore=shutil.ignore_patterns("game-steps.json"))

    def page(route: str, title: str, description: str, body: str, jsonld: dict, kids: bool,
             social_image="addons/stacked-frames/images/hero.webp") -> None:
        layout = page_layout(kids, route)
        path = ("kids/" if kids else "") + route
        root = "../" * len(Path(route).parts)
        out = render(
            layout,
            TITLE=esc(title), DESCRIPTION=esc(description), SITE_NAME=esc(site_name),
            AUTHOR=esc(author), KEYWORDS=esc(", ".join(config.get("keywords", []))),
            CANONICAL=esc(base_url + path if base_url != "/" else "/" + path),
            ROOT=root, BODY=body, HEAD_EXTRA="",
            SOCIAL_IMAGE=esc(base_url + social_image), YEAR=dt.date.today().year,
            JSONLD=json.dumps(jsonld, ensure_ascii=False).replace("</", "<\\/"),
            GSC=(f'<meta name="google-site-verification" content="{esc(config["google_site_verification"])}">'
                 if config.get("google_site_verification") else ""),
        )
        target = OUT / path / "index.html" if path else OUT / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(out, encoding="utf-8")

    from showroom import CCTV, FRAME, addon_page, catalogue_card, front_page, edition_copy
    from install_guide import render_install
    from frame_guide import render_guide
    from cctv_guide import cctv_tech_title, render_cctv_install, render_cctv_tech
    from source_view import build_source
    camera_available = any(a["id"] == CCTV for a in addons)
    # --- アドオンごとのページ ---
    for a in addons:
        aid = a["id"]
        icon_out = OUT / "addons" / aid / "icon.png"
        icon_out.parent.mkdir(parents=True, exist_ok=True)
        if a["icon"]:
            shutil.copy2(a["icon"], icon_out)
        else:
            icon_out.write_bytes(base64.b64decode(DEFAULT_ICON_B64))
        asset_dir = icon_out.parent / "images"
        asset_dir.mkdir(exist_ok=True)
        for img in a["images"]:
            shutil.copy2(img, asset_dir / img.name)
    for kids in (False, True):
        edition_root = OUT / "kids" if kids else OUT
        edition_name = "なべのアドオンしゅう" if kids else site_name
        cards = []
        for addon in addons:
            a = edition_copy(addon, kids)
            aid = a["id"]
            detail = f"addons/{aid}/"
            cards.append(catalogue_card(a, kids))
            if aid == FRAME:
                title = "かんばんに とってが つく ひみつ" if kids else "看板に額縁を重ね、取っ手を作る仕組み"
                desc = ("しゃしんを じゅんばんに みながら、いしの とってが つく しくみを たどります。" if kids else
                        "看板に額縁を設置し、石を保存して45度ずつ回すまでを、実際のゲーム画面と配布版のコードで解説します。")
                page(detail + "tech/", f"{title} | {edition_name}", desc, render_guide(kids),
                     {"@context": "https://schema.org", "@type": "TechArticle", "headline": title}, kids)
            if aid == CCTV:
                cover = detail + a["hero"]
                title = cctv_tech_title(kids)
                desc = ("レバーの しらせで、カメラが うつる しくみを みます。" if kids else
                        "カメラの向きの保存からレッドストーン信号での再生まで、ゲームの画像と配布版のコードで説明します。")
                page(detail + "tech/", f"{title} | {edition_name}", desc, render_cctv_tech(a, kids),
                     {"@context": "https://schema.org", "@type": "TechArticle", "headline": title}, kids, cover)
                install_title = "ぼうはん カメラの いれかた" if kids else "防犯カメラのダウンロード手順"
                install_desc = ("カメラの パックを いれて、レバーで カメラを ためします。" if kids else
                                "Windows で防犯カメラを有効にし、受信機とレバーで映すまでを案内します。")
                page(detail + "install/", f"{install_title} | {edition_name}", install_desc, render_cctv_install(a, kids),
                     {"@context": "https://schema.org", "@type": "WebPage", "name": install_title}, kids, cover)
            if aid in (FRAME, CCTV):
                build_source(a, edition_root / detail / "source", kids=kids)
            page(detail, f"{a['name']} | {edition_name}", a["description"], addon_page(a, kids),
                 {"@context": "https://schema.org", "@type": "SoftwareApplication",
                  "name": addon["name"], "description": a["description"], "applicationCategory": "GameApplication",
                  "operatingSystem": "Minecraft Bedrock Edition", "softwareVersion": a["version"], "dateModified": a["updated"],
                  "author": {"@type": "Person", "name": author},
                  "offers": {"@type": "Offer", "price": "0", "priceCurrency": "JPY"},
                  "downloadUrl": base_url + "downloads/" + quote(a["download_name"])}, kids, detail + (a["hero"] or "icon.png"))

        install_title = "がくぶちの いれかた" if kids else "ダウンロード手順"
        install_desc = ("あかい わくと おなじ ばしょを おして、ワールドに がくぶちを いれます。" if kids else
                        "Windows で重ね置き額縁を導入する手順を、赤枠付きの写真と説明図で紹介します。")
        page("install/", f"{install_title} | {edition_name}", install_desc, render_install(media, kids, camera_available),
             {"@context": "https://schema.org", "@type": "WebPage", "name": install_title}, kids)
        home_desc = ("なべが つくった アドオンで あそべます。マイクラへの いれかたも、しゃしんで わかります。" if kids else
                     "なべが作ったマイクラ統合版のアドオンをダウンロードできます。遊び方や入れ方を写真で紹介しています。")
        page("", f"{edition_name} | {'マイクラで あそぼう' if kids else 'マイクラ統合版の無料アドオン配布'}",
             home_desc, front_page(addons, cards, site_name, kids),
             {"@context": "https://schema.org", "@type": "WebSite", "name": edition_name,
              "url": base_url + ("kids/" if kids else ""), "author": {"@type": "Person", "name": author}}, kids)

    # --- 検索エンジン用 ---
    if base_url.startswith("http"):
        urls = [base_url, base_url + "install/"] + [f"{base_url}addons/{a['id']}/" for a in addons]
        for a in addons:
            if a["id"] in (FRAME, CCTV):
                views = ("install", "tech", "source") if a["id"] == CCTV else ("tech", "source")
                urls.extend(f"{base_url}addons/{a['id']}/{view}/" for view in views)
        urls += [base_url + "kids/" + url.removeprefix(base_url) for url in urls]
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
         "download": base_url + "downloads/" + quote(a["download_name"]), "updated": a["updated"]}
        for a in addons
    ], ensure_ascii=False, indent=2), encoding="utf-8")


# ---------- メイン ----------
def main() -> int:
    config = load_json(CONFIG_PATH) if CONFIG_PATH.exists() else {}
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    with TemporaryDirectory(prefix="nabe-addon-packs-") as unpacked:
        return build_addons(config, Path(unpacked))


def build_addons(config: dict, unpacked: Path) -> int:

    addon_dirs = sorted(
        d for d in ADDONS_DIR.iterdir()
        if d.is_dir() and not d.name.startswith(("_", "."))
    ) if ADDONS_DIR.exists() else []

    for d in addon_dirs:
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", d.name):
            errors.append(f"[{d.name}] フォルダ名は 半角小文字・数字・ハイフン だけにしてね（例: super-sword）")

    addons = [a for a in (read_addon(d, unpacked) for d in addon_dirs) if a]
    check_uuids(addons)
    download_names = [addon["download_name"].casefold() for addon in addons]
    if len(download_names) != len(set(download_names)):
        errors.append("ダウンロード用のファイル名が重複しています")

    if errors:
        print("❌ 直してほしいところがあるよ:\n")
        for e in errors:
            print("  - " + e)
        return 1

    for a in addons:
        dest = OUT / "downloads" / a["download_name"]
        a["size"] = build_mcaddon(a, dest)
        legacy = dest.with_name(f"{a['id']}.mcaddon")
        if a["id"] == "stacked-frames" and legacy != dest:
            shutil.copyfile(dest, legacy)
        print(f"✅ {a['download_name']}  ({human_size(a['size'])}, パック{len(a['packs'])}個)")

    # 新しい順に並べる
    addons.sort(key=lambda a: (a["id"] == "stacked-frames", a["updated"]), reverse=True)
    build_site(config, addons)
    print(f"\n🎉 完成！ {len(addons)}個のアドオン → {OUT.relative_to(ROOT)}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
