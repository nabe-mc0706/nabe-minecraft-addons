"""Public catalogue, add-on details and the children's example gallery."""
from html import escape as e

FRAME = 'stacked-frames'
DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>'
BOOK = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7c5-2 12-1 17 3 5-4 12-5 17-3v23c-6-2-12-1-17 3-5-4-11-5-17-3zm17 3v23"/></svg>'
CODE = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m12 12-8 8 8 8m16-16 8 8-8 8m-6-23-5 30"/></svg>'


def download(addon, prefix=''):
    return f'<a class="download" href="{prefix}downloads/{e(addon["id"])}.mcaddon" download>{DOWNLOAD}無料でダウンロード</a>'


def catalogue_card(a):
    link = f'addons/{e(a["id"])}/'
    return f'''<a class="addon-card" href="{link}"><img src="{link}icon.png" width="110" height="110" loading="lazy" alt=""><div>
<span class="tagline">{e("・".join(a["tags"]))}</span><h3>{e(a["name"])} <span aria-hidden="true">›</span></h3><p>{e(a["description"])}</p></div></a>'''


def paths(prefix):
    return f'''<section class="study"><div class="shell section"><h2 class="s-title">つくるしくみをのぞく</h2><div class="paths">
<a class="path" href="{prefix}tech/">{BOOK}<span><strong>図でわかる技術解説</strong><small>統合版とJava版のちがいと、重ね置きの工夫</small></span><i aria-hidden="true">→</i></a>
<a class="path" href="{prefix}source/">{CODE}<span><strong>ソースコードを読む</strong><small>配布パックの全ファイルを開いて調べる</small></span><i aria-hidden="true">→</i></a></div></div></section>'''


def front_page(addons, cards, site_name):
    a = next((v for v in addons if v['id'] == FRAME), None)
    intro = f'<header class="shell section"><h1>{e(site_name)}</h1></header>'
    learning = ''
    if a:
        link = f'addons/{FRAME}/'
        gallery = a['gallery']
        buttons = []
        for i, shot in enumerate(gallery):
            title = e(shot['title'])
            img = link + 'images/' + e(shot['file'])
            button_label = ('タンス', '松明', 'ペーパー', 'タオル')[i] if i < 4 else title
            buttons.append(f'<button type="button" aria-pressed="{str(i == 0).lower()}" aria-label="{title}を表示" data-image="{img}" data-alt="{e(shot["alt"])}" data-caption="{title}"><img src="{img}" width="33" height="30" alt="">{button_label}</button>')
        intro = f'''<section class="hero-zone"><div class="shell hero-inner"><div class="front-copy">
<div class="product-label">マイクラ統合版 ／ 重ね置き額縁</div><h1>かさねて、<br><span>家具をつくろう。</span></h1>
<p>このタンスの取っ手、じつは石のハーフブロック。<br>かんばんと<ruby>額縁<rt>がくぶち</rt></ruby>を重ねて、きみの部屋をつくってみよう。</p>
<div class="actions">{download(a)}<a class="text-link" href="{link}">あそび方を見る →</a></div><span class="meta-line">バージョン {e(a["version"])}　·　統合版 {e(a["minecraft"])}</span></div>
<div class="showcase" data-gallery><figure class="stage-photo"><img src="{link}{e(a["hero"])}" alt="{e(gallery[0]["alt"])}" fetchpriority="high" width="1380" height="1035"><figcaption class="shot-label" aria-live="polite">{e(gallery[0]["title"])}</figcaption></figure>
<div class="pick-strip" role="group" aria-label="作例を切り替える">{"".join(buttons)}</div></div></div></section><script src="gallery.js" defer></script>'''
        learning = paths(link)
    how = '''<section class="shell section" id="how"><h2 class="s-title">アドオンの入れ方</h2><ol class="how-steps">
<li><strong>ファイルを保存する</strong><p>あそびたいアドオンの「無料でダウンロード」を押そう。</p></li>
<li><strong>マイクラで開く</strong><p>保存した .mcaddon を開こう。アプリを選ぶ画面が出たら Minecraft を選んでね。</p></li>
<li><strong>ワールドで使う</strong><p>ワールドの設定でパックを有効にしよう。必要な設定はそれぞれの「あそび方」で確認できるよ。</p></li></ol>
<p class="support">外部ファイルを開ける統合版向けです。iPhone・iPad は「ファイル」アプリから開けます。</p></section>'''
    return intro + '<section id="list" class="shell section"><h2 class="s-title s-head">アドオン一覧</h2><div class="catalog">' + ''.join(cards) + '</div></section>' + learning + how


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
<div class="actions">{download(a, '../../')}<a class="text-link" href="../../#how">入れ方を見る →</a></div>
<p class="spec">バージョン {e(a["version"])} ・ 統合版 {e(a["minecraft"])}<br>{e(spec+exp)}</p></div><img src="{cover}" alt="{e(a["gallery"][0]["alt"]) if a["gallery"] else name}"></header>
<section class="section"><h2 class="s-title">あそび方</h2><ol class="how-steps">{usage}</ol>{notes}</section>'''
    if a['gallery']:
        pictures = ''.join(f'<figure><img src="images/{e(g["file"])}" width="900" height="675" loading="lazy" alt="{e(g["alt"])}"><figcaption><strong>{e(g["title"])}</strong><small>{e(g["materials"])}</small></figcaption></figure>' for g in a['gallery'])
    else:
        pictures = ''.join(f'<figure><img src="images/{e(g.name)}" alt="{name} の作例" loading="lazy"></figure>' for g in a["images"])
    if pictures:
        body += f'<section class="section"><h2 class="s-title">こんな家具がつくれるよ</h2><div class="gallery">{pictures}</div></section>' if frame else f'<section class="section"><h2 class="s-title">作例</h2><div class="gallery">{pictures}</div></section>'
    return body + '</div>' + (paths('') if frame else '')
