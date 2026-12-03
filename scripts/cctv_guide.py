"""The Redstone CCTV installation walkthrough and annotated source excerpts."""
from html import escape
from pathlib import Path

from frame_guide import source_url
from install_guide import image_dimensions
from showroom import download

ACTIVATION = "https://help.minecraft.net/hc/en-us/articles/24120525083533-How-to-activate-Minecraft-Add-On"
CAMERA_API = "https://learn.microsoft.com/en-us/minecraft/creator/documents/camerasystem/camerapresetfree?view=minecraft-bedrock-stable"
REDSTONE_API = "https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blockcomponents/minecraftblock_redstone_consumer?view=minecraft-bedrock-stable"
PACK_NAME = "レッドストーン監視カメラ"

INSTALL_GROUPS = (
    ("files", "ファイルを開く", "ファイルを ひらく", (
        ("download", "「ダウンロード」を押します", "みどりの ボタンを おします",
         "ページ上部か、アドオン一覧の「防犯カメラ」にある緑のボタンを押します。",
         "うえの みどりの「ダウンロード」を おします。「防犯カメラ.mcaddon」が パソコンに はいります。"),
        ("open", "保存したファイルをマイクラで開きます", "ファイルを トントンと 2かい おします",
         "エクスプローラーの「ダウンロード」で「防犯カメラ.mcaddon」をダブルクリックします。マイクラが開いたら、読み込みが終わるまで待ちます。",
         "きいろい フォルダーを ひらき、ひだりの「ダウンロード」を おします。「防犯カメラ.mcaddon」を みつけたら、マウスの ひだりを すばやく 2かい おします。"),
    )),
    ("packs", "ワールドでパックを有効にする", "ワールドで つかえるように する", (
        ("game-play.svg", "マイクラで「プレイ」を押します", "「プレイ」を おします",
         "「ワールド」から「新しいワールドを作成」を選び、もう一度「新しいワールドを作成」を押します。練習にはクリエイティブがおすすめです。",
         "「プレイ」の あと、「新しいワールドを作成」を おします。もう いちど おなじ ボタンを おします。れんしゅうには「クリエイティブ」を えらびます。"),
        ("behavior", "ビヘイビアパックを追加します", "カメラが うごく パックを いれます",
         "ワールドの設定で「ビヘイビアーパック」→「利用可能」の順に開きます。「レッドストーン監視カメラ（ビヘイビアパック）」の右にある追加ボタンを押します。",
         "「ビヘイビアーパック」の「利用可能」を ひらきます。カメラの えを さがして、みぎの ＋ を おします。"),
        ("resources", "リソースパックも「使用中」で確認します", "カメラの かたちも はいったか みます",
         "カメラの見た目に使うリソースパックはビヘイビアパックと連動します。「リソースパック」→「使用中」で、同じカメラの名前を確認します。そろったら「作成」を押します。",
         "「リソースパック」の「使用中」を ひらきます。カメラの えが みえたら、じゅんび できました！「作成」を おして、ワールドを ひらきます。"),
    )),
    ("play", "設置して映像を見る", "カメラを つけて みる", (
        ("tools.webp", "カメラ・受信機・レバーをそろえます", "つかう どうぐを 3つ えらびます",
         "クリエイティブで E キーを押し、防犯カメラ・カメラ受信機・レバーを持ち物の下の列に入れます。虫めがねのタブで名前を検索できます。",
         "E キーを おして もちものを ひらきます。しろい「防犯カメラ」、くろい「カメラ受信機」、それから「レバー」を したの れつに ならべます。"),
        ("aim.webp", "壁に付け、向きを決めます", "カメラに うつしたい ほうを むきます",
         "カメラを持って壁を右クリックします。画面が切り替わったらマウスで向きを合わせ、スペースキーか Shift キーを押して決定します。",
         "カメラを もって かべを みぎクリックします。みたい ところを むいたら、スペースキーか Shift キーを おします。"),
        ("receiver.webp", "受信機を置いてカメラを選びます", "くろい じゅしんきを おきます",
         "机などの上にカメラ受信機を置きます。自分の使えるカメラが1台なら自動でつながります。何台か置いた場合は、受信機の画面で映したいカメラにチェックして「選択を保存」を押します。",
         "じゅしんきを つくえに おきます。カメラが 1だいなら、じどうで つながります。たくさん つけたら、みたい カメラに チェックして「選択を保存」を おします。"),
        ("lever.webp", "隣のレバーをオンにします", "レバーを おします",
         "受信機の隣にレバーを置き、右クリックしてオンにします。受信機を置いた人が同じディメンションの24ブロック以内にいると、その人の画面に映ります。別の人がレバーを押した場合も同じです。",
         "じゅしんきの となりに レバーを おきます。おいた ひとは レバーの そばに たちましょう。ともだちが レバーを おしても、じゅしんきを おいた ひとの がめんに うつります。"),
        ("view.webp", "カメラの映像を確認します", "カメラから みえる ものを みます",
         "画面が切り替わり、カメラを付けた場所から部屋が見えます。最初の設定では5秒間映り、その後は自分の視点へ戻ります。",
         "カメラの ばしょから へやが みえます。さいしょは 5びょう うつってから、じぶんの めに もどります。"),
        ("remote.webp", "リモコンで自分の視点に戻ります", "リモコンで じぶんの めに もどります",
         "再生中に持ち物欄の「視点を戻すリモコン」を選び、右クリックします。再生が終わるまで待つ場合は、受信機で設定された時間が過ぎると元に戻ります。",
         "「視点を戻すリモコン」を もって、みぎクリックします。じぶんの めに もどります。そのまま まって、さいせいが おわっても もどれます。"),
    )),
    ("studio", "映し方を変える", "うつし かたを きめる", (
        ("receiver-settings", "モニターの下段中央から設定を開きます", "モニターの したで「受信機の設定」を おします",
         "受信機を右クリックし、監視モニターの下段中央にある「受信機の設定」を押します。「詳細設定」で戻るタイミングや巡回の秒数を決められます。「演出プログラムを選ぶ」で見本を選ぶと、現在のプログラムを置き換えて保存します。",
         "じゅしんきを みぎクリックします。したの まんなかの「受信機の設定」を おしましょう。「詳細設定」で なんびょう うつすかを きめます。「演出プログラムを選ぶ」では、えらんだ おてほんが いまの めいれいに かわります。"),
        ("studio.webp", "受信機の「プログラム」を開きます", "「プログラム」を ひらきます",
         "空いている持ち物の枠を選び、受信機を右クリックします。「プログラム」では、たとえば「うつす」→「まつ」→「もとのめにもどす」と並べます。保存したらレバーを入れ直して違いを確認できます。",
         "てを からにして、じゅしんきを みぎクリック。「プログラム」を おします。「うつす」「まつ」「もとに もどる」を きめて ほぞんします。レバーを いれなおして、ためして みましょう。"),
    )),
)


def install_figure(key, root, file_name, kids):
    """Use photos for play and readable visual guides for menus that change."""
    if key.endswith((".webp", ".svg")):
        media = "guide-media/" if key.endswith(".svg") else "addons/redstone-cctv/images/"
        url = root + media + key
        repo = Path(__file__).resolve().parents[1]
        directory = repo / "site" if key.endswith(".svg") else repo
        dimensions = image_dimensions(directory / media / key)
        caption = ("マイクラの しゃしん" if kids else "統合版の実際の画面") if key != "studio.webp" else "カメラスタジオの例（Mac）"
        zoom = "おおきく みる" if kids else "画像を大きく見る"
        return (f'<figure><a href="{url}" target="_blank" rel="noopener" aria-label="{zoom}">'
                f'<img src="{url}" {dimensions} alt="{caption}" loading="lazy"></a><figcaption>{caption}'
                f'<a href="{url}" target="_blank" rel="noopener">{zoom} ↗</a></figcaption></figure>')
    if key == "receiver-settings":
        caption = "モニターの したの ボタン" if kids else "監視モニターの下段"
        return (f'<figure class="pack-figure"><div class="pack-diagram"><strong>{caption}</strong>'
                '<div class="pack-trail"><span>キャンセル</span><b class="pack-target">受信機の設定</b><span>選択を保存</span></div>'
                f'</div><figcaption>{"そうさの え" if kids else "操作位置の図"}</figcaption></figure>')
    if key in ("download", "open"):
        caption = "パソコンに ファイルを いれます" if kids else "ファイルを保存・読み込み"
        first, last = (("防犯カメラ", "ダウンロード") if key == "download" else ("ダウンロード", file_name))
        flag = "ここを おす" if kids else "ここを押す"
        if key == "open":
            flag = "すばやく 2かい" if kids else "ダブルクリック"
        return (f'<figure class="pack-figure"><div class="pack-diagram"><strong>{caption}</strong>'
                f'<div class="pack-trail"><span>{first}</span><span aria-hidden="true">→</span>'
                f'<b class="pack-target">{escape(last)}</b></div><small>{flag}</small></div>'
                f'<figcaption>{"そうさの え" if kids else "操作の図"}</figcaption></figure>')
    behavior = key == "behavior"
    tab = "ビヘイビアーパック" if behavior else "リソースパック"
    state = "利用可能" if behavior else "使用中"
    suffix = "ビヘイビアパック" if behavior else "リソースパック"
    action = ("＋" if behavior else "✓")
    caption = ("＋ を おします" if behavior else "この なまえが あれば できあがり") if kids else ("追加するパック" if behavior else "使用中にあれば準備完了")
    return (f'<figure class="pack-figure"><div class="pack-diagram"><strong>ワールドの設定</strong>'
            f'<div class="pack-trail"><span>{tab}</span><span aria-hidden="true">→</span><b>{state}</b></div>'
            f'<div class="pack-target pack-row"><img src="{root}addons/redstone-cctv/icon.png" alt="" width="42" height="42">'
            f'<span>{PACK_NAME.replace("監視", "<wbr>監視")}<small>{suffix}</small></span>'
            f'<b aria-hidden="true">{action}</b></div><small>{caption}</small></div>'
            f'<figcaption>{"さがす なまえの え" if kids else "ワールド設定の操作図"}</figcaption></figure>')


def render_cctv_install(addon, kids=False):
    root = "../../../../" if kids else "../../../"
    name = escape(addon["name"])
    title = "ぼうはん カメラの いれかた" if kids else "防犯カメラのダウンロード手順"
    lead = ("Windows の パソコンで、マイクラに カメラを いれましょう。さいしょに 1だい つけて、レバーで うつします。"
            if kids else "Windows の統合版に追加して、カメラ1台をレバーで映すまでの手順です。赤枠は確認する項目を示しています。")
    note = ("パックを さがす ところは、なまえが みやすい ように えで かきました。"
            if kids else "パックを有効にする箇所は、ゲームの画面が変わっても項目名で探せるよう、操作図にしています。")
    labels = "".join(f'<a href="#{key}">{child if kids else adult} ↓</a>' for key, adult, child, _ in INSTALL_GROUPS)
    sections = []
    number = 0
    for key, adult, child, rows in INSTALL_GROUPS:
        items = []
        for visual, adult_heading, child_heading, adult_text, child_text in rows:
            number += 1
            items.append(f'''<li class="instruction" id="step-{number}"><div class="instruction-text">
<p class="step-number">{"その" if kids else "手順"} {number}</p>
<h3>{child_heading if kids else adult_heading}</h3><p>{child_text if kids else adult_text}</p></div>
{install_figure(visual, root, addon["download_name"], kids)}</li>''')
        sections.append(f'<section class="instruction-group" id="{key}"><h2>{child if kids else adult}</h2><ol>{"".join(items)}</ol></section>')
    return f'''<div class="install-guide shell"><nav class="crumb" aria-label="現在地"><a href="../">{name}</a>　/　{"いれかた" if kids else "ダウンロード手順"}</nav>
<a class="text-link" href="../../../install/">{"アドオンの いれかた" if kids else "共通のダウンロード手順"} →</a>
<header class="install-heading"><p class="product-label">Windows ／ {"マイクラ とうごうばん" if kids else "マイクラ統合版"}</p>
<h1>{title}</h1><p>{lead}</p>{download(addon["download_name"], root)}<p class="capture-note">{note}</p></header>
<nav class="guide-jumps" aria-label="{"もくじ" if kids else "手順の目次"}">{labels}</nav>
{"".join(sections)}
<section class="guide-done"><h2>{"カメラで あそべましたか？" if kids else "カメラが映れば準備完了です"}</h2>
<p>{"つぎは べつの へやにも カメラを つけて みましょう。" if kids else "別の部屋に2台目を付けると、受信機のプログラムで映す順番を組み立てられます。"}</p>
<a href="../tech/">{"カメラの しくみを みる" if kids else "技術解説を見る"} →</a></section>
<p class="capture-note"><a href="{ACTIVATION}">{"マイクラの こうしき ガイド（英語）" if kids else "公式のアドオン有効化手順（英語）"} ↗</a></p></div>'''


TECH = (
    ("angle", "置いた場所と向きを保存します", "カメラの ばしょと むきを おぼえます",
     "設置時にカメラ番号、置いた人、座標を記録します。向きを決めると、上下の角度と左右の角度を更新します。",
     "カメラを つけると、どこに あるかを おぼえます。むきを きめると、うえ・したと ひだり・みぎの むきも おぼえます。",
     (("runtime/blocks", "const id = reserveCameraId()", "使われているカメラ番号を確かめて、次の番号を予約します。", "カメラに あたらしい ばんごうを つけます。"),
      ("runtime/blocks", "owner:p.id", "置いた人、ディメンション、ブロック座標と取り付け面を記録します。", "だれが どこに つけたかを おぼえます。"),
      ("camera/capture", "pitch:rotation.x", "決定した上下・左右の角度を新しい記録に入れます。", "きめた むきを おぼえます。"),
      ("camera/capture", "write(key, saved)", "カメラごとのキーに、決定した角度を含む記録を保存します。", "むきを ワールドに ほぞんします。"))),
    ("selection", "モニターでチェックを保存します", "うつしたい カメラに チェックします",
     "モニターはカメラを1ページ32台ずつ並べます。「選択を保存」を押すと、受信機は選んだカメラ番号を保存します。別の操作でチェックが先に変わった場合は、最新の選択を画面に戻します。",
     "カメラが たくさん あったら、みたい カメラに チェックします。「選択を保存」を おすと、レバーで その カメラを うつせます。",
     (("receiver/list", "export const CAMERAS_PER_PAGE", "画面に並べる行数を制限し、残りは次のページで表示します。", "32だいを こえたら、つぎの ページに ならべます。"),
      ("storage/records", "pending.has(key) ? loadRecord", "一覧を作るとき、確認済みの記録を再利用し、変更されたキーから最新値を取得します。", "いちらんの かわった ところを よみなおします。"),
      ("receiver/monitor", "if (!sameTargetSelection(latest, selection))", "保存前に、モニターを開いた時のチェックと現在の記録を比べます。", "さきに チェックが かわっていないか みます。"),
      ("receiver/monitor", "saveTargets(receiverKey, selection, ids, write, controls)", "チェックした番号と、変更した巡回設定を同じ保存に含めます。", "えらんだ ばんごうと、かわった びょうすうを おぼえます。"))),
    ("signal", "信号が入った瞬間に再生します", "レバーが オンになると うつります",
     "受信機はレッドストーン信号の変化を受け取ります。再生するのは、置いた人が同じディメンションの受信機から24ブロック以内にいるときです。",
     "レバーを オンに した とき、じゅしんきが しらせを うけとります。つけた ひとが じゅしんきの ちかくに いると、カメラが うつります。",
     (("receiver/redstone", "const powered = powerLevel > 0", "信号の強さが0より大きいかを調べます。", "レバーの しらせが きているかを みます。"),
      ("receiver/redstone", "player.id === receiver.owner", "今ワールドにいる人から受信機を置いた人を探します。", "じゅしんきを おいた ひとを さがします。"),
      ("receiver/redstone", "if (powered && previousPowerLevel > 0) return", "信号がすでに入っていれば、強さが変わっても先頭から再生し直しません。", "オンの ままなら、さいしょから うつしなおしません。"),
      ("receiver/redstone", "> RECEIVER_POWER_RANGE", "同じディメンションにいて受信機に十分近いか確認します。", "じゅしんきの ちかくに いるかを みます。"),
      ("receiver/redstone", "playCheckedCamera(player, receiverKey, autoSelectSoleCamera", "保存した選択から映すカメラを決めて再生します。", "えらんで おいた カメラを うつします。"))),
    ("view", "保存した位置へ視点を切り替えます", "カメラの めで へやを みます",
     "固定位置から見るため、統合版のフリーカメラにレンズの位置と保存した向きを渡します。リモコンでは、編集や撮影を除く再生中の処理を終えて、プレイヤーの視点に戻ります。",
     "カメラの レンズの ところから、へやが みえます。「視点を戻すリモコン」を つかうと、じぶんの めに もどります。",
     (("camera/session", "p.camera.setCamera('minecraft:free'", "レンズの座標・角度と、必要なら移動のなめらかさをゲームへ渡します。", "カメラの ばしょと むきを マイクラに わたします。"),
      ("camera/session", "!sessionRules(session.kind).remote", "リモコンを受け付ける操作かを確認します。角度の編集や撮影は、それぞれの入力で確定します。", "いま リモコンで もどれるかを みます。"),
      ("camera/session", "stop(player, 'リモコンで自分の視点に戻ったよ。')", "再生状態を片付け、通常の視点と操作を復元します。", "さいせいを おわらせて、じぶんの めに もどします。"))),
    ("program", "設定したブロックを順に実行します", "めいれいを うえから たどります",
     "プログラムを有効にした受信機は、信号を受けると設定したブロック列を実行します。待機中も、決められた条件で再生を終えられる状態を保ちます。",
     "「うつす」「まつ」などの めいれいを、うえから ひとつずつ つかいます。「まつ」の すうじを かえると、ながく みられます。",
     (("receiver/redstone", "runCameraProgram(player, receiverKey, receiver.program, false)", "保存されたプログラムが設定されている場合、その受信機のプログラムを開始します。", "ほぞんした めいれいを はじめます。"),
      ("camera/playback", "program.blocks.length && alive()", "再生が続いている間だけ、次のブロックへ進みます。", "うえから ひとつずつ めいれいを よみます。"),
      ("camera/playback", "session.unlockAt = system.currentTick + exitDelaySeconds(blk.seconds)", "操作で戻れるようになる時刻を、ゲーム内の経過時間で決めます。", "キーで もどれる じかんを きめます。"),
      ("camera/playback", "waitInterruptible(waitTicks)", "途中で停止できる待機処理に、指定した時間を渡します。", "すうじの ぶんだけ まちます。"))),
    ("recovery", "撮影前の位置と操作に戻します", "もとの ばしょと ボタンに もどります",
     "カメラが位置や入力を変える前に、後で戻す項目をプレイヤーに保存します。途中でワールドを閉じても、次に入ったときに残りを処理できます。新しい版の形式を検出したときは元の記録を保ち、対応する版で開くよう案内します。",
     "しゃしんを とる まえに、もとの ばしょや ボタンを おぼえます。とちゅうで ワールドを とじても、つぎに はいった ときに つづきから もどします。",
     (("camera/recovery", "player.setDynamicProperty(RECOVERY_COPY, value)", "進行状況の本体に続いて控えを保存してから、カメラや操作を変更します。", "きろくの うつしも のこします。"),
      ("camera/recovery", "if (!player.inputPermissions.isPermissionCategoryEnabled(category)) return", "アドオンが止めた入力だけを、後で再び有効にします。", "はじめから つかえた ボタンだけを あとで もどします。"),
      ("camera/recovery", "if (record?.kind === 'damaged') archive", "破損した元の値を保存してから、読み取れる項目を処理します。", "こわれた きろくは べつの ところに とっておきます。"),
      ("camera/recovery", "attempt('orientation',", "位置と視点の復元後に向きを確認します。別のディメンションから戻る場合は、読み込み後にも確かめます。", "もとの ばしょに ついたら、むいている ほうも たしかめます。"))),
)


def cctv_tech_title(kids):
    return "レバーで カメラが うつる ひみつ" if kids else "レバーで防犯カメラの映像が切り替わる仕組み"


def render_cctv_tech(addon, kids=False):
    asset_root = "../../../../" if kids else "../../../"
    images = asset_root + "addons/redstone-cctv/images/"
    name = escape(addon["name"])
    lead = ("かべに カメラを つけて レバーを おすと、べつの へやが みえます。きみが おした レバーの しらせを、じゅんばんに たどって みましょう。"
            if kids else "受信機の横でレバーを入れると、設置したカメラから部屋を見渡せます。位置と角度を保存してから、信号で映像に切り替え、元の視点へ戻すまでをコードと一緒に追います。")
    photos = []
    for item in addon["gallery"][:3]:
        url = images + item["file"]
        label, alt = escape(item["title"]), escape(item["alt"])
        photos.append(f'<li><figure><a href="{url}"><img src="{url}" alt="{alt}" width="880" height="660"></a><figcaption>{label}</figcaption></figure></li>')
    links = "".join(f'<a href="#{anchor}">{child if kids else label}</a>' for anchor, label, child in (
        ("angle", "角度を保存", "むき"), ("selection", "カメラの選択", "チェック"), ("signal", "信号を受信", "レバー"),
        ("view", "視点を切り替え", "カメラの め"), ("program", "順番を実行", "めいれい"), ("recovery", "元に戻す", "もどる")))
    sources = {}
    sections = []
    for anchor, title, kid_title, text, kid_text, snippets in TECH:
        rows = []
        for module, fragment, note, kid_note in snippets:
            path = f"BP/scripts/{module}.js"
            if path not in sources:
                sources[path] = (addon["source_dir"] / path).read_text(encoding="utf-8-sig").splitlines()
            matches = [(n, line.strip()) for n, line in enumerate(sources[path], 1) if fragment in line]
            if len(matches) != 1:
                raise ValueError(f"{path} の技術解説に対応する行を特定できません ({fragment})")
            number, line = matches[0]
            rows.append(f'<li><small class="fg-filename">{escape(path)}</small>'
                        f'<div class="fg-instruction"><a href="{source_url(path, number)}">{number}</a>'
                        f'<code>{escape(line)}</code></div><p>{escape(kid_note if kids else note)}</p></li>')
        expanded = " open" if anchor == "signal" and not kids else ""
        flow = ""
        if anchor == "signal":
            lever, receiver, camera = ("レバーを オン", "じゅしんきが みる カメラを えらぶ", "カメラの めで みる") if kids else (
                "レバーの信号が入る", "選択したカメラ番号を受信機から読む", "レンズの座標・角度で表示")
            flow = (f'<figure class="fg-mount"><figcaption>{"レバーの しらせが とどくまで" if kids else "信号と保存データの流れ"}</figcaption>'
                    f'<div class="pack-trail"><span>{lever}</span><span aria-hidden="true">→</span><span>{receiver}</span>'
                    f'<span aria-hidden="true">→</span><b>{camera}</b></div></figure>')
        sections.append(f'''<section id="{anchor}"><h2>{kid_title if kids else title}</h2><p>{kid_text if kids else text}</p>
{flow}
<details class="fg-source"{expanded}><summary>{"コードを のぞく" if kids else "配布版のコード"}</summary>
<p class="fg-filename">{"すうじを おすと、その ぎょうが ひらきます。" if kids else "行番号を押すと、全文の同じ箇所が開きます。"}</p>
<ul class="fg-lines">{"".join(rows)}</ul></details></section>''')
    more = ("<p>うごきは ビヘイビアパック、カメラの かたちや がめんは リソースパックが もっています。</p>" if kids else
            "<p>ビヘイビアパックにはカメラや受信機の設置・保存・再生があり、リソースパックにはカメラのモデル、ブロックの画像、監視モニターを描く設定があります。カメラの記録には再生用の角度と写真の照合用の情報が入ります。モニターの画像表示はクライアントの撮影機能や取り込んだ画像に依存します。</p>")
    return f'''<link rel="stylesheet" href="{asset_root}guide.css">
<article class="fg"><header class="fg-head"><a href="../">← {name}</a>
<p class="fg-kicker">{"カメラの しくみ" if kids else "技術的詳細"}</p>
<h1>{cctv_tech_title(kids)}</h1><p class="fg-lead">{lead}</p></header>
<ol class="fg-shots" aria-label="{"ゲームの しゃしん" if kids else "設置から映像までのゲーム画面"}">{"".join(photos)}</ol>
<nav class="fg-toc" aria-label="{"もくじ" if kids else "解説の目次"}">{links}</nav>
{"".join(sections)}
<section id="parts"><h2>{"パックの なかに あるもの" if kids else "二つのパックで役割を分けます"}</h2>{more}
<p><a href="{REDSTONE_API}">{"しんごうの こうしき せつめい" if kids else "レッドストーン受信の公式仕様"}</a>　<a href="{CAMERA_API}">{"カメラの こうしき せつめい" if kids else "フリーカメラの公式解説"}</a></p></section>
<footer class="fg-end"><a href="../source/">{"コードの なかを みる" if kids else "ソースコード全文を見る"} →</a><a href="../install/">{"いれかたを みる" if kids else "ダウンロード手順を見る"} →</a></footer></article>'''
