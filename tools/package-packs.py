"""Package the exact game files for each validated JavaScript module graph."""
from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import sys
import uuid
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
PACK_LABELS = {"BP": "ビヘイビアパック", "RP": "リソースパック"}
ASSET_TYPES = {
    "BP": {
        "blocks": {".json"}, "entities": {".json"}, "items": {".json"},
        "loot_tables": {".json"}, "recipes": {".json"}, "structures": {".mcstructure"},
        "functions": {".mcfunction"},
    },
    "RP": {
        "animations": {".json"}, "entity": {".json"}, "models": {".json"},
        "render_controllers": {".json"}, "texts": {".json", ".lang"},
        "textures": {".png", ".json"}, "ui": {".json"},
    },
}
DEV_COMPONENT = re.compile(r"(?:^|[-_.])(dev|demos?|fixtures?|tests?|spec)(?:[-_.]|$)")


def collect_assets(folder: Path, kind: str, dev: bool) -> dict[str, bytes]:
    result = {}
    if folder.is_symlink():
        raise ValueError(f"Unexpected symlink: {folder}")
    for path in sorted(folder.rglob("*")):
        relative = path.relative_to(folder)
        if any(part.startswith(".") for part in relative.parts):
            continue
        if path.is_symlink():
            raise ValueError(f"Unexpected symlink: {path}")
        if path.is_dir():
            continue
        if not path.is_file():
            raise ValueError(f"Expected regular file: {path}")
        name = relative.as_posix()
        first = relative.parts[0]
        if kind == "BP" and first == "scripts":
            continue  # Only the linked and validated script tree is used.
        allowed = name in {"manifest.json", "pack_icon.png"} or (kind == "RP" and name == "blocks.json")
        if len(relative.parts) >= 2:
            allowed = path.suffix in ASSET_TYPES[kind].get(first, set())
        if not allowed or (not dev and any(DEV_COMPONENT.search(p) for p in relative.parts)):
            raise ValueError(f"Unexpected {kind} asset: {path}")
        result[name] = path.read_bytes()
    return result


def read_scripts(folder: Path) -> dict[str, bytes]:
    return {"scripts/" + file.relative_to(folder).as_posix(): file.read_bytes()
            for file in sorted(folder.rglob("*.js"))}



def validate_photo_catalog(packs: dict[str, dict[str, bytes]]) -> None:
    """The Studio-generated module stores JSON and names each image by its content hash."""
    module = packs["BP"]["scripts/photo-files.js"].decode("utf-8")
    declaration = re.fullmatch(r"\s*(?://[^\n]*\n\s*)*export\s+const\s+photoFiles\s*=\s*(\{.*\})\s*;?\s*",
                               module, flags=re.DOTALL)
    if not declaration:
        raise ValueError("Expected a Studio-generated photo-files.js catalogue")
    catalog = json.loads(declaration.group(1))
    expected = {entry["texture"] + ".png" for entry in catalog.values()}
    actual = {name for name in packs["RP"] if name.startswith("textures/cctv_photos/")}
    if expected != actual:
        raise ValueError(f"Photo catalogue and RP differ: {sorted(expected ^ actual)}")
    for name in expected:
        digest = hashlib.sha256(packs["RP"][name]).hexdigest()
        if name != f"textures/cctv_photos/p{digest}.png":
            raise ValueError(f"Photo content differs from its registered SHA-256: {name}")

def dev_manifests(packs: dict[str, dict[str, bytes]], entry: str) -> None:
    manifests = {kind: json.loads(files["manifest.json"]) for kind, files in packs.items()}
    dev_ids = {}
    for manifest in manifests.values():
        for obj in [manifest["header"], *manifest["modules"]]:
            original = uuid.UUID(obj["uuid"])
            dev_ids[str(original)] = str(uuid.uuid5(original, "nabe-minecraft-addons/development"))
    for kind, manifest in manifests.items():
        manifest["header"]["name"] += "（開発用）"
        for obj in [manifest["header"], *manifest["modules"], *manifest.get("dependencies", [])]:
            if obj.get("uuid") in dev_ids:
                obj["uuid"] = dev_ids[obj["uuid"]]
            if obj.get("type") == "script":
                obj["entry"] = entry
        packs[kind]["manifest.json"] = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()


def zip_bytes(files: dict[str, bytes], method: int) -> bytes:
    stream = io.BytesIO()
    with ZipFile(stream, "w") as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=method, compresslevel=9)
    return stream.getvalue()


def same_contents(path: Path, expected: dict[str, dict[str, bytes]]) -> bool:
    """Compare member names and bytes independently of OS metadata or zlib version."""
    try:
        with ZipFile(path) as outer:
            if sorted(outer.namelist()) != sorted(expected):
                return False
            for name, files in expected.items():
                with ZipFile(io.BytesIO(outer.read(name))) as inner:
                    if sorted(inner.namelist()) != sorted(files):
                        return False
                    if any(inner.read(member) != data for member, data in files.items()):
                        return False
    except (FileNotFoundError, BadZipFile, OSError, RuntimeError):
        return False
    return True


def validate_manifests(packs: dict[str, dict[str, bytes]], entry: str) -> None:
    meta = {kind: json.loads(files["manifest.json"]) for kind, files in packs.items()}
    for kind, manifest in meta.items():
        if "pack_icon.png" not in packs[kind]:
            raise ValueError(f"{kind} is missing its game icon")
        for dep in manifest.get("dependencies", []):
            if "uuid" in dep:
                other = meta["RP" if kind == "BP" else "BP"]["header"]
                if dep["uuid"] != other["uuid"] or dep["version"] != other["version"]:
                    raise ValueError(f"Broken internal {kind} pack dependency")
    scripts = [mod["entry"] for mod in meta["BP"]["modules"] if mod["type"] == "script"]
    if scripts != [entry] or entry not in packs["BP"]:
        raise ValueError(f"Broken script entry: {entry}")


def main() -> None:
    mode, workspace_name = sys.argv[1:]
    dev = mode == "--dev"
    workspace = Path(workspace_name)
    prepared = []
    for plan in json.load(sys.stdin):
        slug = plan["slug"]
        base = ROOT / "addons" / slug
        info = json.loads((base / "addon.json").read_text(encoding="utf-8"))
        packs = {kind: collect_assets(base / kind, kind, dev=False) for kind in PACK_LABELS}
        if dev:
            for kind in packs:
                packs[kind].update(collect_assets(ROOT / "dev" / slug / kind, kind, dev=True))
        packs["BP"].update(read_scripts(Path(plan["staged"])))
        if dev:
            dev_manifests(packs, plan["entry"])
        validate_manifests(packs, plan["entry"])
        if slug == "redstone-cctv":
            validate_photo_catalog(packs)
        expected = {f"{info['name']}_{label}.mcpack": packs[kind] for kind, label in PACK_LABELS.items()}
        release = PurePosixPath(info["release"])
        if len(release.parts) != 1 or release.suffix != ".mcaddon" or "\\" in release.name:
            raise ValueError(f"{slug}: invalid release path")
        dest = ROOT / ".build" / "dev" / (slug + ".mcaddon") if dev else base / release.name
        if same_contents(dest, expected):
            print(f"{dest.relative_to(ROOT)}: {sum(map(len, packs.values()))} files match")
            continue  # The existing archive is canonical even if local zlib compresses differently.
        if mode == "--check":
            raise ValueError(f"{dest.relative_to(ROOT)} is out of date. Run npm run build:packs.")
        addon = zip_bytes({name: zip_bytes(files, ZIP_DEFLATED) for name, files in expected.items()}, ZIP_STORED)
        staged = workspace / (slug + ".mcaddon")
        staged.write_bytes(addon)
        if not same_contents(staged, expected):
            raise ValueError(f"{slug}: archive verification failed")
        prepared.append((staged, dest))
    for staged, dest in prepared:
        dest.parent.mkdir(parents=True, exist_ok=True)
        staged.replace(dest)
        print(f"{dest.relative_to(ROOT)}: {dest.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
