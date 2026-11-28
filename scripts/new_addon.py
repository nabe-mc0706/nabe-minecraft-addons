#!/usr/bin/env python3
"""
新しいアドオンのひな形を addons/ に作るスクリプト（UUID も自動で新しく作るよ）

    python3 scripts/new_addon.py super-sword "すごい剣"
    python3 scripts/new_addon.py my-mob "なべモブ" --bp-only   # ビヘイビアパックだけ
    python3 scripts/new_addon.py my-texture "なべテクスチャ" --rp-only  # リソースパックだけ
"""
import argparse
import json
import re
import shutil
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MIN_ENGINE = [1, 21, 0]


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("id", help="フォルダ名（半角小文字・数字・ハイフン）例: super-sword")
    ap.add_argument("name", nargs="?", help="表示名 例: すごい剣")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--bp-only", action="store_true")
    g.add_argument("--rp-only", action="store_true")
    args = ap.parse_args()

    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", args.id):
        print("❌ フォルダ名は 半角小文字・数字・ハイフン だけにしてね（例: super-sword）")
        return 1
    dest = ROOT / "addons" / args.id
    if dest.exists():
        print(f"❌ addons/{args.id} はもうあるよ")
        return 1

    name = args.name or args.id
    bp_uuid, rp_uuid = str(uuid.uuid4()), str(uuid.uuid4())
    icon = ROOT / "addons" / "hello-nabe" / "BP" / "pack_icon.png"

    if not args.rp_only:
        bp = {
            "format_version": 2,
            "header": {
                "name": f"{name} BP", "description": f"{name}（なべのマイクラアドオン）",
                "uuid": bp_uuid, "version": [1, 0, 0], "min_engine_version": MIN_ENGINE,
            },
            "modules": [{"type": "data", "uuid": str(uuid.uuid4()), "version": [1, 0, 0]}],
        }
        if not args.bp_only:
            bp["dependencies"] = [{"uuid": rp_uuid, "version": [1, 0, 0]}]
        write_json(dest / "BP" / "manifest.json", bp)
        for sub in ("entities", "items", "functions"):
            (dest / "BP" / sub).mkdir(parents=True, exist_ok=True)
        if icon.exists():
            shutil.copy2(icon, dest / "BP" / "pack_icon.png")

    if not args.bp_only:
        rp = {
            "format_version": 2,
            "header": {
                "name": f"{name} RP", "description": f"{name}（なべのマイクラアドオン）",
                "uuid": rp_uuid, "version": [1, 0, 0], "min_engine_version": MIN_ENGINE,
            },
            "modules": [{"type": "resources", "uuid": str(uuid.uuid4()), "version": [1, 0, 0]}],
        }
        if not args.rp_only:
            rp["dependencies"] = [{"uuid": bp_uuid, "version": [1, 0, 0]}]
        write_json(dest / "RP" / "manifest.json", rp)
        for sub in ("textures", "texts"):
            (dest / "RP" / sub).mkdir(parents=True, exist_ok=True)
        if icon.exists():
            shutil.copy2(icon, dest / "RP" / "pack_icon.png")

    write_json(dest / "addon.json", {
        "name": name,
        "description": "ここにアドオンの説明を書いてね",
        "version": "1.0.0",
        "minecraft": "1.21 以上",
        "tags": ["アイテム"],
        "experimental": False,
        "usage": ["ワールド設定でパックを有効にする", "ここに遊び方を書く"],
        "notes": [],
    })
    (dest / "images").mkdir(exist_ok=True)

    # 空フォルダも git に残るように
    for d in dest.rglob("*"):
        if d.is_dir() and not any(d.iterdir()):
            (d / ".gitkeep").write_text("")

    print(f"✅ addons/{args.id} を作ったよ！")
    print("   - addon.json に説明を書く")
    print("   - BP / RP の中身を作る（pack_icon.png も差し替えてね）")
    print("   - images/ にスクショを入れるとサイトに表示される")
    return 0


if __name__ == "__main__":
    sys.exit(main())
