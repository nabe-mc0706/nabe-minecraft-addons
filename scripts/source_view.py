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
NOTE_DIR = Path(__file__).resolve().parent
DECLARATION = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\(")
LOCAL_ARROW = re.compile(r"^\s*const\s+(\w+)\s*=\s*(?:async\s+)?(?:\([^)]*\)|\w+)\s*=>")


def function_notes(source: list[str], notes: dict, path: str) -> dict:
    """Bind the reading notes to original source lines, including inner functions."""
    labels = {}
    for number, line in enumerate(source, 1):
        declaration = DECLARATION.match(line)
        arrow = LOCAL_ARROW.match(line)
        if declaration or arrow:
            name = (declaration or arrow)[1]
            key = f"@{number}" if f"@{number}" in notes else name
            if key not in notes:
                raise ValueError(f"{path}:{number} 関数 {name} の解説がありません")
            labels[key] = (number, name)
    result = {}
    for key, text in notes.items():
        if key in labels:
            line, name = labels[key]
        elif key.startswith("@") and key[1:].isdigit():
            line, name = int(key[1:]), ""
            if not 1 <= line <= len(source) or "=>" not in source[line - 1]:
                raise ValueError(f"{path}:{line} コールバックの解説位置を確認してください")
        else:
            raise ValueError(f"{path} で関数 {key} を見つけられません")
        result[line] = {"name": name, "text": text}
    return dict(sorted(result.items()))


def translated_comments(lines: list[str], translations: dict) -> dict:
    """Replace the existing line and inline comments in the reading view only."""
    changed = {}
    for number, line in enumerate(lines, 1):
        match = re.search(r"^\s*//\s*(.+?)\s*$|/\*\s*(.+?)\s*\*/", line)
        if match:
            group = 1 if match[1] is not None else 2
            translation = translations[match[group]]
            start, stop = match.span(group)
            changed[number] = line[:start] + translation + line[stop:]
    return changed


def write_reading_copy(target: Path, lines: list[str], note: str, by_line: dict) -> None:
    """Save an annotated reading copy while retaining the original as a separate file."""
    annotated = ["// " + note, ""]
    for number, line in enumerate(lines, 1):
        if number in by_line:
            indent = line[:len(line) - len(line.lstrip())]
            annotated.append(indent + "// " + by_line[number]["text"])
        annotated.append(line)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("\n".join(annotated) + "\n", encoding="utf-8")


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
    notes = json.loads((NOTE_DIR / "notes_pack.json").read_text(encoding="utf-8"))
    notes["functions"]["BP/scripts/main.js"] = json.loads((NOTE_DIR / "notes_main.json").read_text(encoding="utf-8"))
    translations = json.loads((NOTE_DIR / "source_comment_ja.json").read_text(encoding="utf-8"))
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
            note = notes["files"][path]
            entry = dict(path=path, raw=quote(raw_path, safe="/"), kind=kind,
                         label=TYPES.get(suffix, suffix.lstrip(".").upper()), size=len(data), note=note)
            if kind == "text":
                text = data.decode("utf-8-sig")
                lines = text.splitlines()
                by_line = function_notes(lines, notes["functions"][path], path) if suffix == ".js" else {}
                if suffix == ".js":
                    translated = translated_comments(lines, translations)
                    entry["translated"] = translated
                    for number, line in translated.items():
                        lines[number - 1] = line
                if suffix == ".json":
                    lines = json.dumps(json.loads(text), ensure_ascii=False, indent=2).splitlines()
                reading_path = "reading/" + path + ("c" if suffix == ".json" else "")
                write_reading_copy(output_dir / reading_path, lines, note, by_line)
                entry.update(comments=by_line, reading=quote(reading_path, safe="/"))
            entries.append(entry)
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
<nav class="sv-breadcrumb" aria-label="現在地"><a href="../../../#list">アドオン一覧</a><span>／</span><a href="../">{html.escape(name)}</a><span>／</span>ソースコード</nav>
<header class="sv-intro"><div><p class="sv-product">{html.escape(name)} <span>v{html.escape(version)}</span></p>
<h1>ソースコード</h1><p class="sv-lead">各ファイルの役割と、関数ごとの日本語解説を添えました。行番号から配布版のコードをたどれます。</p></div>
<a class="sv-guide" href="../tech/">図で仕組みを読む <span aria-hidden="true">→</span></a></header>
<div class="sv-shortcuts"><strong>読みはじめるなら</strong>{quick_links}</div>
<div class="sv-workbench">
<details class="sv-catalog" id="sv-catalog" open><summary><strong>ファイル一覧</strong><span>{len(entries)}件</span></summary>
<nav aria-label="パック内のファイル"><label class="sv-filter"><span aria-hidden="true">⌕</span><input id="sv-filter" type="search" aria-label="ファイル名で絞り込み" placeholder="ファイル名で絞り込み"></label>
<div class="sv-tree" id="sv-tree">{file_tree(entries)}</div><p id="sv-empty" hidden>一致するファイルはありません。</p></nav></details>
<section class="sv-reader" id="sv-reader" aria-label="選択したファイル">
<div class="sv-file-head"><p id="sv-path" class="sv-path"></p><h2 id="sv-name">ファイルを開く</h2><p class="sv-role">このファイルの役割</p><p class="sv-note" id="sv-note"></p>
<div class="sv-meta"><span id="sv-type"></span><span id="sv-weight"></span><a id="sv-download" hidden download>元のファイルを保存 <span aria-hidden="true">↓</span></a></div></div>
<p id="sv-status" role="status" class="sv-status">読み込み中…</p>
<div id="sv-text" hidden>
<div class="sv-reading-tools"><label id="sv-functions" hidden>関数に移動<select id="sv-function"></select></label><a id="sv-reading" download>解説付きで保存 ↓</a></div>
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
                  SOCIAL_IMAGE=esc(f"{base}/addons/{quote(addon_dir.name)}/icon.png"),
                  JSONLD=json.dumps({"@context":"https://schema.org","@type":"WebPage","name":title,"url":canonical},
                                    ensure_ascii=False).replace("<", "\\u003c"))
    layout = (ROOT / "site/layout.html").read_text(encoding="utf-8")
    if "{{HEAD_EXTRA}}" not in layout:
        layout = layout.replace("</head>", "{{HEAD_EXTRA}}</head>")
    page = re.sub(r"\{\{([A-Z_]+)\}\}", lambda match: values[match[1]], layout)
    (output_dir / "index.html").write_text(page, encoding="utf-8")
    for asset in ("source.css", "source.js"):
        shutil.copyfile(ROOT / "site" / asset, output_dir / asset)
