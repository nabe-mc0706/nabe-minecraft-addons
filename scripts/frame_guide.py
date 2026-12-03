"""Build the illustrated explanation from the same source files offered for download."""

from functools import lru_cache
from html import escape
from pathlib import Path
from urllib.parse import quote

PACK = Path(__file__).resolve().parents[1] / "addons" / "stacked-frames"
MAIN = "BP/scripts/main.js"
ANIMATION = "RP/animations/frame.animation.json"
BLOCKS = "https://raw.githubusercontent.com/Mojang/bedrock-samples/15701fa9c13923f12662984c32c124327e40e3d3/metadata/vanilladata_modules/mojang-blocks.json"
STATES = "https://learn.microsoft.com/ja-jp/minecraft/creator/reference/content/blockreference/examples/intrinsicblockstateslist?view=minecraft-bedrock-stable"
JAVA = "https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-5#:~:text=item_frame%20and%20glow_item_frame"

# Verified against the complete minecraft:frame entry in mojang-blocks.json (lines 9477–9492).
FRAME_RECORD = """{
  "name": "minecraft:frame",
  "properties": [
    { "name": "facing_direction" },
    { "name": "item_frame_map_bit" },
    { "name": "item_frame_photo_bit" }
  ],
  "raw_id": 199,
  "serialization_id": "tile.frame"
}"""

# Each explanation points at an original source line, including its exact file and line number.
# The identifying fragment also stops the build if a later pack revision moves that instruction.
EXCERPTS = {
    "input": (
        MAIN, "看板を押したときの処理", "がくぶちを もって おしたとき",
        [
            (755, "if (frameItem(item))", "手に持っているものが、通常の額縁か輝く額縁かを調べます。", "てに もっているのが がくぶちか、しらべます。"),
            (756, "event.cancel", "該当したときだけ、ゲームがこの操作に続けて行う標準の処理を止めます。", "がくぶちの ときは、いつもの おきかたを ここで とめます。"),
            (757, "event.isFirstEvent", "押し続けても、額縁を置く処理は最初の1回だけ通します。", "おしっぱなしでも、はじめの 1かいだけ うけとります。"),
            (758, "placementSite", "押したブロックと面から、額縁を付けるマスと向きを求めます。", "どこに、どの むきで つけるかを しらべます。"),
            (759, "system.run(", "付ける場所が見つかったら、ワールドを変更できるタイミングで設置処理を呼びます。", "つけられる ばしょなら、そこに がくぶちを おく じゅんびを します。"),
        ],
    ),
    "mount": (
        MAIN, "支えと取り付け面の確認", "おなじ ところを たしかめる",
        [
            (182, "siteWithSupport", "その位置に額縁を置けて、後ろに支えるブロックがあるか、設置の直前にもう一度確かめます。", "うしろに ささえが あるか、つける まえに もういちど みます。"),
            (183, "mountOf(frame) === face", "同じマスを使う専用額縁のうち、同じ面に付いたものがあれば、追加をやめます。", "おなじ マスの おなじ めんに がくぶちが あれば、これいじょう ふやしません。"),
        ],
    ),
    "spawn": (
        MAIN, "壁に沿って専用の額縁を作る処理", "かんばんの まえに わくを つくる",
        [
            (155, "faces[face], -0.525", "手前のマスの中心から壁に向かって、額縁の基準点を0.525ブロックずらします。", "がくぶちの ばしょを きめる しるしを、かべの ほうへ すこし ずらします。"),
            (160, "dimension.spawnEntity(FRAME", "この位置にアドオン専用の額縁を作ります。FRAME は wallframe:frame を指します。", "きめた ところに、この アドオンの がくぶちを つくります。"),
            (161, "spawnEvent:", "面に合う当たり判定を選び、額縁を作るときの向きを0度に指定します。", "つけた めんに あわせて、おしたときに あたる ところを きめます。"),
            (162, "});", "ここで額縁を作る指示が終わり、できた額縁を frame として扱えます。", "ここまでで、がくぶちが ひとつ できあがります。"),
        ],
    ),
    "item": (
        MAIN, "保存が済んでから表示する処理", "いしを しまってから、みえる ように する",
        [
            (522, "getItem().clone()", "手に持っているアイテムを、名前などの情報ごと複製します。", "てに もっている アイテムを、なまえも いっしょに うつします。"),
            (523, "display.amount = 1", "まとめて持っていても、額縁に入れるのは1個です。", "たくさん もっていても、かざるのは ひとつです。"),
            (525, "items.setItem(0, display)", "額縁が持つ一つの収納欄に、そのアイテムを保存します。", "がくぶちの なかに、その アイテムを しまいます。"),
            (526, "consume(player, slot)", "サバイバルでは手元から1個減らします。クリエイティブでは手元の数を保ちます。", "サバイバルでは、てに もっている かずが ひとつ へります。"),
            (532, "renderItem(frame, display, player)", "保存できたアイテムを描く処理に渡します。石の形をどう見せるかは、ここから先の仕事です。", "しまった アイテムが みえる ように、かたちを えがきます。"),
        ],
    ),
    "rotation": (
        MAIN, "八つの向きを順にたどる処理", "おす たびに むきが かわる ひみつ",
        [
            (502, "% 8", "今の向きの番号に1を足し、8で割った余りを使います。7の次の番号は0です。", "つぎの むきの ばんごうを えらびます。7の つぎは 0です。"),
            (503, "setProperty(ROTATION, rotation)", "選んだ番号を額縁に保存します。リソースパックがその番号を読んで描きます。", "えらんだ ばんごうを おぼえて、その むきで アイテムを みせます。"),
        ],
    ),
    "map": (
        MAIN, "地図を持って空の額縁を押したときの処理", "ちずで からの わくを おしたとき",
        [
            (512, "itemType === FILLED_MAP", "額縁を押したとき、手元のアイテムが記入済みの地図なら、この処理に進みます。", "ちずで おしたときに、ここへ すすみます。"),
            (513, "mapSurface(frame)", "標準額縁に使える空気のマスか水源かを調べます。", "ちずを はる ばしょが あるか みます。"),
            (515, "openMapFrame", "同じ向き・同じ種類の標準額縁に切り替えます。この段階ではまだ地図は手元にあります。", "いつもの わくを よういします。ちずは まだ てに あります。"),
            (516, "setActionBar", "同じ額縁をもう一度押す案内を表示します。次の操作でゲームが元の地図を受け取ります。", "つぎの ひとおしで ちずを はれます。"),
        ],
    ),
    "recovery": (
        "BP/scripts/frame-recovery.js", "中身を元の収納欄から持ち物へ移す処理", "かざった ものが てに もどる ところ",
        [
            (26, "return 'full'", "必要な空き枠を確保できた額縁から回収します。", "もちものに あきが あれば、かたづけを はじめます。"),
            (33, "source.moveItem", "額縁の収納欄からプレイヤーの空き枠へ、名前や耐久値を持ったアイテムそのものを移します。", "なかの ものを、なまえごと もちものへ うつします。"),
            (47, "source.moveItem", "通常・発光の種類を引き継いだ額縁も空き枠に渡します。", "わくも ひとつ、もちものに もどります。"),
            (49, "remove(frame)", "両方の受け渡しが終わった時点で、置かれていた専用額縁を撤去します。", "わたしおえたので、そこに あった わくを かたづけます。"),
        ],
    ),
}


@lru_cache(maxsize=None)
def source_lines(path):
    return (PACK / path).read_text(encoding="utf-8-sig").splitlines()


def source_url(path, number):
    return f"../source/?file={quote(path, safe='/')}#L{number}"


def annotated_excerpt(key, kids=False):
    path, adult_title, child_title, rows = EXCERPTS[key]
    parts = []
    for number, expected, adult, child in rows:
        line = source_lines(path)[number - 1].strip()
        if expected not in line:
            raise ValueError(f"{path}:{number} の解説と配布ソースの行をご確認ください。")
        parts.append(
            f'<li><div class="fg-instruction"><a href="{source_url(path, number)}" '
            f'aria-label="{escape(path)} の {number} 行目">{number}</a>'
            f'<code>{escape(line)}</code></div><p>{escape(child if kids else adult)}</p></li>'
        )
    label = "ゲームの コードを のぞく" if kids else "配布版のコード"
    expanded = " open" if key == "spawn" and not kids else ""
    return (
        f'<details class="fg-source"{expanded}><summary>{label}'
        f'<span>{escape(child_title if kids else adult_title)}</span></summary>'
        f'<p class="fg-filename">{escape(path)}'
        f'　{"すうじを おすと、その ぎょうが ひらきます。" if kids else "行番号から、解説付きのソース全文を開けます。"}</p>'
        f'<ul class="fg-lines">{"".join(parts)}</ul></details>'
    )


def stages(kids, asset_root):
    entries = (
        ("tech-sign", "壁にオークの看板を付けます", "かべに かんばんを つけます"),
        ("tech-frame", "看板と同じ面に額縁を重ねます", "かんばんに がくぶちを かさねます"),
        ("tech-handle", "滑らかな石のハーフブロックを取っ手にします", "いしを ひとつ いれると、とってに みえます"),
    )
    images = []
    for i, (file, adult, child) in enumerate(entries, 1):
        title = child if kids else adult
        url = f"{asset_root}guide-media/{file}.svg"
        images.append(
            f'<li><figure><a href="{url}" aria-label="{title}の写真を大きく見る">'
            f'<img src="{url}" alt="{title}" width="640" height="480"></a>'
            f'<figcaption><b aria-hidden="true">{i}</b>{title}</figcaption></figure></li>'
        )
    return f'<ol class="fg-shots" aria-label="{"とってが できるまで" if kids else "ゲーム内で取っ手ができるまで"}">{"".join(images)}</ol>'


def rotation_photos(kids, asset_root):
    labels = (
        ("tech-handle", "回す前の取っ手", "まわす まえ"),
        ("tech-turned", "1回押した後の取っ手（45度）", "1かい おした あと（45ど）"),
    )
    photos = []
    for filename, adult, child in labels:
        label = child if kids else adult
        url = f"{asset_root}guide-media/{filename}.svg"
        photos.append(f'<figure><a href="{url}"><img src="{url}" alt="{label}" '
                      f'width="640" height="480" loading="lazy"></a><figcaption>{label}</figcaption></figure>')
    return '<div class="fg-rotation-photos">' + "".join(photos) + '</div>'


def mount_diagram(kids):
    title = "うえから みた、かべと がくぶちの ばしょ" if kids else "壁を上から見た断面図"
    wall = "かべ" if kids else "壁"
    cell = "かんばんの マス" if kids else "看板があるマス"
    anchor = "がくぶちの しるし" if kids else "額縁の基準点"
    center = "マスの まんなか" if kids else "マスの中心"
    caption = ("みどりの まるは、がくぶちの ばしょを おぼえる しるしです。かべの なかに すこしだけ はいっています。"
               if kids else "緑の点がコードの location です。マスの中心から壁までの0.5ブロックと、壁に入る0.025ブロックを合わせた位置です。")
    return f'''<figure class="fg-mount"><figcaption>{title}</figcaption>
<svg viewBox="0 0 400 130" role="img" aria-label="{title}。{caption}" xmlns="http://www.w3.org/2000/svg">
<rect x="0" y="4" width="160" height="80" fill="#d3c4ab"/>
<rect x="160" y="4" width="240" height="80" fill="#eaf0e8"/>
<path d="M160 4V84" stroke="#6d634f" stroke-width="2"/>
<g fill="#273e32" font-size="16"><text x="16" y="32">{wall}</text><text x="176" y="32">{cell}</text></g>
<path d="M280 58H154" stroke="#31644c" stroke-dasharray="4 3"/>
<path d="M154 64V79L119 100H16 M280 64V100H374" fill="none" stroke="#586c5e" stroke-width="1.5"/>
<circle cx="154" cy="58" r="4.5" fill="#12643c"/><circle cx="280" cy="58" r="4.5" fill="white" stroke="#31483b" stroke-width="2"/>
<g fill="#213d2e" font-size="15" font-weight="650"><text x="16" y="121">{anchor}</text><text x="389" y="121" text-anchor="end">{center}</text></g>
</svg><p>{caption}</p></figure>'''


def evidence(kids):
    heading = "マイクラが がくぶちに つけた なまえを みる" if kids else "公式データで額縁の定義を確認する（このページ内）"
    intro = ("いつもの がくぶちの なまえは minecraft:frame です。どちらを むいているか、ちずや しゃしんが はいっているかを おぼえています。"
             if kids else
             "標準の額縁は minecraft:frame というブロックです。Mojang のブロック一覧から額縁1件分を抜き出し、改行を整えました。")
    field_notes = (
        ("facing_direction", "がくぶちの むきです。", "向きです。公開データでは、六つの向きを0～5の整数で表します。"),
        ("item_frame_map_bit", "ちずが はいっているかを あらわします。", "地図が入っていると true、入っていないと false です。"),
        ("item_frame_photo_bit", "しゃしんが はいっているかを あらわします。", "写真が入っているかどうかも、同じ二つの値で記録します。"),
    )
    definitions = "".join(
        f"<div><dt><code>{key}</code></dt><dd>{child if kids else adult}</dd></div>"
        for key, child, adult in field_notes
    )
    return f"""<details id="frame-definition"><summary>{heading}</summary><p>{intro}</p>
<dl class="fg-fields">{definitions}</dl>
<pre class="fg-record" tabindex="0"><code>{escape(FRAME_RECORD)}</code></pre>
<p class="fg-origin">Mojang · mojang-blocks.json · 15701fa · 9477–9492 行</p>
<p><a href="{BLOCKS}">{"もとの データを ひらく" if kids else "公式の元データ全体を開く（JSON）"}</a>　<a href="{STATES}">{"ちずと しゃしんの こうしき せつめい" if kids else "地図と写真の状態を公式資料で確認する"}</a></p></details>"""


def adult_article(asset_root):
    return f"""
<section id="standard"><h2>標準の額縁が看板と同じ面に置けない理由</h2>
<p>壁に付けた看板は薄く見えますが、統合版では壁の手前の1マスを使うブロックです。標準の額縁も同じマスを使います。そのため、看板の正面を狙っても、そこに二つ目のブロックは置けません。</p>
<p>看板の定義はゲーム標準のままです。このアドオンで追加したのは <code>wallframe:frame</code> という専用の額縁です。ゲーム内で独立した物体（エンティティ）として扱うため、看板のブロックをその場に残したまま、額縁を重ねられます。</p>
{evidence(False)}</section>
<section id="layers"><h2>壁を押した1回を、額縁の設置につなげます</h2>
<p>額縁を手に持って看板を押すと、通常の操作が実行される直前にアドオンがその操作を受け取ります。壁付きの看板から向きを読み、後ろに支えがあるか、同じ場所の同じ面に額縁がないかを確かめます。長押しで何枚も付くことも防ぎます。</p>
{annotated_excerpt("input")}{annotated_excerpt("mount")}
<h3>なぜ 0.525 ブロックずらすのでしょうか</h3>
<p>額縁を置くマスの中心から壁の表面までは0.5ブロックです。そこで、壁に向かって0.525ブロックずらし、額縁の基準点だけを壁の内側に0.025ブロック入れます。額縁は壁の手前に見えますが、後からブロックを置くときには、手前のマスに基準点が残りません。</p>
{mount_diagram(False)}
{annotated_excerpt("spawn")}</section>
<section id="contents"><h2>石のハーフブロックは、額縁の中にあります</h2>
<p>額縁には一つだけ収納欄があります。手に持った石を1個分そこに保存してから、ビヘイビアパックが種類に合った形を選び、リソースパックが額縁の内側に描きます。取り出すときに受け取るのは、この収納欄に入っていたアイテムです。支えが壊れたときも、ドロップが有効なら、額縁と中身を地面に出してから本体を撤去します。途中で失敗して本体が残った場合は、今回のドロップを取り消し、元の品物を収納欄に残します。</p>
<p><a href="{source_url('BP/entities/frame.json', 708)}">額縁の収納欄の定義</a></p>
{annotated_excerpt("item")}</section>
<section id="turn"><h2>額縁を押すと、中身だけが45度回ります</h2>
<p>額縁を壁に付けた面と、中のアイテムの向きは別々に記録しています。中身が入った額縁を使うと、向きの番号が <strong>0 → 1 → … → 7 → 0</strong> と一つ進みます。リソースパックはこの番号を45倍して角度を求めるので、看板を付けたまま取っ手の傾きだけを変えられます。下の写真で、横向きの取っ手が1回分の回転で右下がりになる様子を見比べられます。</p>
{rotation_photos(False, asset_root)}{annotated_excerpt("rotation")}<p><a href="{source_url(ANIMATION, 30)}">リソースパックで角度を計算する行を見る</a></p></section>
<section id="map"><h2>地図には、ゲーム標準の額縁を使います</h2>
<p>記入済みの地図を選び、空の専用額縁を1回押します。飾り面が空気か水源なら、同じ向きの標準額縁に切り替わります。地図はまだ手元にあります。案内が出たら同じ額縁をもう1回押してください。統合版がその地図を受け取って地形を描きます。ロックしていない同じ地図のコピーを持って歩き、地形の記録が更新されると、額縁の絵にも反映されます。</p>
<p>取っ手の例では、同じマスを看板が使っています。ここに標準額縁を置くと看板の場所を取ってしまうので、地図を貼るときは、正面が空いた別の面を使います。</p>
{annotated_excerpt("map")}</section>
<section id="existing"><h2>標準額縁を移したいときは、ブラシで1個を指定します</h2>
<p>ワールドを開いたあとも、元から置いてある標準額縁は普通に使えます。重ね置きしたい場所があれば、ブラシを持ち、しゃがんでその額縁を使ってください。アドオンが一時的なコピーの信号をコンパレーターで測り、中に飾った品物と回転を専用額縁に移します。元の額縁に設置者の記録はありません。共有ワールドでは展示を管理している人が操作してください。</p>
<p>地図・写真の入った額縁と、背後のコンパレーターに信号を送る額縁はそのまま使えます。すでに設置されていた測定用の一時ブロックは、その場所が読み込まれると片づけます。</p>
<p><a href="{source_url('BP/scripts/migration.js', 227)}">ブラシ操作の判定</a>　<a href="{source_url('BP/scripts/migration.js', 131)}">信号から回転を読み取る処理</a></p></section>
<section id="packup"><h2>パックを外す前に、ハサミで額縁と中身を回収します</h2>
<p>ハサミを持ち、しゃがんで自分の専用額縁を使います。現在の次元で自分から8ブロック以内に読み込まれている、自分が設置・移行した額縁と中身が、通常の持ち物に入ります。サバイバルで使え、チートは不要です。設置者の記録がない旧版の額縁は、選んだ1個だけを回収します。</p>
<p>持ち物には、中身があれば1個の額縁につき空き2枠、空なら1枠を用意してください。名前・説明・耐久値・エンチャントは元のアイテムに残ります。回収後にチャットに出る件数は、その場で対象になった額縁の数です。満杯になったら受け取った品をチェストなどにしまい、残った額縁にもう一度ハサミを使ってください。</p>
<p>遠くの展示や別の次元へも移動し、そこで同じ操作を行います。必要な額縁と品物が持ち物か通常のチェストに入ったことを確かめてから、ワールドを保存して終了し、パックを外してください。取り付け面を修復できなかった額縁も、同じハサミの操作で回収できます。</p>
{annotated_excerpt("recovery")}</section>
<section id="cost"><h2>点検する場所と、表示に使う物体の数</h2>
<p>1枚置くために周囲の額縁を探す範囲は、指定したマスの中心から1ブロック以内です。枠だけでアイテムを描けるときは、表示を助けるエンティティを片づけます。プレイヤーがブロックを置いたり壊したりすると、そのマスを支えや飾り面に使っていた額縁をすぐに点検します。</p>
<p>爆発やコマンドで支えが消えた場合は、定期点検で見つけます。5ティックごとに、前回の点検が終わっていれば次へ進みます。地上・ネザー・エンドの額縁を順に調べ、次に同じ順で表示役を調べます。各回で扱うのは読み込み済みの1種類だけで、25体以上あれば24体ずつに分けて次のティックへ引き継ぎます。</p>
<p><a href="{source_url(MAIN, 100)}">周辺を探す範囲</a>　<a href="{source_url(MAIN, 466)}">表示役の切り替え</a>　<a href="{source_url(MAIN, 910)}">定期点検の処理</a></p>
<details><summary>参考：Java版では、額縁をどう記録しますか？</summary><p>Java版の標準額縁はエンティティです。1.21.5 の更新履歴には、額縁の取り付け先を示す三つの座標を <code>block_pos</code> にまとめたとあります。統合版の「このマスにどのブロックがあるか」と合わせて読むと、似た見た目にも異なる表現があることが分かります。この資料から両版の処理速度は比べられません。</p><p><a href="{JAVA}">Java版の公式更新履歴（英語）</a></p></details></section>"""


def child_article(asset_root):
    return f"""
<section id="standard"><h2>うすい かんばんも、1マス つかいます</h2>
<p>かべに ついた かんばんの まえは、あいている ように みえますね。でも、マイクラでは そこは かんばんの マスです。いつもの がくぶちも、おなじ マスを つかいます。</p>
{evidence(True)}</section>
<section id="layers"><h2>かんばんを のこして、わくを かさねます</h2>
<p>この アドオンは、かんばんを おしたとき、うしろに かべが あるかを たしかめます。そこに ちいさな がくぶちを ひとつ つくります。かんばんは かべに ついたままです。</p>
{mount_diagram(True)}
{annotated_excerpt("spawn", True)}</section>
<section id="contents"><h2>いしを ひとつ、いれて みましょう</h2>
<p>「なめらかな いしの ハーフブロック」を もって、からの がくぶちを おします。いしが かんばんの まえに みえます。タンスの とって みたいですね。いしは がくぶちの なかに しまってあるので、あとで とりだせます。</p>
{annotated_excerpt("item", True)}</section>
<section id="turn"><h2>おすと、いしだけが まわります</h2>
<p>いしが はいった がくぶちを もういちど おしてみて ください。すこし ななめに なります。1かいで 45ど、8かい おすと もとの むきです。かんばんは まわりません。</p>
{rotation_photos(True, asset_root)}{annotated_excerpt("rotation", True)}</section>
<section id="map"><h2>ちずを はるなら、まえが あいた かべへ</h2>
<p>かんばんが ついていない ところに、からの がくぶちを つけます。あるいて つくった ちずを もって、わくを 1かい おすと じゅんびが できます。おなじ わくを もう 1かい おすと、てに もっていた ちずが はれます。</p>
{annotated_excerpt("map", True)}</section>
<section id="existing"><h2>まえから ある わくを、ブラシで えらべます</h2>
<p>まえから ある がくぶちは、そのまま つかえます。かさねおきの わくに したい ときは、ブラシを もって しゃがみ、その わくを おします。えらんだ ひとつの なかみと むきが うつります。ちずや しゃしんの わくは もとの ままです。</p></section>
<section id="packup"><h2>パックを はずす まえに、ハサミで かたづけよう</h2>
<p>もちものを 2わく あけます。ハサミを もって しゃがみ、じぶんの がくぶちを おします。8ブロック いないに ある じぶんの わくと なかみが、もちものに もどります。むかしの わくは、ひとつずつ おしてください。</p>
<p>「のこり」が あったら、もちものを チェストに うつし、もう いちど ハサミを つかいます。とおくの わくや ネザーの わくは、そこへ いって あつめます。ぜんぶ もちものか チェストに はいったら、ワールドを ほぞんして おわります。そのあとで パックを はずせます。</p>
{annotated_excerpt("recovery", True)}</section>
<section id="cost"><h2>ちかくの がくぶちを しらべます</h2>
<p>がくぶちを つけるとき、アドオンは つけたい マスの すぐ ちかくを しらべます。おなじ めんに もう ひとつ あれば、それいじょう ふやしません。</p></section>"""


def render_guide(kids=False):
    asset_root = "../../../../" if kids else "../../../"
    title = "かんばんに とってが つく ひみつ" if kids else "看板に額縁を重ね、取っ手を作る仕組み"
    lead = ("この タンスの とって、なにで できていると おもいますか？　しゃしんを じゅんに みてみましょう。"
            if kids else "オークの看板が引き出しの前板に、滑らかな石のハーフブロックが取っ手になります。石を支えているのは、看板に重ねた額縁です。壁を押してから取っ手が画面に映るまでを、写真と配布版のコードで追います。")
    capture = ("おなじ ばしょから とった、マイクラの ほんものの しゃしんです。" if kids else
               "撮影用のワールドで配布版の設置・収納・回転の処理を順に動かし、同じ位置から撮影しました。")
    back = "かさねおき がくぶち" if kids else "重ね置き額縁"
    source = "がくぶちの プログラムを みる" if kids else "解説付きのソースコード全文を見る"
    label = "とっての つくりかた" if kids else "技術的詳細"
    links = (("standard", "かんばんの マス", "標準の額縁"), ("layers", "わく", "設置"),
             ("contents", "いし", "中身と表示"), ("turn", "むき", "回転"), ("map", "ちず", "地図"),
             ("existing", "ブラシで えらぶ", "既存の額縁"), ("packup", "ハサミで かたづける", "パックを外す前に"),
             ("cost", "ちかくを しらべる", "処理の範囲"))
    toc = "".join(f'<a href="#{anchor}">{child if kids else adult}</a>' for anchor, child, adult in links)
    return f"""<link rel="stylesheet" href="{asset_root}guide.css">
<article class="fg"><header class="fg-head"><a href="../">← {back}</a>
<p class="fg-kicker">{label}</p><h1>{title}</h1><p class="fg-lead">{lead}</p></header>
{stages(kids, asset_root)}<p class="fg-capture">{capture}</p>
<nav class="fg-toc" aria-label="{"もくじ" if kids else "解説の目次"}">{toc}</nav>
{child_article(asset_root) if kids else adult_article(asset_root)}
<footer class="fg-end"><a href="../source/">{source} →</a><a href="../">← {back}</a></footer></article>"""
