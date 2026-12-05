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

from audience import page_layout
from cctv_notes import cctv_file_role, cctv_functions
from showroom import CCTV

ROOT = Path(__file__).resolve().parent.parent
PACK_NAMES = {"BP": "ビヘイビアパック", "RP": "リソースパック"}
TYPES = {".js": "JavaScript", ".json": "JSON", ".mcfunction": "コマンド",
         ".mcstructure": "構造データ", ".png": "画像", ".tga": "画像データ"}
NOTE_DIR = Path(__file__).resolve().parent
DECLARATION = re.compile(r"^\s*(?:export\s+|return\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\(")
LOCAL_ARROW = re.compile(r"^\s*(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s+)?(?:\([^)]*\)|\w+)\s*=>")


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
            original = match[group]
            translation = translations.get(original)
            if translation is None:
                if not re.search(r"[ぁ-んァ-ヶ一-龯]", original):
                    raise ValueError(f"日本語のコメント解説がありません: {original}")
                translation = original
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


def file_tree(entries: list[dict], kids: bool = False) -> str:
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
            if kids:
                label = f'{html.escape(item["title"])}<small>{label}</small>'
            rows.append(f'<li><a class="sv-file" href="{href}" data-file="{path}" title="{path}">{label}</a></li>')
        return '<ul>' + ''.join(rows) + '</ul>'

    return draw(tree)


def build_source(addon: dict, output_dir: Path, kids: bool = False) -> None:
    addon_dir, output_dir = addon["source_dir"], Path(output_dir)
    camera = addon["id"] == CCTV
    output_dir.mkdir(exist_ok=True, parents=True)
    def say(staff: str, child: str) -> str:
        return child if kids else staff

    if camera:
        notes, translations = {}, {}
    elif kids:
        notes = json.loads((NOTE_DIR / "source_kids.json").read_text(encoding="utf-8"))
        translations = notes["translated"]
    else:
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
            if camera:
                child_title, note = cctv_file_role(path, kids)
            else:
                note = notes["files"][path]
                child_title = notes["titles"][path] if kids else ""
            entry = dict(path=path, raw=quote(raw_path, safe="/"), kind=kind,
                         label=TYPES.get(suffix, suffix.lstrip(".").upper()), size=len(data), note=note)
            if kids:
                entry["title"] = child_title
                if kind == "binary":
                    entry["label"] = "たてものの データ"
                elif kind == "image":
                    entry["label"] = "がぞう"
            if kind == "text":
                text = data.decode("utf-8-sig")
                lines = text.splitlines()
                by_line = {}
                if suffix == ".js":
                    source_notes = cctv_functions(path, kids) if camera else notes["functions"][path]
                    by_line = function_notes(lines, source_notes, path)
                    if translations:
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

    name, version = addon["name"], addon["version"]
    raw_list = ''.join(f'<li><a href="{html.escape(e["raw"])}">{html.escape(e["path"])}</a></li>' for e in entries)
    shortcuts = (
        ("BP/scripts/receiver/redstone.js", say("レバーで映す", "レバーを おすと？")),
        ("BP/scripts/receiver/targets.js", say("カメラを選んで保存する", "チェックを おぼえる")),
        ("BP/scripts/camera/program.js", say("映し方の命令を見る", "カメラの めいれい"))
    ) if camera else (
        ("BP/scripts/main.js", say("操作を受け取る", "がくぶちを おすと？")),
        ("BP/entities/frame.json", say("額縁の状態を決める", "どこに しまう？")),
        ("RP/entity/frame.entity.json", say("形を描く", "かたちは どこから？"))
    )
    quick_links = ''.join(f'<a data-file="{path}" href="?file={path}">{label}<span aria-hidden="true"> ↗</span></a>' for path,label in shortcuts)
    metadata = json.dumps(entries, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    child_intro = ("レバーを おすと、どうして カメラの えが みえるのでしょう。めいれいを ならべたり、もとの めに もどったり する コードを のぞいて みましょう。"
                   if camera else "がくぶちを おすと、どうして なかみが まわるのでしょう。みどりの せつめいと いっしょに、マイクラを うごかす コードを のぞいてみましょう。")
    body = f"""
<div class="sv-shell" data-kids="{str(kids).lower()}">
<nav class="sv-breadcrumb" aria-label="{say('現在地', 'いま いる ところ')}"><a href="../../../#list">{say('アドオン一覧', 'アドオンを えらぶ')}</a><span>／</span><a href="../">{html.escape(name)}</a><span>／</span>{say('ソースコード', 'コードの なかを みる')}</nav>
<header class="sv-intro"><div><p class="sv-product">{html.escape(name)} <span>v{html.escape(version)}</span></p>
<h1>{say('ソースコード', 'コードの なかを みる')}</h1><p class="sv-lead">{say('各ファイルの役割と、関数ごとの日本語解説を添えました。行番号から配布版のコードをたどれます。', child_intro)}</p></div>
<a class="sv-guide" href="../tech/">{say('図で仕組みを読む', 'えで しくみを みる')} <span aria-hidden="true">→</span></a></header>
<div class="sv-shortcuts"><strong>{say('読みはじめるなら', 'どこから みますか？')}</strong>{quick_links}</div>
<div class="sv-workbench">
<details class="sv-catalog" id="sv-catalog" open><summary><strong>{say('ファイル一覧', 'ファイルを えらぶ')}</strong><span>{len(entries)}{say('件', 'こ')}</span></summary>
<nav aria-label="{say('パック内のファイル', 'パックの なかの ファイル')}"><label class="sv-filter"><span aria-hidden="true">⌕</span><input id="sv-filter" type="search" aria-label="{say('ファイル名で絞り込み', 'なまえで さがす')}" placeholder="{say('ファイル名で絞り込み', 'なまえで さがす')}"></label>
<div class="sv-tree" id="sv-tree" data-reading-scroll>{file_tree(entries, kids)}</div><p id="sv-empty" hidden>{say('一致するファイルはありません。', 'その なまえは みつかりません。')}</p></nav></details>
<section class="sv-reader" id="sv-reader" aria-label="{say('選択したファイル', 'えらんだ ファイル')}">
<div class="sv-file-head"><p id="sv-path" class="sv-path"></p><h2 id="sv-name">{say('ファイルを開く', 'ファイルを ひらく')}</h2><p class="sv-role">{say('このファイルの役割', 'この ファイルで できること')}</p><p class="sv-note" id="sv-note"></p>
<div class="sv-meta"><span id="sv-type"></span><span id="sv-weight"></span><a id="sv-download" hidden download>{say('元のファイルを保存', 'もとの ファイルを ほぞん')} <span aria-hidden="true">↓</span></a></div></div>
<p id="sv-status" role="status" class="sv-status">{say('読み込み中…', 'ひらいています…')}</p>
<div id="sv-text" hidden>
<div class="sv-reading-tools"><label id="sv-functions" hidden>{say('関数に移動', 'しごとを えらぶ')}<select id="sv-function"></select></label><a id="sv-reading" download>{say('解説付きで保存', 'せつめいつきで ほぞん')} ↓</a></div>
<div class="sv-toolbar"><a id="sv-raw" target="_blank" rel="noopener">{say('原文を開く', 'もとの コードを みる')} ↗</a><button id="sv-format" type="button" hidden></button><form id="sv-find"><input id="sv-query" type="search" placeholder="{say('コード内を検索', 'ことばを さがす')}" aria-label="{say('コード内を検索', 'ことばを さがす')}" required><button type="submit">{say('次を探す', 'つぎを さがす')}</button></form></div>
<p id="sv-match" role="status" hidden></p>
<div id="sv-scroll" tabindex="0" class="sv-scroll" data-reading-scroll aria-label="{say('コード本文', 'コードの なかみ')}"><div id="sv-code" class="sv-code"></div></div>
<div class="sv-pages"><button id="sv-prev" type="button">← {say('前へ', 'まえへ')}</button><span id="sv-range"></span><button id="sv-next" type="button">{say('次へ', 'つぎへ')} →</button>
<form id="sv-jump"><label><input id="sv-line" type="number" min="1" aria-label="{say('移動する行番号', 'みたい ぎょうの ばんごう')}" required>{say(' 行へ', ' ぎょうへ')}</label><button type="submit">{say('移動', 'すすむ')}</button></form></div></div>
<div id="sv-preview" hidden></div></section></div>
<noscript><h2>{say('配布ファイルを直接開く', 'ファイルを そのまま みる')}</h2><ul>{raw_list}</ul></noscript></div>
<script id="sv-files" type="application/json">{metadata}</script>
<script src="source.js" defer></script>"""
    config = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
    repo = os.environ.get("GITHUB_REPOSITORY", "nabe-mc0706/nabe-minecraft-addons")
    owner, slug = repo.split("/", 1)
    base = (config.get("site_url") or (f"https://{owner}.github.io/" + ("" if slug.lower() == (owner+".github.io").lower() else slug))).rstrip("/")
    canonical = f"{base}/{'kids/' if kids else ''}addons/{quote(addon_dir.name)}/source/"
    title = f"{name}の{say('ソースコード', 'コード')} | {config['site_name']}"
    esc = lambda text: html.escape(str(text), quote=True)
    values = dict(BODY=body, ROOT="../../../", HEAD_EXTRA='<link rel="stylesheet" href="source.css">',
                  TITLE=esc(title), DESCRIPTION=esc(say(f"{name} {version} のコード全文と画像・構造データをファイル別に閲覧できます。",
                                                    child_intro)),
                  SITE_NAME=esc(config["site_name"]), AUTHOR=esc(config["author"]), YEAR=str(datetime.date.today().year),
                  KEYWORDS=esc(", ".join(config.get("keywords", []))), GSC="", CANONICAL=esc(canonical),
                  SOCIAL_IMAGE=esc(f"{base}/addons/{quote(addon_dir.name)}/icon.png"),
                  JSONLD=json.dumps({"@context":"https://schema.org","@type":"WebPage","name":title,"url":canonical},
                                    ensure_ascii=False).replace("<", "\\u003c"))
    layout = page_layout(kids, f"addons/{addon_dir.name}/source/", config)
    if "{{HEAD_EXTRA}}" not in layout:
        layout = layout.replace("</head>", "{{HEAD_EXTRA}}</head>")
    page = re.sub(r"\{\{([A-Z_]+)\}\}", lambda match: values[match[1]], layout)
    (output_dir / "index.html").write_text(page, encoding="utf-8")
    for asset in ("source.css", "source.js"):
        shutil.copyfile(ROOT / "site" / asset, output_dir / asset)
