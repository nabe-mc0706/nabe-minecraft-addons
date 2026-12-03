"""Public catalogue, add-on details and the children's example gallery."""
from html import escape as e

FRAME = 'stacked-frames'
CCTV = 'redstone-cctv'
DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>'
BOOK = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7c5-2 12-1 17 3 5-4 12-5 17-3v23c-6-2-12-1-17 3-5-4-11-5-17-3zm17 3v23"/></svg>'
CODE = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m12 12-8 8 8 8m16-16 8 8-8 8m-6-23-5 30"/></svg>'


def edition_copy(addon, kids):
    """Keep the pack name on downloads; explain each build in the reader's vocabulary."""
    if kids and addon.get("kids"):
        return {**addon, **addon["kids"], "minecraft": addon["minecraft"].replace("以上", "から")}
    if addon["id"] != FRAME:
        return addon
    if not kids:
        return {**addon, "description": "看板に額縁を重ねて、石のハーフブロックをタンスの取っ手にできます。ブロックの組み合わせから、家具の作り方を紹介します。",
                "usage": ["ワールドの設定で額縁のビヘイビアパックを有効にし、リソースパックも「使用中」にあることを確認します。",
                          "壁に看板を取り付けます。額縁を手に持ち、看板の正面を押して重ねます。",
                          "石のハーフブロックを持って額縁を押すと、取っ手が付きます。もう一度押すと45度回ります。"]}
    galleries = {
        "dresser.webp": ("いしの とっての たんす", "きの ひきだしに、いしの とってが ついています。", "かんばん ＋ いしの ハーフブロック"),
        "torch.webp": ("たいまつの かべかざり", "たいまつの したに、いしの かざりが みえます。", "たいまつ ＋ いしの ハーフブロック"),
        "paper.webp": ("トイレットペーパー", "かべの ボタンの したに、しろい はたが さがっています。", "いしの ボタン ＋ しろい はた"),
        "towels.webp": ("タオルかけ", "しろと ピンクの はたが、タオルの ように ならんでいます。", "はた ＋ きの かいだん"),
    }
    shots = []
    for img in addon["gallery"]:
        title, alt, materials = galleries.get(img["file"], (img["title"], img["alt"], img["materials"]))
        shots.append({**img, "title": title, "alt": alt, "materials": materials})
    return {**addon, "name": "かさねおき がくぶち", "gallery": shots, "tags": ["かぐ", "たてもの"],
            "description": "かんばんに がくぶちを つけて、いしを ひとつ かざります。たんすの とってが できました。こんどは なにを つくりますか？",
            "minecraft": addon["minecraft"].replace("以上", "から"), "notes": [],
            "usage": ["まずは「いれかた」を みて、がくぶちが つかえる ワールドを つくります。",
                      "かべに かんばんを つけます。つぎに がくぶちを もって、かんばんを おします。",
                      "いしの ハーフブロックを もって、がくぶちを おします。もう いちど おすと、いしの むきが かわります。"]}


def download(filename, prefix=''):
    name = e(filename)
    return f'<a class="download" href="{prefix}downloads/{name}" download="{name}">{DOWNLOAD}ダウンロード</a>'


def catalogue_card(a, kids=False):
    media = '../' if kids else ''
    tech_label = "じぶんで しくみを みる" if kids else "技術的な詳細"
    source_label = "ほんものの コード" if kids else "ソースコード全文"
    examples = "つくりかたと しゃしん" if kids else "作例とあそび方"
    edition = "とうごうばん" if kids else "統合版"
    gallery_label = "しゃしんを えらぶ" if kids else "作例を切り替える"
    link = f'addons/{e(a["id"])}/'
    gallery = a["gallery"]
    if a["id"] == FRAME:
        gallery = sorted(gallery, key=lambda shot: shot["file"] != "torch.webp")
    keywords = [a["name"], a["download_name"], *a["tags"], a["description"], *(shot["title"] for shot in gallery)]
    if a["id"] == FRAME:
        keywords += ["額縁", "がくぶち", "かさねおきがくぶち", "たんす", "タンス", "松明", "たいまつ", "取っ手", "とって"]
    if a["id"] == CCTV:
        keywords += ["防犯カメラ", "ぼうはん カメラ", "受信機", "じゅしんき", "監視", "レバー", "カメラスタジオ"]
    options = []
    for i, shot in enumerate(gallery):
        title = e(shot["title"])
        src = media + link + "images/" + e(shot["file"])
        options.append(f'<button type="button" aria-pressed="{str(i == 0).lower()}" aria-label="{title}" data-image="{src}" data-alt="{e(shot["alt"])}" data-caption="{title}"><img src="{src}" width="80" height="60" alt=""></button>')
    first = gallery[0] if gallery else {"alt": a["name"], "title": ""}
    cover = media + link + ("images/" + e(first["file"]) if gallery else "icon.png")
    subtitle = " ・ ".join(e(tag) for tag in a["tags"])
    guided = a["id"] in (FRAME, CCTV)
    tech = f'<a class="outline" href="{link}tech/">{BOOK} {tech_label}</a>' if guided else ""
    source = f'<a href="{link}source/">{source_label} <b aria-hidden="true">↗</b></a>' if guided else ""
    return f'''<article class="addon-card" data-search="{e(' '.join(keywords))}">
<div class="showcase" data-gallery><figure class="stage-photo"><img src="{cover}" alt="{e(first["alt"])}" width="960" height="720"><figcaption class="shot-label" aria-live="polite">{e(first["title"])}</figcaption></figure>
<div class="pick-strip" role="group" aria-label="{gallery_label}">{''.join(options)}</div></div>
<div class="card-copy"><span class="tagline">{subtitle}</span><h3><a href="{link}">{e(a["name"])}</a></h3><p>{e(a["description"])}</p>
<div class="specs"><span>{edition} {e(a["minecraft"])}</span><span>バージョン {e(a["version"])}</span></div>
<div class="actions">{download(a["download_name"], media)}{tech}</div><div class="card-links"><a href="{link}">{examples} <b aria-hidden="true">→</b></a>{source}</div></div></article>'''


def paths(prefix, kids, camera=False):
    section = "どうやって できているの？" if kids else "アドオンの仕組みを読む"
    tech = "がくぶちを かさねる しくみ" if kids else "重ね置きの技術解説"
    detail = "かんばんに いしの とってが つくまで" if kids else "看板への設置から、アイテムの保存と回転まで"
    if camera:
        tech = "カメラが うつる しくみ" if kids else "レバーで映像が切り替わる仕組み"
        detail = "レバーを おすと、どうして カメラの えになる？" if kids else "カメラの角度保存、信号の検知、視点の復帰"
    code = "ほんものの コードを みる" if kids else "ソースコードを読む"
    what = "がくぶちを うごかす ことばを よめます" if kids else "配布版の全ファイルを解説付きで確認できます"
    return f'''<section class="study"><div class="shell section"><h2 class="s-title">{section}</h2><div class="paths">
<a class="path" href="{prefix}tech/">{BOOK}<span><strong>{tech}</strong><small>{detail}</small></span>→</a>
<a class="path" href="{prefix}source/">{CODE}<span><strong>{code}</strong><small>{what}</small></span>→</a></div></div></section>'''


def front_page(addons, cards, site_name, kids=False):
    count = len(cards)
    asset_root = "../" if kids else ""
    title = "なべのアドオン<span>しゅう</span>" if kids else "なべのアドオン<span>集</span>"
    tagline = "きみの ワールドで、あたらしい あそびを ためしてみよう。" if kids else "マイクラの「やってみたい」を、アドオンにしています。"
    guide = "マイクラへの いれかた" if kids else "ダウンロード手順"
    intro = "しゃしんの あかい わくを みてね。" if kids else "写真で操作の順番を確認できます。"
    search = "アドオンを さがす" if kids else "アドオンを検索"
    listing = "あそべる アドオン" if kids else "公開中のアドオン"
    total = f"{count}こ" if kids else f"全 {count} 件"
    missing = "みつかりませんでした。" if kids else "見つかりませんでした。"
    reset = "ぜんぶ みる" if kids else "すべて表示する"
    about = "このサイトのこと" if kids else "このサイトについて"
    whos = ("なべが つくった アドオンで あそべます。つくりかたが きになったら、「じぶんで しくみを みる」を おしてみてください。"
             if kids else "なべが制作したマイクラ統合版のアドオンを無料で配布しています。それぞれの作例から、実際のコードと開発時の工夫をご覧いただけます。")
    steps = ([("ファイルを もらう", "みどりの「ダウンロード」を おします。"), ("マイクラで ひらく", "もらった ファイルを すばやく 2かい おします。"), ("ワールドで あそぶ", "アドオンを つかえるように します。おす ばしょは、しゃしんや えで みられます。")]
             if kids else [("ファイルを保存する", "緑の「ダウンロード」を押します。"), ("マイクラで開く", "保存したアドオンを開きます。iPhone・iPad では「ファイル」アプリから開けます。"), ("ワールドで使う", "ビヘイビアパックを有効にし、リソースパックも「使用中」に入ったことを確認します。")])
    how = ''.join(f"<li><strong>{name}</strong><p>{detail}</p></li>" for name, detail in steps)
    more = "しゃしんを みながら はじめる" if kids else "写真で手順をひとつずつ見る"
    platform = "マイクラ とうごうばん" if kids else "マインクラフト 統合版"
    cube = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 10 5v10l-10 5-10-5V7z M2 7l10 5 10-5 M12 12v10"/></svg>'
    return f'''<section class="hero-zone"><div class="hero-photo" role="img" aria-label="{'がくぶちで つくった たんす' if kids else 'マイクラの額縁で作った家具'}"></div><div class="shell hero-inner">
<div class="product-label">{platform}</div><h1>{title}</h1>
<p>{tagline}</p></div></section>
<div class="shell"><div class="tools-row"><a class="guide-button" href="install/">{BOOK}{guide} <b aria-hidden="true">›</b></a>
<p>{intro}</p>
<label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" placeholder="{search}…" aria-label="{search}"></label></div>
<section id="list" class="catalogue"><div class="catalog-title">{cube}<h2>{listing}</h2><i></i><span class="count" aria-live="polite">{total}</span></div>
<div class="catalog">{''.join(cards)}</div><p class="no-match" hidden>{missing}<button type="button">{reset}</button></p></section></div>
<section class="install" id="how"><div class="shell section"><h2 class="s-title">{guide}</h2><ol class="how-steps">{how}</ol><a class="guide-button" href="install/">{more}　›</a></div></section>
<section id="about" class="shell section about"><h2 class="s-title">{about}</h2><p>{whos}</p></section>
<script src="{asset_root}gallery.js" defer></script>'''


def addon_page(a, kids=False):
    shared = "../../../" if kids else "../../"
    photo = "../../../addons/" + e(a["id"]) + "/" if kids else ""
    crumb = "アドオンを えらぶ" if kids else "アドオン一覧"
    platform = "マイクラ とうごうばん" if kids else "マイクラ統合版"
    edition = "とうごうばん" if kids else "統合版"
    guide = "いれかたを みる" if kids else "入れ方を見る"
    play = "あそびかた" if kids else "あそび方"
    showcase = "こんな かぐが つくれます" if kids else "額縁を使った家具の作例"
    frame = a['id'] == FRAME
    camera = a['id'] == CCTV
    guide_path = "install/" if camera else "../../install/"
    if camera:
        showcase = "カメラで あそんで みよう" if kids else "ゲーム内で見られるもの"
    name = e(a['name'])
    cover = e(a['hero']) if a['hero'] else 'icon.png'
    text = e(a['description'])
    usage = ''.join(f'<li>{e(step)}</li>' for step in a['usage'])
    notes = ''.join(f'<p class="support">{e(note)}</p>' for note in a['notes'])
    spec = ' ・ '.join(name for key, name in [('data', 'ビヘイビアパック'), ('resources', 'リソースパック')] if any(p['type'] == key for p in a['packs']))
    exp = ' ・ 実験的機能をオンにしてください' if a['experimental'] else ''
    body = f'''<div class="shell"><nav class="crumb" aria-label="現在地"><a href="../../">{crumb}</a>　/　{name}</nav>
<header class="detail-lead {'' if frame or camera else 'sample-lead'}"><div><div class="product-label">{platform}</div><h1>{name}</h1><p>{text}</p>
<div class="actions">{download(a["download_name"], shared)}<a class="text-link" href="{guide_path}">{guide} →</a></div>
<p class="spec">バージョン {e(a["version"])} ・ {edition} {e(a["minecraft"])}<br>{e(spec+exp)}</p></div><img src="{photo}{cover}" alt="{e(a["gallery"][0]["alt"]) if a["gallery"] else name}"></header>
<section class="section" id="play"><h2 class="s-title">{play}</h2><ol class="how-steps">{usage}</ol>{notes}</section>'''
    if frame:
        if kids:
            heading = "アドオンを はずす まえに"
            steps = ["ハサミを もちます。しゃがんで、この アドオンの がくぶちを ひとつ おします。",
                     "ちかくに ある じぶんの がくぶちと、かざった ものが もちものに はいります。いっぱいなら あきを つくって、もういちど おします。",
                     "むかしの がくぶちは ひとつずつ おします。ほかの ばしょや ネザーでも あつめます。ぜんぶ てにもったら、ワールドを ほぞんして パックを はずします。"]
        else:
            heading = "パックを外す前に、飾ったものを回収する"
            steps = ["ハサミを持ち、しゃがんで専用の額縁を使います。同じ次元の8ブロック以内で、自分が置いた読み込み済みの額縁をまとめて回収できます。",
                     "中身と額縁は持ち物に入ります。中身のある額縁は空き2枠、空の額縁は1枠が必要です。空きが足りない額縁はその場に残るので、枠を空けて再度使います。",
                     "設置者の記録がない旧版の額縁は、1個ずつ直接選びます。他の場所や次元でも回収し、他のプレイヤーには各自の分を回収してもらいます。持ち物を確認してワールドを保存したら、両方のパックを外せます。"]
        body += f'<section class="section" id="uninstall"><h2 class="s-title">{heading}</h2><ol class="how-steps">' + ''.join(f'<li>{e(step)}</li>' for step in steps) + '</ol></section>'
    if a['gallery']:
        pictures = ''.join(f'<figure><img src="{photo}images/{e(g["file"])}" width="900" height="675" loading="lazy" alt="{e(g["alt"])}"><figcaption><strong>{e(g["title"])}</strong><small>{e(g["materials"])}</small></figcaption></figure>' for g in a['gallery'])
    else:
        pictures = ''.join(f'<figure><img src="{photo}images/{e(g.name)}" alt="{name} の作例" loading="lazy"></figure>' for g in a["images"])
    if pictures:
        body += f'<section class="section"><h2 class="s-title">{showcase if frame or camera else "作例"}</h2><div class="gallery">{pictures}</div></section>'
    return body + '</div>' + (paths('', kids, camera) if frame or camera else '')
