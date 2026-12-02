"""Render the Windows installation walk-through using annotated screenshots."""
import json
from html import escape
from pathlib import Path

from showroom import download

DOWNLOAD_NAME = "重ね置き額縁.mcaddon"

WINDOWS_STEPS = [
    ("download-site.svg", "「ダウンロード」を押します", "「重ね置き額縁」の緑のボタンを1回押します。ファイルの保存が終わったら、次へ進んでください。", "緑の「ダウンロード」ボタンを囲んだ赤枠", "サイトの実画面"),
    ("windows-explorer.svg", "黄色いフォルダーを開きます", "画面の下にある黄色いフォルダーを押すと、エクスプローラーが開きます。見つからないときは、Windows キーを押しながら E キーを押してください。", "タスクバーの黄色いフォルダーを囲んだ赤枠", "Windows の説明図"),
    ("windows-folder.svg", "「ダウンロード」を開きます", "左のメニューから「ダウンロード」を選びます。保存先を自分で選んだ場合は、そのフォルダーを開いてください。", "エクスプローラーの左側にある「ダウンロード」を囲んだ赤枠", "Windows の説明図"),
    ("windows-downloads.svg", "「重ね置き額縁」をダブルクリックします", f"「{DOWNLOAD_NAME}」を、マウスの左ボタンですばやく2回押します。パソコンの設定によっては「重ね置き額縁」とだけ表示されます。マイクラが開いたら、取り込みが終わるまでお待ちください。", f"保存した「{DOWNLOAD_NAME}」を囲んだ赤枠", "Windows の説明図"),
]


# Keep button names as the player will see them. The surrounding explanation is written for children.
KIDS_STEPS = {
    "download-site.svg": ("みどりの ボタンを おします", "「ダウンロード」と かいてある みどりの ボタンを 1かい おします。がくぶちの ファイルが パソコンに はいります。", "みどりの「ダウンロード」ボタンが、あかい わくの なかに あります。"),
    "windows-explorer.svg": ("きいろい フォルダーを ひらきます", "がめんの いちばん したに、きいろい いれものの えが あります。そこを おすと、もらった ファイルを さがせます。", "がめんの したに ある きいろい フォルダーです。"),
    "windows-folder.svg": ("「ダウンロード」を おします", "ひだりに ある「ダウンロード」を おします。さっき もらった ファイルは、ふつう ここに はいっています。", "ひだりに ある ダウンロードの ばしょです。"),
    "windows-downloads.svg": ("がくぶちを トントンと 2かい おします", "「重ね置き額縁.mcaddon」を さがします。「重ね置き額縁」とだけ でる ことも あります。おなじ ところを マウスの ひだりで すばやく 2かい おすと、マイクラが ひらきます。", "トントンと おす がくぶちの ファイルです。"),
    "game-play.svg": ("「プレイ」を おします", "マイクラが がくぶちを よみこみ おわったら、まんなかの「プレイ」を おします。ここから あそぶ ばしょを つくれます。", "まんなかの プレイの ボタンです。"),
    "game-worlds.svg": ("あたらしい ワールドを つくります", "これから つくる おへやの ばしょを きめます。みぎの みどりの「新しいワールドを作成」を おします。", "みぎがわの みどりの ボタンです。"),
    "game-create-choice.svg": ("こんどは ひだりうえを おします", "おなじ なまえの ボタンが もう いちど でます。しゃしんと おなじ、ひだりうえの「新しいワールドを作成」を おします。", "ひだりうえの ワールドを つくる ボタンです。"),
    "game-behavior-menu.svg": ("むらさきの しるしを さがします", "ひだりの メニューを したに うごかします。「ビヘイビアーパック」を おすと、がくぶちを うごかす どうぐを えらべます。", "ひだりの メニューの むらさきの しるしです。"),
    "game-available.svg": ("つかえる どうぐを みます", "みぎうえの「利用可能（りようかのう）」を おします。がくぶちの えは ありましたか？ みつかったら つぎへ すすみます。", "みぎうえの、つかえる どうぐを だす ボタンです。"),
    "game-activate.svg": ("がくぶちの「＋」を おします", "がくぶちの えから、みぎへ ゆびで たどってみてください。はしに ある「＋」を おすと、この ワールドで つかえるように なります。", "がくぶちと おなじ れつの、みぎはしの プラスです。"),
    "game-active-tab.svg": ("「使用中」を おします", "「使用中」は「しようちゅう」と よみます。いま つかう どうぐが はいっている ところです。ひだりうえを おして のぞいてみましょう。", "ひだりうえの「使用中」の ボタンです。"),
    "game-behavior-active.svg": ("がくぶちが あるか みます", "「重ね置き額縁（ビヘイビアパック）」が あれば、がくぶちを おいたり、まわしたり できます。あと ひとつ、みためも たしかめましょう。", "つかえるように なった がくぶちの えです。"),
    "game-resource-menu.svg": ("「リソースパック」を おします", "ひだりの メニューを みます。さっきの むらさきの しるしの ひとつ うえが「リソースパック」です。ここには がくぶちの えや かたちが はいっています。", "むらさきの しるしの ひとつ うえです。"),
    "game-resource-active.svg": ("もう ひとつの がくぶちを みつけます", "「使用中」を ひらきます。「ローカル」に がくぶちの えが あれば だいせいこう！ みためも いっしょに はいったので、もう いちど「＋」を おさなくて だいじょうぶです。", "みための がくぶちも「使用中」に はいりました。"),
    "game-create.svg": ("「作成」を おして あそびます", "ひだりを うえまで もどして、みどりの「作成（さくせい）」を おします。ワールドが ひらいたら、かんばんと がくぶちで たんすを つくってみましょう。", "ワールドを はじめる みどりの ボタンです。"),
}


def guide_choices(kids, camera=False):
    frames, cctv = ("かさねおき がくぶち", "ぼうはん カメラ") if kids else ("重ね置き額縁", "防犯カメラ")
    name = "いれかたを えらぶ" if kids else "入れ方を選ぶ"
    frames_url, cctv_url = ("../../../install/", "./") if camera else ("./", "../addons/redstone-cctv/install/")
    return (f'<nav class="guide-choices" aria-label="{name}"><span>{name}</span>'
            f'<a href="{frames_url}" {"" if camera else "aria-current=page"}>{frames}</a>'
            f'<a href="{cctv_url}" {"aria-current=page" if camera else ""}>{cctv}</a></nav>')


def render_install(media: Path, kids=False, camera_available=False) -> str:
    root = "../../" if kids else "../"
    title = "がくぶちの いれかた" if kids else "ダウンロード手順"
    product = "Windows ／ かさねおき がくぶち" if kids else "Windows 版 ／ 重ね置き額縁"
    intro = ("マイクラの とうごうばんを つかいます。しゃしんの <strong>あかい わく</strong>と おなじ ばしょを さがして、ひとつずつ すすんでください。"
             if kids else "Windows でマイクラ統合版を開ける方は、ここから始められます。押す場所と確認する場所を、写真の<strong>赤い枠</strong>で示しています。")
    note = ("しゃしんを おすと おおきく なります。きいろい フォルダーの ところは Windows の えです。マイクラの ところは ほんものの ゲームの しゃしんです。"
            if kids else "フォルダーの操作は Windows の説明図で、ゲームの操作は Mac で撮影した統合版の画面でご案内します。画像を押すと拡大できます。")
    groups = [("files", "ファイルを もらう" if kids else "ファイルを開く"), ("world", "あそぶ ばしょを つくる" if kids else "ワールドの設定を開く"), ("packs", "がくぶちを つかえるように する" if kids else "パックを有効にする")]
    steps = {"files": list(WINDOWS_STEPS), "world": [], "packs": []}
    for entry in json.loads((media / "game-steps.json").read_text()):
        steps[entry["group"]].append((entry["file"], entry["title"], entry["text"], entry["alt"], "統合版の実機画面"))
    body = [f'''<div class="install-guide shell"><nav class="crumb" aria-label="現在地"><a href="../">ホーム</a>　/　{title}</nav>
{guide_choices(kids) if camera_available else ""}
<header class="install-heading"><p class="product-label">{product}</p><h1>{title}</h1><p>{intro}</p>
{download(DOWNLOAD_NAME, root)}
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
    finish = "がくぶちと いしの ハーフブロックを もって、たんすの とってを つくってみましょう。" if kids else "「使用中」に重ね置き額縁のビヘイビアパックとリソースパックがそろっていれば、このワールドで遊べます。"
    furniture = "たんすを つくってみる" if kids else "最初の家具のつくり方を見る"
    body.append(f'<section class="guide-done"><h2>{done}</h2><p>{finish}</p><a href="../addons/stacked-frames/">{furniture} →</a></section></div>')
    return ''.join(body)
