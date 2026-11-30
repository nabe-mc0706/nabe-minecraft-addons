"""Render the Windows installation walk-through using annotated screenshots."""
import json
from html import escape
from pathlib import Path

DOWNLOAD_NAME = "重ね置き額縁.mcaddon"

WINDOWS_STEPS = [
    ("download-site.svg", "「無料でダウンロード」を押します", "「重ね置き額縁」の下にある緑のボタンを1回押します。ファイルの保存が終わったら、次へ進んでください。", "配布サイトの緑のダウンロードボタンを囲んだ赤枠", "サイトの実画面"),
    ("windows-explorer.svg", "黄色いフォルダーを開きます", "画面の下にある黄色いフォルダーを押すと、エクスプローラーが開きます。見つからないときは、Windows キーを押しながら E キーを押してください。", "タスクバーの黄色いフォルダーを囲んだ赤枠", "Windows の説明図"),
    ("windows-folder.svg", "「ダウンロード」を開きます", "左のメニューから「ダウンロード」を選びます。保存先を自分で選んだ場合は、そのフォルダーを開いてください。", "エクスプローラーの左側にある「ダウンロード」を囲んだ赤枠", "Windows の説明図"),
    ("windows-downloads.svg", "「重ね置き額縁」をダブルクリックします", f"「{DOWNLOAD_NAME}」を、マウスの左ボタンですばやく2回押します。パソコンの設定によっては「重ね置き額縁」とだけ表示されます。マイクラが開いたら、取り込みが終わるまでお待ちください。", f"保存した「{DOWNLOAD_NAME}」を囲んだ赤枠", "Windows の説明図"),
]


def render_install(media: Path) -> str:
    steps = {"files": list(WINDOWS_STEPS), "world": [], "packs": []}
    for entry in json.loads((media / "game-steps.json").read_text()):
        steps[entry["group"]].append((entry["file"], entry["title"], entry["text"], entry["alt"], "統合版の実機画面"))
    groups = [("files", "ファイルを開く"), ("world", "ワールドの設定を開く"), ("packs", "パックを有効にする")]
    body = [f'''<div class="install-guide shell"><nav class="crumb" aria-label="現在地"><a href="../">ホーム</a>　/　ダウンロード手順</nav>
<header class="install-heading"><p class="product-label">Windows 版 ／ 重ね置き額縁</p><h1>ダウンロード手順</h1>
<p>Windows でマイクラ統合版を開ける方は、ここから始められます。押す場所と確認する場所を、写真の<strong>赤い枠</strong>で示しています。</p>
<a class="download" href="../downloads/{DOWNLOAD_NAME}" download="{DOWNLOAD_NAME}">↓　重ね置き額縁をダウンロード</a>
<p class="capture-note">フォルダーの操作は Windows の説明図で、ゲームの操作は Mac で撮影した統合版の画面でご案内します。画像を押すと拡大できます。</p></header>
<nav class="guide-jumps" aria-label="手順の目次">''']
    body.extend(f'<a href="#{key}">{label} ↓</a>' for key, label in groups)
    body.append('</nav>')
    number = 0
    for key, label in groups:
        body.append(f'<section class="instruction-group" id="{key}"><h2>{label}</h2><ol start="{number + 1}">')
        for filename, title, text, alt, source in steps[key]:
            if not (media / filename).is_file():
                raise FileNotFoundError(media / filename)
            number += 1
            url = "../guide-media/" + escape(filename, quote=True)
            body.append(f'''<li class="instruction"><div class="instruction-text"><p class="step-number">手順 {number}</p>
<h3>{escape(title)}</h3><p>{escape(text)}</p></div>
<figure><a href="{url}" target="_blank" rel="noopener" aria-label="手順{number}の画像を大きく見る"><img src="{url}" alt="{escape(alt, quote=True)}" loading="lazy"></a>
<figcaption>{source}<a href="{url}" target="_blank" rel="noopener">画像を大きく見る ↗</a></figcaption></figure></li>''')
        body.append('</ol></section>')
    body.append('''<section class="guide-done"><h2>これで準備完了です！</h2><p>「使用中」に重ね置き額縁のビヘイビアパックとリソースパックがそろっていれば、このワールドで遊べます。</p><a href="../addons/stacked-frames/">最初の家具のつくり方を見る →</a></section></div>''')
    return ''.join(body)
