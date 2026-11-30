"""Public catalogue, add-on details and the children's example gallery."""
from html import escape as e

FRAME = 'stacked-frames'
DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>'
BOOK = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7c5-2 12-1 17 3 5-4 12-5 17-3v23c-6-2-12-1-17 3-5-4-11-5-17-3zm17 3v23"/></svg>'
CODE = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m12 12-8 8 8 8m16-16 8 8-8 8m-6-23-5 30"/></svg>'


def download(addon, prefix=''):
    return f'<a class="download" href="{prefix}downloads/{e(addon["download_name"])}" download="{e(addon["download_name"])}">{DOWNLOAD}無料でダウンロード</a>'


def catalogue_card(a):
    link = f'addons/{e(a["id"])}/'
    gallery = a["gallery"]
    if a["id"] == FRAME:
        gallery = sorted(gallery, key=lambda shot: shot["file"] != "torch.webp")
    options = []
    for i, shot in enumerate(gallery):
        title = e(shot["title"])
        src = link + "images/" + e(shot["file"])
        options.append(f'<button type="button" aria-pressed="{str(i == 0).lower()}" aria-label="{title}を表示" data-image="{src}" data-alt="{e(shot["alt"])}" data-caption="{title}"><img src="{src}" width="80" height="60" alt=""></button>')
    first = gallery[0] if gallery else {"alt": a["name"], "title": ""}
    cover = link + ("images/" + e(first["file"]) if gallery else "icon.png")
    subtitle = " ・ ".join(e(tag) for tag in a["tags"])
    tech = f'<a class="outline" href="{link}tech/">{BOOK} 技術的な詳細</a>' if a["id"] == FRAME else ""
    source = f'<a href="{link}source/">ソースコード全文 <b aria-hidden="true">↗</b></a>' if a["id"] == FRAME else ""
    return f'''<article class="addon-card" data-search="{e(a['name'] + ' ' + ' '.join(a['tags']) + ' ' + a['description'] + ' ' + ' '.join(g['title'] for g in gallery))}">
<div class="showcase" data-gallery><figure class="stage-photo"><img src="{cover}" alt="{e(first["alt"])}" width="960" height="720"><figcaption class="shot-label" aria-live="polite">{e(first["title"])}</figcaption></figure>
<div class="pick-strip" role="group" aria-label="作例を切り替える">{''.join(options)}</div></div>
<div class="card-copy"><span class="tagline">{subtitle}</span><h3><a href="{link}">{e(a["name"])}</a></h3><p>{e(a["description"])}</p>
<div class="specs"><span>統合版 {e(a["minecraft"])}</span><span>バージョン {e(a["version"])}</span></div>
<div class="actions">{download(a)}{tech}</div><div class="card-links"><a href="{link}">作例とあそび方 <b aria-hidden="true">→</b></a>{source}</div></div></article>'''


def paths(prefix):
    return f'''<section class="study"><div class="shell section"><h2 class="s-title">つくるしくみをのぞく</h2><div class="paths">
<a class="path" href="{prefix}tech/">{BOOK}<span><strong>図でわかる技術解説</strong><small>統合版とJava版のちがいと、重ね置きの工夫</small></span>→</a>
<a class="path" href="{prefix}source/">{CODE}<span><strong>ソースコードを読む</strong><small>配布パックの全ファイルを開いて調べる</small></span>→</a></div></div></section>'''


def front_page(addons, cards, site_name):
    count = len(cards)
    cube = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 10 5v10l-10 5-10-5V7z M2 7l10 5 10-5 M12 12v10"/></svg>'
    return f'''<section class="hero-zone"><div class="hero-photo" role="img" aria-label="マイクラの額縁で作った家具"></div><div class="shell hero-inner">
<div class="product-label">マインクラフト 統合版</div><h1>なべのアドオン<span>集</span></h1>
<p>いつものブロックで、なにをつくろう？</p></div></section>
<div class="shell"><div class="tools-row"><a class="guide-button" href="install/">{BOOK}ダウンロード手順 <b aria-hidden="true">›</b></a>
<p>はじめての人も<br>ここからはじめよう。</p>
<label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" placeholder="アドオンを検索…" aria-label="アドオンを検索"></label></div>
<section id="list" class="catalogue"><div class="catalog-title">{cube}<h2>公開中のアドオン</h2><i></i><span class="count" aria-live="polite">全 {count} 件</span></div>
<div class="catalog">{''.join(cards)}</div><p class="no-match" hidden>見つかりませんでした。<button type="button">すべて表示する</button></p></section></div>
<section class="install" id="how"><div class="shell section"><h2 class="s-title">ダウンロード手順</h2><ol class="how-steps">
<li><strong>ファイルを保存する</strong><p>緑の「無料でダウンロード」を押します。</p></li>
<li><strong>マイクラで開く</strong><p>保存したアドオンを開きます。iPhone・iPad では「ファイル」アプリから開けます。</p></li>
<li><strong>ワールドで使う</strong><p>ワールドの設定で額縁のビヘイビアパックを有効にします。リソースパックも「使用中」に入れば準備完了です。</p></li></ol><a class="guide-button" href="install/">写真で手順をひとつずつ見る　›</a></div></section>
<section id="about" class="shell section about"><h2 class="s-title">このサイトについて</h2><p>なべが作ったマイクラ統合版のアドオンを無料で配っています。遊んでいて「どうやってできているの？」と思ったら、作例のとなりにある「技術的な詳細」を開いてみてね。</p></section>
<script src="gallery.js" defer></script>'''


def addon_page(a):
    frame = a['id'] == FRAME
    name = e(a['name'])
    cover = e(a['hero']) if a['hero'] else 'icon.png'
    text = e(a['description'])
    usage = ''.join(f'<li>{e(step)}</li>' for step in a['usage'])
    notes = ''.join(f'<p class="support">{e(note)}</p>' for note in a['notes'])
    spec = ' ・ '.join(name for key, name in [('data', 'ビヘイビアパック'), ('resources', 'リソースパック')] if any(p['type'] == key for p in a['packs']))
    exp = ' ・ 実験的機能をオンにしてください' if a['experimental'] else ''
    body = f'''<div class="shell"><nav class="crumb" aria-label="現在地"><a href="../../">アドオン一覧</a>　/　{name}</nav>
<header class="detail-lead {'' if frame else 'sample-lead'}"><div><div class="product-label">マイクラ統合版</div><h1>{name}</h1><p>{text}</p>
<div class="actions">{download(a, '../../')}<a class="text-link" href="../../install/">入れ方を見る →</a></div>
<p class="spec">バージョン {e(a["version"])} ・ 統合版 {e(a["minecraft"])}<br>{e(spec+exp)}</p></div><img src="{cover}" alt="{e(a["gallery"][0]["alt"]) if a["gallery"] else name}"></header>
<section class="section"><h2 class="s-title">あそび方</h2><ol class="how-steps">{usage}</ol>{notes}</section>'''
    if a['gallery']:
        pictures = ''.join(f'<figure><img src="images/{e(g["file"])}" width="900" height="675" loading="lazy" alt="{e(g["alt"])}"><figcaption><strong>{e(g["title"])}</strong><small>{e(g["materials"])}</small></figcaption></figure>' for g in a['gallery'])
    else:
        pictures = ''.join(f'<figure><img src="images/{e(g.name)}" alt="{name} の作例" loading="lazy"></figure>' for g in a["images"])
    if pictures:
        body += f'<section class="section"><h2 class="s-title">こんな家具がつくれるよ</h2><div class="gallery">{pictures}</div></section>' if frame else f'<section class="section"><h2 class="s-title">作例</h2><div class="gallery">{pictures}</div></section>'
    return body + '</div>' + (paths('') if frame else '')
