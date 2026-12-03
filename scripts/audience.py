"""Render the shared navigation with links to both editions of the current page."""
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / "site" / "layout.html"


def page_layout(kids: bool, route: str) -> str:
    depth = len(route.strip("/").split("/")) if route else 0
    asset_root = "../" * (depth + int(kids))
    staff = asset_root + (route or "index.html")
    child = asset_root + "kids/" + (route or "index.html")
    labels = {
        "MODE": "kids" if kids else "staff",
        "ASSETS": asset_root,
        "SKIP": "ほんぶんへ" if kids else "本文へ",
        "BRAND": "なべのアドオンしゅう" if kids else "なべのアドオン集",
        "SUBTITLE": "マイクラで あそぼう" if kids else "マイクラ統合版のアドオン配布",
        "HOME": "ホーム",
        "HOME_ACTIVE": ' aria-current="page"' if not route else "",
        "CATALOGUE": "アドオンを えらぶ" if kids else "アドオン一覧",
        "HOW": "いれかた" if kids else "ダウンロード手順",
        "HOW_ACTIVE": ' aria-current="page"' if route == "install/" else "",
        "SITE_NAV": "ページを えらぶ" if kids else "サイト案内",
        "FOOT": "なべが つくった、マイクラの ファンサイトです。" if kids else "なべが作った、マインクラフト統合版のファンサイトです。",
        "GITHUB": "GitHub で みる" if kids else "GitHub で見る",
        "READ_AS": "よみかた" if kids else "読み方",
        "STAFF_LINK": staff,
        "KIDS_LINK": child,
        "STAFF_ACTIVE": "" if kids else 'aria-current="page"',
        "KIDS_ACTIVE": 'aria-current="page"' if kids else "",
    }
    layout = TEMPLATE.read_text(encoding="utf-8")
    for key, value in labels.items():
        layout = layout.replace("{{" + key + "}}", value)
    return layout
