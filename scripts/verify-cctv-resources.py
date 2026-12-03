"""Check the CCTV pack's UI resources. Pass --previous-rp to compare pre-atlas pixels."""

import argparse
import hashlib
import json
import re
from pathlib import Path

from PIL import Image


ADDON = Path(__file__).resolve().parents[1] / "addons" / "redstone-cctv"
GROUPS = {"fov": 11, "pitch": 9, "yaw": 12, "time": 8}


def read_json(path):
    return json.loads(path.read_bytes())


def check(condition, message):
    if not condition:
        raise ValueError(message)


def child(control, name):
    return next(item[name] for item in control["controls"] if name in item)


def crop_cell(rp, control):
    path = rp / (control["texture"] + ".png")
    with Image.open(path) as sheet:
        x, y = control["uv"]
        w, h = control["uv_size"]
        check(0 <= x < x+w <= sheet.width and 0 <= y < y+h <= sheet.height,
              f"UV outside {path.name}: {x}, {y}, {w}, {h}")
        return sheet.convert("RGBA").crop((x, y, x+w, y+h))


def compare_image(rendered, original):
    with Image.open(original) as src:
        pixels = src.convert("RGBA")
        check(rendered.size == pixels.size and rendered.tobytes() == pixels.tobytes(),
              f"Image differs from {original}")


def legacy_stem(group, name):
    if group == "signals" and name == "studio_link":
        return "cctv_studio_link"
    prefixes = {
        "icons": "cctv_", "designs": "cctv_design_", "makecode": "cctv_mc_",
        "monitor": "cctv_monitor_", "palette": "cctv_rgb_", "vanilla": "cctv_vanilla_",
        "signals": "cctv_signal_", "gallery": "gallery_",
    }
    return prefixes[group] + name


def compare_individuals(rp, old):
    old_ui = old / "textures/ui"
    for path in (rp / "textures/ui/cctv").glob("*/*"):
        group = path.parent.name
        if group == "previews" or (group == "palette" and path.stem == "swatches"):
            continue
        original = old_ui / (legacy_stem(group, path.stem) + path.suffix)
        if path.suffix == ".png":
            with Image.open(path) as image:
                compare_image(image.convert("RGBA"), original)
            check(original.with_suffix(".json").exists() == path.with_suffix(".json").exists(),
                  f"Nine-slice companion mismatch: {path}")
        else:
            check(path.read_bytes() == original.read_bytes(), f"Nine-slice data differs: {path}")


def check_definitions(rp):
    ui = rp / "ui"
    paths = read_json(ui / "_ui_defs.json")["ui_defs"]
    check(sorted(paths) == sorted("ui/" + p.name for p in ui.glob("cctv_*.json")),
          "Each CCTV definition file must be registered once in _ui_defs.json")
    docs = [read_json(rp / path) for path in paths]
    check(all(d["namespace"].startswith("nabe_cctv_") for d in docs),
          "Each custom definition file needs a CCTV namespace")
    known = {d["namespace"] + "." + k.split("@")[0] for d in docs for k in d if k != "namespace"}
    hooks = [read_json(ui / name) for name in ("server_form.json", "hud_screen.json")]
    combined = json.dumps(docs + hooks, ensure_ascii=False)
    references = set(re.findall(r"\bnabe_cctv_\w+\.\w+", combined))
    check(references <= known, f"Unresolved CCTV controls: {sorted(references-known)}")
    for reference in set(re.findall(r'textures/ui/cctv/[\w/]+', combined)):
        check((rp / (reference + ".png")).is_file(), f"Missing texture: {reference}")
    check(not any((rp/"font").glob("glyph_*.png")), "Unexpected global font override")
    return {d["namespace"]: d for d in docs}


def check_atlases(rp, previous, docs):
    slider = docs["nabe_cctv_forms"]["editor_slider"]
    for kind, count in GROUPS.items():
        frames = child(slider, "live_" + kind)
        check(len(frames["controls"]) == count, f"Unexpected {kind} frame count")
        cells = set()
        for i in range(count):
            frame = child(frames, f"frame_{i}")
            check(frame["texture"] == f"textures/ui/cctv/previews/{kind}", f"Wrong {kind} sheet")
            uv = tuple(frame["uv"])
            check(uv not in cells, f"Duplicate {kind} frame at {uv}")
            cells.add(uv)
            cell = crop_cell(rp, frame)
            if previous:
                compare_image(cell, previous / f"textures/ui/cctv_live_{kind}_{i:02}.png")
    palette = docs["nabe_cctv_palette"]["cctv_rgb_picker"]
    for i in range(56):
        name = f"point_{i}" if i < 48 else f"sample_{i-48}"
        item = child(palette, name)
        icon = child(child(child(item, "grid"), "cell"), "icon")
        check(icon["texture"] == "textures/ui/cctv/palette/swatches", f"Wrong texture for {name}")
        stem = f"{i:02}" if i < 48 else f"q{i-48}"
        compare_image(crop_cell(rp, icon), rp / f"textures/ui/cctv/palette/{stem}.png")


def check_photo_catalog(rp, previous):
    photos = {p.stem[1:]: p for p in (rp / "textures/cctv_photos").glob("p*.png")}
    scripts = rp.parent / "BP/scripts"
    check(scripts.is_dir(), f"Expected behavior scripts beside resource pack at {scripts}")
    code = "\n".join(p.read_text() for p in scripts.rglob("*.js"))
    entries = set(re.findall(r'textures/cctv_photos/p([0-9a-f]{64})\b', code))
    check(entries == set(photos), "Every photo catalog entry must have its original asset")
    for digest, path in photos.items():
        check(hashlib.sha256(path.read_bytes()).hexdigest() == digest,
              f"Photo hash mismatch: {path.name}")
    if previous:
        originals = {p.name for p in (previous / "textures/cctv_photos").glob("p*.png")}
        check(originals <= {p.name for p in photos.values()}, "Previously saved photo removed")
    return len(photos)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rp", type=Path, default=ADDON / "RP")
    parser.add_argument("--previous-rp", type=Path, help="Unpacked 1.2.14 resource pack")
    args = parser.parse_args()
    docs = check_definitions(args.rp)
    check_atlases(args.rp, args.previous_rp, docs)
    photos = check_photo_catalog(args.rp, args.previous_rp)
    if args.previous_rp:
        compare_individuals(args.rp, args.previous_rp)
    print(f"Validated {len(docs)} namespaces, 40 preview frames, 56 color cells and {photos} saved photos.")


if __name__ == "__main__":
    main()
