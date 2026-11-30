"""Build a static, navigable copy of the files inside a distributed add-on."""
from __future__ import annotations

import datetime
import html
import json
import os
import re
import shutil
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
PACK_NAMES = {"BP": "ビヘイビアパック", "RP": "リソースパック"}
TYPES = {".js": "JavaScript", ".json": "JSON", ".mcfunction": "コマンド",
         ".mcstructure": "構造データ", ".png": "画像", ".tga": "画像データ"}
NOTES = {
    "BP/scripts/main.js": "額縁を置く、アイテムを入れる、回す、外す。プレイヤーの操作を受け取り、額縁の状態を更新します。",
    "BP/entities/frame.json": "額縁が覚えておく値と、アイテムをしまう場所を定義します。",
    "RP/entity/frame.entity.json": "額縁の状態と、画面に描く形やテクスチャを結び付けます。",
    "BP/scripts/migration.js": "ワールドにある額縁を引き継ぐための処理です。",
    "BP/scripts/scan_existing_frames.js": "ワールドの中から、すでに置かれた額縁を探します。",
    "BP/scripts/frame_item_variants.js": "アイテムの種類や色などの違いを扱います。",
    "BP/scripts/block_models.js": "ブロックの名前と、額縁の中で使うモデルの対応表です。",
    "BP/scripts/item_sprites.js": "アイテムの名前から、表示に使う形や絵を選ぶための対応表です。",
    "RP/animations/frame.animation.json": "額縁や中身の位置、向き、大きさを決めるアニメーションです。",
}


def describe(path: str) -> str:
    if path in NOTES:
        return NOTES[path]
    if path.endswith("/manifest.json"):
        return "パックの名前、バージョン、識別子と、読み込む機能を定義します。"
    if "/models/" in path:
        return "ゲーム内で描く形を、部品の位置や大きさで表したモデルです。"
    if "/render_controllers/" in path:
        return "表示するモデルや素材を、額縁の状態に合わせて選びます。"
    if path.endswith("/pack_icon.png"):
        return "ゲームのパック一覧に表示するアイコンです。"
    if path.endswith(".mcstructure"):
        return "Minecraft が読み込む構造データです。ファイルを保存して調べられます。"
    return ""


def file_tree(entries: list[dict]) -> str:
    tree = {}
    for entry in entries:
        parts = entry["path"].split("/")
        branch = tree
        for part in parts[:-1]:
            branch = branch.setdefault(part, {})
        branch[parts[-1]] = entry

    def draw(branch: dict, depth: int = 0) -> str:
        rows = []
        for name, item in sorted(branch.items(), key=lambda pair: ("path" in pair[1], pair[0])):
            label = html.escape(name)
            if "path" not in item:
                title = PACK_NAMES.get(name, name) if not depth else name
                opened = " open" if depth == 0 or name == "scripts" else ""
                rows.append(f'<li><details class="sv-folder"{opened}><summary>{html.escape(title)}</summary>{draw(item, depth+1)}</details></li>')
                continue
            path = html.escape(item["path"], quote=True)
            href = html.escape("?file=" + quote(item["path"], safe="/"), quote=True)
            rows.append(f'<li><a class="sv-file" href="{href}" data-file="{path}" title="{path}">{label}</a></li>')
        return '<ul>' + ''.join(rows) + '</ul>'

    return draw(tree)


def build_source(addon_dir: Path, output_dir: Path) -> None:
    addon_dir, output_dir = Path(addon_dir), Path(output_dir)
    output_dir.mkdir(exist_ok=True, parents=True)
    entries = []
    for pack in PACK_NAMES:
        for file in sorted((addon_dir / pack).rglob("*")):
            parts = file.relative_to(addon_dir).parts
            if not file.is_file() or any(part.startswith(".") for part in parts) or file.name in {"Thumbs.db", "desktop.ini"}:
                continue
            path = "/".join(parts)
            data = file.read_bytes()
            suffix = file.suffix.lower()
            kind = "image" if suffix in {".png", ".gif", ".jpg", ".jpeg", ".webp"} else "binary"
            if kind == "binary" and suffix != ".mcstructure" and b"\x00" not in data:
                try:
                    data.decode("utf-8-sig")
                    kind = "text"
                except UnicodeDecodeError:
                    pass
            raw_path = "raw/" + path + (".txt" if kind == "text" else "")
            target = output_dir / raw_path
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_bytes(data)
            entries.append(dict(path=path, raw=quote(raw_path, safe="/"), kind=kind,
                                label=TYPES.get(suffix, suffix.lstrip(".").upper()), size=len(data),
                                note=describe(path)))
    if not entries:
        raise ValueError(f"配布ファイルが見つかりません。{addon_dir}")

    info = json.loads((addon_dir / "addon.json").read_text(encoding="utf-8-sig"))
    name = info["name"]
    manifest = json.loads((addon_dir / entries[0]["path"].split("/")[0] / "manifest.json").read_text(encoding="utf-8-sig"))
    version = '.'.join(map(str, manifest["header"]["version"]))
    raw_list = ''.join(f'<li><a href="{html.escape(e["raw"])}">{html.escape(e["path"])}</a></li>' for e in entries)
    shortcuts = [(path, label) for path, label in (("BP/scripts/main.js", "操作を受け取る"),
                 ("BP/entities/frame.json", "額縁の状態を決める"), ("RP/entity/frame.entity.json", "形を描く"))
                 if any(e["path"] == path for e in entries)]
    quick_links = ''.join(f'<a data-file="{path}" href="?file={path}">{label}<span aria-hidden="true"> ↗</span></a>' for path,label in shortcuts)
    metadata = json.dumps(entries, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    body = f"""
<div class="sv-shell">
<nav class="sv-breadcrumb" aria-label="現在地"><a href="../../../">作品一覧</a><span>／</span><a href="../">{html.escape(name)}</a><span>／</span>ソースコード</nav>
<header class="sv-intro"><div><p class="sv-product">{html.escape(name)} <span>v{html.escape(version)}</span></p>
<h1>ソースコード</h1><p class="sv-lead">配布ファイルの中身を、そのまま読めます。</p></div>
<a class="sv-guide" href="../tech/">図で仕組みを読む <span aria-hidden="true">→</span></a></header>
<div class="sv-shortcuts"><strong>読みはじめるなら</strong>{quick_links}</div>
<div class="sv-workbench">
<details class="sv-catalog" id="sv-catalog" open><summary><strong>ファイル一覧</strong><span>{len(entries)}件</span></summary>
<nav aria-label="パック内のファイル"><label class="sv-filter"><span aria-hidden="true">⌕</span><input id="sv-filter" type="search" aria-label="ファイル名で絞り込み" placeholder="ファイル名で絞り込み"></label>
<div class="sv-tree" id="sv-tree">{file_tree(entries)}</div><p id="sv-empty" hidden>一致するファイルはありません。</p></nav></details>
<section class="sv-reader" id="sv-reader" aria-label="選択したファイル">
<div class="sv-file-head"><p id="sv-path" class="sv-path"></p><h2 id="sv-name">ファイルを開く</h2><p class="sv-note" id="sv-note"></p>
<div class="sv-meta"><span id="sv-type"></span><span id="sv-weight"></span><a id="sv-download" hidden download>元のファイルを保存 <span aria-hidden="true">↓</span></a></div></div>
<p id="sv-status" role="status" class="sv-status">読み込み中…</p>
<div id="sv-text" hidden>
<div class="sv-toolbar"><a id="sv-raw" target="_blank" rel="noopener">原文を開く ↗</a><button id="sv-format" type="button" hidden></button><form id="sv-find"><input id="sv-query" type="search" placeholder="コード内を検索" aria-label="コード内を検索" required><button type="submit">次を探す</button></form></div>
<p id="sv-match" role="status" hidden></p>
<div id="sv-scroll" tabindex="0" class="sv-scroll" aria-label="コード本文"><div id="sv-code" class="sv-code"></div></div>
<div class="sv-pages"><button id="sv-prev" type="button">← 前へ</button><span id="sv-range"></span><button id="sv-next" type="button">次へ →</button>
<form id="sv-jump"><label><input id="sv-line" type="number" min="1" aria-label="移動する行番号" required> 行へ</label><button type="submit">移動</button></form></div></div>
<div id="sv-preview" hidden></div></section></div>
<noscript><h2>配布ファイルを直接開く</h2><ul>{raw_list}</ul></noscript></div>
<script id="sv-files" type="application/json">{metadata}</script>
<script src="source.js" defer></script>"""
    config = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
    repo = os.environ.get("GITHUB_REPOSITORY", "nabe-mc0706/nabe-minecraft-addons")
    owner, slug = repo.split("/", 1)
    base = (config.get("site_url") or (f"https://{owner}.github.io/" + ("" if slug.lower() == (owner+".github.io").lower() else slug))).rstrip("/")
    canonical = f"{base}/addons/{quote(addon_dir.name)}/source/"
    title = f"{name}のソースコード | {config['site_name']}"
    esc = lambda text: html.escape(str(text), quote=True)
    values = dict(BODY=body, ROOT="../../../", HEAD_EXTRA='<link rel="stylesheet" href="source.css">',
                  TITLE=esc(title), DESCRIPTION=esc(f"{name} {version} のコード全文と画像・構造データをファイル別に閲覧できます。"),
                  SITE_NAME=esc(config["site_name"]), AUTHOR=esc(config["author"]), YEAR=str(datetime.date.today().year),
                  KEYWORDS=esc(", ".join(config.get("keywords", []))), GSC="", CANONICAL=esc(canonical),
                  SOCIAL_IMAGE=esc(f"{base}/addons/{quote(addon_dir.name)}/icon.png"), NAV_GUIDE="../tech/",
                  JSONLD=json.dumps({"@context":"https://schema.org","@type":"WebPage","name":title,"url":canonical},
                                    ensure_ascii=False).replace("<", "\\u003c"))
    layout = (ROOT / "site/layout.html").read_text(encoding="utf-8")
    if "{{HEAD_EXTRA}}" not in layout:
        layout = layout.replace("</head>", "{{HEAD_EXTRA}}</head>")
    page = re.sub(r"\{\{([A-Z_]+)\}\}", lambda match: values[match[1]], layout)
    (output_dir / "index.html").write_text(page, encoding="utf-8")
    for asset in ("source.css", "source.js"):
        shutil.copyfile(ROOT / "site" / asset, output_dir / asset)
