"""漢字版とひらがな版に共通のレイアウトを作ります。"""
import re
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / "site" / "layout.html"


def page_layout(kids: bool, route: str, config: dict) -> str:
    depth = len(route.strip("/").split("/")) if route else 0
    asset_root = "../" * (depth + int(kids))
    staff = asset_root + (route or "index.html")
    child = asset_root + "kids/" + (route or "index.html")
    # サイトトークンは設置用の公開識別子です。管理用の認証情報は受け付けません。
    token = config.get("cloudflare_site_token", "")
    if not isinstance(token, str) or (token and not re.fullmatch(r"[0-9a-fA-F]{32}", token)):
        raise ValueError("cloudflare_site_token には設置用の32桁の16進数か空文字列を指定してください。")
    notice = ("どの ページが なんかい ひらかれたかを かぞえています。" if kids else
              "ページの閲覧数を、Cookieを使わずに集計しています。")
    labels = {
        "ANALYTICS": (f'<script defer src="{asset_root}analytics.js" data-site-token="{token.lower()}"></script>'
                      if token else ""),
        "ANALYTICS_NOTICE": f" {notice}" if token else "",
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
