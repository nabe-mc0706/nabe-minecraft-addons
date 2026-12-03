"""Render the Windows installation walk-through using annotated screenshots."""
import json
from html import escape
from pathlib import Path

DOWNLOAD_NAME = "重ね置き額縁.mcaddon"

WINDOWS_STEPS = [
    ("download-site.svg", "好きなアドオンを選んでダウンロードします", "一覧から遊びたいアドオンを選び、そのアドオンの「ダウンロード」を押します。あとで同じ名前を探すので、選んだアドオンの名前を覚えておいてください。", "緑の「ダウンロード」ボタンを囲んだ赤枠", "サイトの実画面"),
    ("windows-explorer.svg", "黄色いフォルダーを開きます", "画面の下にある黄色いフォルダーを押すと、エクスプローラーが開きます。見つからないときは、Windows キーを押しながら E キーを押してください。", "タスクバーの黄色いフォルダーを囲んだ赤枠", "Windows の説明図"),
    ("windows-folder.svg", "「ダウンロード」を開きます", "左のメニューから「ダウンロード」を選びます。保存先を自分で選んだ場合は、そのフォルダーを開いてください。", "エクスプローラーの左側にある「ダウンロード」を囲んだ赤枠", "Windows の説明図"),
    ("windows-downloads.svg", "選んだアドオンのファイルを開きます", "保存したファイルをダブルクリックします。名前の最後にある「.mcaddon」は、パソコンの設定によっては表示されません。マイクラが開いたら、取り込みが終わるまでお待ちください。", f"保存した「{DOWNLOAD_NAME}」を囲んだ赤枠", "Windows の説明図"),
]


# Keep button names as the player will see them. The surrounding explanation is written for children.
KIDS_STEPS = {
    "download-site.svg": ("すきな アドオンを えらびます", "いちらんで あそびたい アドオンを みつけたら、その「ダウンロード」を おします。あとで また さがすので、なまえを おぼえて おきましょう。", "みどりの「ダウンロード」ボタンが、あかい わくの なかに あります。"),
    "windows-explorer.svg": ("きいろい フォルダーを ひらきます", "がめんの いちばん したに、きいろい いれものの えが あります。そこを おすと、もらった ファイルを さがせます。", "がめんの したに ある きいろい フォルダーです。"),
    "windows-folder.svg": ("「ダウンロード」を おします", "ひだりに ある「ダウンロード」を おします。さっき もらった ファイルは、ふつう ここに はいっています。", "ひだりに ある ダウンロードの ばしょです。"),
    "windows-downloads.svg": ("えらんだ ファイルを ひらきます", "さっき えらんだ アドオンと おなじ なまえを さがします。おなじ ところを マウスの ひだりで すばやく 2かい おすと、マイクラが ひらきます。", "トントンと おす がくぶちの ファイルです。"),
    "game-play.svg": ("「プレイ」を おします", "マイクラが アドオンを よみこみ おわったら、まんなかの「プレイ」を おします。ここから あそぶ ばしょを つくれます。", "まんなかの プレイの ボタンです。"),
    "game-worlds.svg": ("あたらしい ワールドを つくります", "みぎの みどりの「新しいワールドを作成」を おします。", "みぎがわの みどりの ボタンです。"),
    "game-create-choice.svg": ("こんどは ひだりうえを おします", "おなじ なまえの ボタンが もう いちど でます。しゃしんと おなじ、ひだりうえの「新しいワールドを作成」を おします。", "ひだりうえの ワールドを つくる ボタンです。"),
    "game-behavior-menu.svg": ("むらさきの しるしを さがします", "ひだりの メニューを したに うごかします。「ビヘイビアーパック」を おすと、ワールドで つかう パックを えらべます。", "ひだりの メニューの むらさきの しるしです。"),
    "game-available.svg": ("つかえる どうぐを みます", "みぎうえの「利用可能（りようかのう）」を おします。さっき えらんだ アドオンの なまえを さがしましょう。", "みぎうえの、つかえる どうぐを だす ボタンです。"),
    "game-activate.svg": ("えらんだ パックの「＋」を おします", "えらんだ なまえから、みぎへ ゆびで たどってみてください。はしに ある「＋」を おすと、この ワールドで つかえるように なります。", "がくぶちと おなじ れつの、みぎはしの プラスです。"),
    "game-active-tab.svg": ("「使用中」を おします", "「使用中」は「しようちゅう」と よみます。いま つかう どうぐが はいっている ところです。ひだりうえを おして のぞいてみましょう。", "ひだりうえの「使用中」の ボタンです。"),
    "game-behavior-active.svg": ("えらんだ なまえを たしかめます", "「使用中」の なかに えらんだ なまえが あれば、じゅんびが できています。あと ひとつ、みためも たしかめましょう。", "つかえるように なった がくぶちの えです。"),
    "game-resource-menu.svg": ("「リソースパック」を おします", "ひだりの メニューを みます。さっきの むらさきの しるしの ひとつ うえが「リソースパック」です。ここには アドオンの えや かたちが はいっています。", "むらさきの しるしの ひとつ うえです。"),
    "game-resource-active.svg": ("みための パックも たしかめます", "「使用中」を ひらきます。えらんだ アドオンの なまえが あれば だいせいこう！ まだ ない ときは「利用可能」で おなじ なまえを さがして「＋」を おします。", "みための がくぶちも「使用中」に はいりました。"),
    "game-create.svg": ("「作成」を おして あそびます", "ひだりを うえまで もどして、みどりの「作成（さくせい）」を おします。ワールドが ひらいたら、えらんだ アドオンで あそんでみましょう。", "ワールドを はじめる みどりの ボタンです。"),
}


def render_install(media: Path, kids=False) -> str:
    root = "../../" if kids else "../"
    title = "アドオンの いれかた" if kids else "ダウンロード手順"
    product = "Windows ／ マイクラ とうごうばん" if kids else "Windows 版 ／ マイクラ統合版"
    intro = ("しゃしんでは「重ね置き額縁」を えらんで います。じぶんの がめんでは、あそびたい アドオンの なまえを さがしましょう。しゃしんの <strong>あかい わく</strong>と おなじ ばしょを さがして、ひとつずつ すすんでください。"
             if kids else "画像では「重ね置き額縁」を例にしています。ご自身の画面では、選んだアドオンの名前を探してください。押す場所と確認する場所を、写真の<strong>赤い枠</strong>で示しています。")
    note = ("しゃしんを おすと おおきく なります。きいろい フォルダーの ところは Windows の えです。マイクラの ところは ほんものの ゲームの しゃしんです。"
            if kids else "フォルダーの操作は Windows の説明図で、ゲームの操作は Mac で撮影した統合版の画面でご案内します。画像を押すと拡大できます。")
    groups = [("files", "ファイルを もらう" if kids else "ファイルを開く"), ("world", "あそぶ ばしょを つくる" if kids else "ワールドの設定を開く"), ("packs", "アドオンを つかえるように する" if kids else "パックを有効にする")]
    steps = {"files": list(WINDOWS_STEPS), "world": [], "packs": []}
    for entry in json.loads((media / "game-steps.json").read_text()):
        steps[entry["group"]].append((entry["file"], entry["title"], entry["text"], entry["alt"], "統合版の実機画面"))
    body = [f'''<div class="install-guide shell"><nav class="crumb" aria-label="現在地"><a href="../">ホーム</a>　/　{title}</nav>
<header class="install-heading"><p class="product-label">{product}</p><h1>{title}</h1><p>{intro}</p>
<a class="download" href="../#list">{"すきな アドオンを えらぶ" if kids else "一覧からアドオンを選ぶ"} →</a>
<p class="capture-note">{note}</p></header><nav class="guide-jumps" aria-label="{'もくじ' if kids else '手順の目次'}">''']
    body.extend(f'<a href="#{key}">{label} ↓</a>' for key, label in groups)
    body.append('</nav>')
    number = 0
    for key, label in groups:
        body.append(f'<section class="instruction-group" id="{key}"><h2>{label}</h2><ol start="{number + 1}">')
        for filename, heading, text, alt, source in steps[key]:
            if not (media / filename).is_file():
                raise FileNotFoundError(media / filename)
            number += 1
            if kids:
                heading, text, alt = KIDS_STEPS[filename]
                source = "マイクラの しゃしん" if filename.startswith("game-") else ("サイトの しゃしん" if filename.startswith("download-site") else "Windows の え")
            url = root + "guide-media/" + escape(filename, quote=True)
            step = ("その " if kids else "手順 ") + str(number)
            zoom = "おおきく みる" if kids else "画像を大きく見る"
            body.append(f'''<li class="instruction" id="step-{number}"><div class="instruction-text"><p class="step-number">{step}</p>
<h3>{escape(heading)}</h3><p>{escape(text)}</p></div>
<figure><a href="{url}" target="_blank" rel="noopener" aria-label="{step}　{zoom}"><img src="{url}" alt="{escape(alt, quote=True)}" loading="lazy"></a>
<figcaption>{source}<a href="{url}" target="_blank" rel="noopener">{zoom} ↗</a></figcaption></figure></li>''')
        body.append('</ol></section>')
    done = "あそぶ じゅんびが できました！" if kids else "これで準備完了です！"
    finish = "ワールドが ひらいたら、えらんだ アドオンの ページで あそびかたを みてみましょう。" if kids else "ワールドが開いたら、選んだアドオンの紹介ページにある遊び方をお試しください。"
    catalogue = "アドオンの いちらんへ" if kids else "アドオン一覧へ"
    body.append(f'<section class="guide-done"><h2>{done}</h2><p>{finish}</p><a href="../#list">{catalogue} →</a></section></div>')
    return ''.join(body)
