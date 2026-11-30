"""Illustrated walkthrough of the 1.6.7 stacked item frame implementation."""

from html import escape

BLOCKS = "https://raw.githubusercontent.com/Mojang/bedrock-samples/15701fa9c13923f12662984c32c124327e40e3d3/metadata/vanilladata_modules/mojang-blocks.json"
STATES = "https://learn.microsoft.com/ja-jp/minecraft/creator/reference/content/blockreference/examples/intrinsicblockstateslist?view=minecraft-bedrock-stable"
JAVA = "https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-5#:~:text=item_frame%20and%20glow_item_frame"


def snippet(title, code, url, label):
    return f'''<figure class="fg-code"><figcaption>{escape(title)}</figcaption><pre tabindex="0"><code>{escape(code)}</code></pre>
<a href="{escape(url, quote=True)}">{escape(label)} <span aria-hidden="true">↗</span></a></figure>'''


def render_guide():
    """Return a self-contained article. Links are relative to the tech page."""
    vanilla = snippet("Mojang の公開データ ｜ 標準の額縁 1 件分", '''{
  "name": "minecraft:frame",
  "properties": [
    { "name": "facing_direction" },
    { "name": "item_frame_map_bit" },
    { "name": "item_frame_photo_bit" }
  ],
  "raw_id": 199,
  "serialization_id": "tile.frame"
}''', BLOCKS, "公式データの全ブロック一覧を開く（JSON）")
    spawn = snippet("設置位置を決めて額縁を作る処理 ｜ main.js 192–195 行", '''const location = add(center, faces[face], -0.525);
const frame = dimension.spawnEntity(FRAME, location, {
    spawnEvent: `wallframe:hitbox_${face}`, initialRotation: 0,
});''', "../source/?file=BP/scripts/main.js#L192", "設置のコードを全文で読む")
    rotate = snippet("回転を記録する処理 ｜ main.js 539–540 行", '''const rotation = (frame.getProperty(ROTATION) + 1) % 8;
frame.setProperty(ROTATION, rotation);''', "../source/?file=BP/scripts/main.js#L539", "回転のコードを全文で読む")
    return f'''<link rel="stylesheet" href="../../../guide.css">
<article class="fg">
<header class="fg-head"><a class="fg-back" href="../">← 重ね置き額縁</a>
<p class="fg-kicker">重ね置き額縁の技術解説</p><h1>重ね置き額縁の仕組み</h1>
<p class="fg-lead">このタンスの取っ手には、石のハーフブロックを使っています。<br>看板の前に額縁を置くと、どうして石が取っ手に見えるのでしょうか。</p></header>
<figure class="fg-plate">
<svg viewBox="0 0 680 230" role="img" aria-labelledby="fg-layer-title fg-layer-desc"><title id="fg-layer-title">引き出しの取っ手を分けた図</title><desc id="fg-layer-desc">壁に付けた看板、その手前に重なる額縁、額縁の中に飾る石のハーフブロックを、左から順に離して示しています。</desc>
<defs><pattern id="fg-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#cfdfcf" stroke-width="1"/></pattern></defs>
<rect width="680" height="230" rx="12" fill="#eef4e8"/><rect width="680" height="230" rx="12" fill="url(#fg-grid)"/>
<path d="M84 122h493" fill="none" stroke="#778b76" stroke-dasharray="5 6" stroke-width="2"/>
<g stroke="#583f2f" stroke-width="2.5" stroke-linejoin="round">
<path d="m56 60 42-20 116 25-41 20z" fill="#d5aa70"/><path d="m173 85 41-20v73l-41 21z" fill="#875b37"/>
<path d="m56 60 117 25v74L56 134z" fill="#ae7950"/><path d="m56 85 117 25m-117 0 117 25" fill="none" stroke="#896140"/>
<path d="m66 80 99 21v41l-99-21z" fill="#dcad67"/><path d="m73 94 84 18m-75-3 44 10" stroke="#a77545" fill="none"/>
</g>
<g stroke="#73522e" stroke-width="2.5" stroke-linejoin="round">
<path d="m296 53 12-6 101 22-12 6z" fill="#f5d99a"/><path d="m397 75 12-6v93l-12 6z" fill="#9d763f"/>
<path d="m296 53 101 22v93l-101-22z" fill="#e7bf7a"/><path d="m305 65 83 18v73l-83-18z" fill="#a7643f"/>
<path d="m312 76 68 15v55l-68-15z" fill="#965a39" stroke="none"/>
</g><g stroke="#57585a" stroke-width="2.5" stroke-linejoin="round">
<path d="m522 97 31-16 65 13-30 17z" fill="#d1d1c7"/><path d="m522 97 66 14v31l-66-14z" fill="#a3a59c"/>
<path d="m588 111 30-17v30l-30 18z" fill="#777c75"/><path d="m531 105 21 5m10 13 16 3" stroke="#8a8e87"/>
</g><g fill="#2d493b" font-family="system-ui,sans-serif" font-weight="700" font-size="17" text-anchor="middle">
<text x="135" y="198">壁と看板</text><text x="351" y="198">重ねる額縁</text><text x="565" y="198">取っ手になる石</text></g></svg>
<figcaption>図では、看板、額縁、石のハーフブロックを離して描いています。ゲームの中で重ねると、一つの引き出しに見えます。</figcaption></figure>
<nav class="fg-toc" aria-label="解説の目次"><a href="#standard">標準の額縁</a><a href="#layers">重ね方</a><a href="#turn">回転の仕組み</a><a href="#cost">処理の軽さ</a></nav>

<section id="standard"><h2>統合版とJava版で、額縁の記録方法はどう違いますか？</h2>
<div class="fg-pair"><div><h3>統合版 <small>ブロック</small></h3><p>標準の額縁は、壁の手前のマスを使うブロックです。そのマスには額縁の向きや、地図が入っているかどうかを記録します。看板が同じマスを使っていると、額縁を置く場所が重なってしまいます。</p></div>
<div><h3>Java版 <small>エンティティ</small></h3><p>額縁は、ゲームの中で一つずつ扱う物体（エンティティ）です。どのブロックに取り付けたかを、額縁自身が座標として持っています。</p></div></div>
<h3 class="fg-evidence-title">統合版の額縁には、どんな値が入っていますか？</h3>
<p>Mojang の公開データで「額縁」を表す名前は <code>minecraft:frame</code> です。この額縁には、次の三つの状態が定義されています。</p>
<dl class="fg-fields">
<div><dt><code>facing_direction</code></dt><dd>額縁の向きです。公開データでは、六つの向きを 0～5 の整数で表します。</dd></div>
<div><dt><code>item_frame_map_bit</code></dt><dd>地図が入っていれば <code>true</code>、入っていなければ <code>false</code> です。</dd></div>
<div><dt><code>item_frame_photo_bit</code></dt><dd>写真が入っているかどうかも、同じように <code>true</code> と <code>false</code> で表します。</dd></div>
</dl>
<details id="frame-definition"><summary>公式データで額縁の定義を確認する（このページ内）</summary>
<p>公式のブロック一覧から、額縁 1 件分を取り出しました。項目と値は原文のまま、改行と字下げを読みやすく整えています。</p>
{vanilla}
<p>出典は Mojang の <code>mojang-blocks.json</code>（版 <code>15701fa</code>、9477～9492 行）です。地図と写真の項目の意味は、<a href="{STATES}">Microsoft のブロック状態一覧</a>でも確認できます。</p></details>
<p>Java版 1.21.5 の公式更新履歴では、額縁の取り付け位置を示す三つの座標を <code>block_pos</code> という一つの項目にまとめたと説明しています。<a href="{JAVA}">公式更新履歴の額縁の項目（英語）</a></p>
<aside class="fg-aside"><strong>この違いをどう読むか</strong><p>統合版では「このマスに何があるか」、Java版では「この額縁はどこに付いているか」と考えると、データの形を追いやすくなります。ここまでは額縁の公開仕様をもとにした読み解きです。開発者がこの方式を選んだ理由や、両版の処理速度の差は、これらの資料からは分かりません。</p></aside>
</section>

<section id="layers"><h2>看板の前に、どうやって額縁を置きますか？</h2>
<div class="fg-steps"><div><h3>付ける面を探す</h3><p>選んだ面の後ろに、額縁を支えるブロックがあるかを調べます。壁に付けた看板や旗では、その取り付け面も確かめます。</p></div><span aria-hidden="true">→</span><div><h3>枠を重ねる</h3><p>看板があるマスに、専用の額縁 <code>wallframe:frame</code> をエンティティとして作ります。看板は壁に付いたままです。</p></div><span aria-hidden="true">→</span><div><h3>中身をかざる</h3><p>額縁の中にアイテムを一つ保存します。リソースパックが種類と向きに合わせて描くので、横向きの石のハーフブロックが取っ手に見えます。</p></div></div>
{spawn}<p><code>-0.525</code> は、額縁の基準点を壁の方へ 0.525 ブロックずらす指定です。額縁の見た目は壁の手前に残し、ゲームがブロックを置けるか調べるときに使う基準点を、壁の内側に寄せています。</p>
<details><summary>地図を入れると、どうなりますか？</summary><p>記入済みの地図を手に持ち、中身のない額縁に照準を合わせます。標準の額縁を置ける場所なら、その額縁に切り替わり、ゲーム本来の地図を貼れます。看板などが同じマスを使っている場合は、前の空いた面に貼るよう案内します。<a href="../source/?file=BP/scripts/main.js#L345">地図の行き先を決める処理</a></p></details>
<details><summary>前から置いてある額縁の向きはどうなりますか？</summary><p>地図や写真の入った額縁は標準のまま残します。移し替える額縁は、空き場所に一時的なコピーを作り、コンパレーターの信号を使って中身の向きを調べます。元のアイテムと向きを受け渡し、一時的な装置を片づけます。<a href="../source/?file=BP/scripts/migration.js#L138">レッドストーン信号の強さを読み取る処理</a></p></details>
</section>

<section id="turn"><h2>額縁を回すと、何が変わりますか？</h2>
<div class="fg-demo"><svg viewBox="0 0 120 120" aria-hidden="true"><path fill="#644832" d="M9 9h102v102H9z"/><path fill="#e6bf79" d="M13 13h94v94H13z"/><path fill="#955f40" d="M22 22h76v76H22z"/><g id="fg-stair"><path d="M34 62h20V42h28v39H34z" fill="#ddaa61" stroke="#614529" stroke-width="3"/><path d="M37 71h42m-22-18h21" fill="none" stroke="#ac793e" stroke-width="3"/></g></svg>
<div><p>額縁を1回押すと、中の階段が45度回ります。下のボタンで、階段がフックに見える向きを探してみてください。</p>
<button type="button" id="fg-turn" aria-label="図の階段を45度回す">↻　45度回す</button> <output id="fg-angle" aria-live="polite">0度</output></div></div>
{rotate}<p><code>% 8</code> は8で割った余りです。向きの番号は <code>0 → 1 → … → 7 → 0</code> と進むので、8回押すと最初の向きに戻ります。リソースパックでは、この番号を45倍して、飾ったアイテムの角度を求めます。<a href="../source/?file=RP/animations/frame.animation.json#L30">角度を姿に反映する式</a></p>
</section>

<section id="cost"><h2>どこで処理の量を減らしていますか？</h2>
<dl class="fg-facts"><div><dt>置くとき</dt><dd>額縁を1枚置くときは、選んだマスの中心から1ブロック以内を探します。その中からマスと取り付け面が一致するものを調べると、同じ面にすでに額縁があるか分かります。<a href="../source/?file=BP/scripts/main.js#L138">検索範囲の指定</a></dd></div>
<div><dt>かざるとき</dt><dd>石のハーフブロックのように枠だけで描けるものは、表示を助けるエンティティを片づけます。手に持ったときの姿を使うアイテムだけに、この表示役を用意します。<a href="../source/?file=BP/scripts/main.js#L507">表示役の切り替え</a></dd></div>
<div><dt>置いたあと</dt><dd>通常世界、ネザー、エンドで、読み込み済みの専用額縁と表示役を10ティックごとに点検します。ティックはゲーム内の時間の単位です。地図を貼る準備では、毎ティック、各プレイヤーが何を持っているかも確かめます。額縁やプレイヤーが増えるほど、点検の対象も増えます。<a href="../source/?file=BP/scripts/main.js#L738">定期点検のコード</a></dd></div></dl>
<details><summary>既設の額縁を探すときの工夫</summary><p>地形を管理する区画を「チャンク」と呼びます。プレイヤーのいるチャンクと周囲2チャンクを、高さ32ブロックずつに分けて調べます。2人の近くに同じチャンクがあっても、一巡で調べるのは1回です。最後まで調べたチャンクは、次の1200ティックは休みます。<a href="../source/?file=BP/scripts/scan_existing_frames.js#L3">範囲と間隔の設定</a></p></details>
<p class="fg-note">上のコードからは、探す場所や表示役の数を絞る工夫を確認できます。標準の額縁と同じ数を並べたときのフレームレートやメモリ使用量、統合版とJava版の速度差は、今回の検証では測っていません。</p></section>
<footer class="fg-end"><a href="../source/">アドオンのソースコードをすべて見る →</a><a href="../">作例とダウンロードに戻る</a></footer></article>
<script>document.getElementById("fg-turn").addEventListener("click",function(){{const stair=document.getElementById("fg-stair");const next=((Number(stair.dataset.step)||0)+1)%8;stair.dataset.step=next;stair.setAttribute("transform","rotate("+next*45+" 60 60)");document.getElementById("fg-angle").textContent=next*45+"度";}});</script>'''
