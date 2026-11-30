"""Render the Windows installation walk-through using annotated screenshots."""
import json
from html import escape
from pathlib import Path

WINDOWS_STEPS = [
    ("download-site.svg", "無料でダウンロードを押す", "「重ね置き額縁」のカードにある緑のボタンを1回押そう。ファイルの保存が終わるまで待ってね。", "配布サイトの緑のダウンロードボタンを囲んだ赤枠", "サイトの実画面"),
    ("windows-explorer.svg", "黄色いフォルダーを押す", "画面の下にある黄色いフォルダーの絵を押そう。見つからないときは、キーボードの Windows キーを押しながら E を押しても開けるよ。", "Windowsのタスクバーにあるエクスプローラーの場所", "Windowsの説明図"),
    ("windows-folder.svg", "ダウンロードを開く", "左のメニューの「ダウンロード」を1回押そう。保存する場所を自分で選んだ人は、そのフォルダーを開いてね。", "エクスプローラーの左側にあるダウンロードを囲んだ赤枠", "Windowsの説明図"),
    ("windows-downloads.svg", "ファイルをすばやく2回押す", "stacked-frames.mcaddon をマウスの左ボタンでダブルクリックしよう。最後の .mcaddon が表示されていないときは「stacked-frames」を探してね。マイクラが開いたら、取り込みが終わるまで待とう。", "ダウンロードしたファイル stacked-frames.mcaddon の行", "Windowsの説明図"),
]


def render_install(media: Path) -> str:
    steps = {"files": list(WINDOWS_STEPS), "world": [], "packs": []}
    for entry in json.loads((media / "game-steps.json").read_text()):
        steps[entry["group"]].append((entry["file"], entry["title"], entry["text"], entry["alt"], "統合版の実機画面"))
    groups = [("files", "ファイルを開く"), ("world", "ワールドの設定を開く"), ("packs", "パックを有効にする")]
    body = ['''<div class="install-guide shell"><nav class="crumb" aria-label="現在地"><a href="../">ホーム</a>　/　ダウンロード手順</nav>
<header class="install-heading"><p class="product-label">Windows 版 ／ 重ね置き額縁</p><h1>ダウンロード手順</h1>
<p>Windows にマイクラ統合版が入っていれば準備できたよ。<strong>赤い枠</strong>の中を、上から順番に押してみよう。</p>
<a class="download" href="../downloads/stacked-frames.mcaddon" download>↓　重ね置き額縁をダウンロード</a>
<p class="capture-note">フォルダーの画面は Windows の説明図です。ゲームの画面はこのMacで撮影したマイクラ統合版です。画面が小さいときは、写真を押すと大きく見られます。</p></header>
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
<figure><a href="{url}" target="_blank" rel="noopener" aria-label="{escape(title, quote=True)}の画像を大きく見る"><img src="{url}" alt="{escape(alt, quote=True)}" loading="lazy"></a>
<figcaption>{source}<a href="{url}" target="_blank" rel="noopener">画像を大きく見る ↗</a></figcaption></figure></li>''')
        body.append('</ol></section>')
    body.append('''<section class="guide-done"><h2>これで準備完了！</h2><p>「使用中」に額縁のビヘイビアパックとリソースパックが両方あれば、このワールドで遊べるよ。</p><a href="../addons/stacked-frames/">最初の家具をつくってみよう →</a></section></div>''')
    return ''.join(body)
