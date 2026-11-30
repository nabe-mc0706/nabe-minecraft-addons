"""Illustrated walkthrough of the 1.6.7 stacked item frame implementation."""

from html import escape

BLOCKS = "https://github.com/Mojang/bedrock-samples/blob/15701fa9c13923f12662984c32c124327e40e3d3/metadata/vanilladata_modules/mojang-blocks.json#L9477-L9492"
STATES = "https://learn.microsoft.com/ja-jp/minecraft/creator/reference/content/blockreference/examples/intrinsicblockstateslist?view=minecraft-bedrock-stable"
JAVA = "https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-5#:~:text=item_frame%20and%20glow_item_frame"


def snippet(title, code, url, label):
    return f'''<figure class="fg-code"><figcaption>{escape(title)}</figcaption><pre tabindex="0"><code>{escape(code)}</code></pre>
<a href="{escape(url, quote=True)}">{escape(label)} <span aria-hidden="true">↗</span></a></figure>'''


def render_guide():
    """Return a self-contained article. Links are relative to the tech page."""
    vanilla = snippet("統合版の公開データ ｜ minecraft:frame の抜粋", '''"name": "minecraft:frame",
"properties": [
  { "name": "facing_direction" },
  { "name": "item_frame_map_bit" },
  { "name": "item_frame_photo_bit" }
]''', BLOCKS, "Mojang が公開した元の JSON を読む")
    spawn = snippet("額縁を生み出す ｜ main.js 192–195 行", '''const location = add(center, faces[face], -0.525);
const frame = dimension.spawnEntity(FRAME, location, {
    spawnEvent: `wallframe:hitbox_${face}`, initialRotation: 0,
});''', "../source/?file=BP/scripts/main.js#L192", "設置のコードを全文で読む")
    rotate = snippet("向きをひとつ進める ｜ main.js 539–540 行", '''const rotation = (frame.getProperty(ROTATION) + 1) % 8;
frame.setProperty(ROTATION, rotation);''', "../source/?file=BP/scripts/main.js#L539", "回転のコードを全文で読む")
    return f'''<link rel="stylesheet" href="../../../guide.css">
<article class="fg">
<header class="fg-head"><a class="fg-back" href="../">← 重ね置き額縁</a>
<p class="fg-kicker">重ね置き額縁の技術解説</p><h1>額縁は、なぜ重なるの？</h1>
<p class="fg-lead">タンスの取っ手をひとつ外して、中をのぞいてみよう。<br>使ったのは、かんばんと額縁と石のハーフブロック。</p></header>
<figure class="fg-plate">
<svg viewBox="0 0 680 230" role="img" aria-labelledby="fg-layer-title fg-layer-desc"><title id="fg-layer-title">引き出しの取っ手を分けた図</title><desc id="fg-layer-desc">壁に付けたかんばん、その手前に重なる額縁、額縁の中に飾る石のハーフブロックを、左から順に離して示しています。</desc>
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
<text x="135" y="198">壁とかんばん</text><text x="351" y="198">重ねる額縁</text><text x="565" y="198">取っ手になる石</text></g></svg>
<figcaption>横から分けて見た模式図。ゲームの中では、この三つがひとつの引き出しに見えます。</figcaption></figure>
<nav class="fg-toc" aria-label="解説の目次"><a href="#standard">標準の額縁</a><a href="#layers">重ね方</a><a href="#turn">回して試す</a><a href="#cost">処理の軽さ</a></nav>

<section id="standard"><h2>同じ額縁でも、記録のしかたがちがう</h2>
<div class="fg-pair"><div><h3>統合版 <small>ブロック</small></h3><p>額縁があるマスに、その額縁の向きや状態を記録します。かんばんがある場所には、通常の額縁ブロックをもう一つ重ねて置けません。</p></div>
<div><h3>Java版 <small>エンティティ</small></h3><p>額縁は、それぞれ個別に記録される物体です。取り付け先のブロックの位置を、額縁自身のデータとして持ちます。</p></div></div>
{vanilla}
<p>最初の項目が取り付ける向き。次の二つは「地図が入っているか」「写真が入っているか」を表します。上の抜粋は標準ブロックの公開メタデータです。ゲーム本体が描画する手順は、この一覧の対象外です。<a href="{STATES}">公式のブロック状態一覧</a></p>
<p>Java版の公式更新履歴では、額縁の取り付け先を示す三つの座標を <code>block_pos</code> にまとめたことが、エンティティの変更として記録されています。<a href="{JAVA}">Java版 1.21.5 の「Entity Data」</a></p>
<aside class="fg-aside"><strong>設計をどう読み解く？</strong><p>公開仕様からは、統合版は「そのマスがどんな状態か」、Java版は「その額縁がどこに付いているか」を出発点にすると理解できます。統合版では、座標さえ分かればそのマスの向きを直接読めます。Java版では、個々の額縁に取り付け先を持たせられます。この違いは額縁に限った考察です。公式資料は額縁をこの方式にした理由や速度差までは説明していません。</p></aside>
</section>

<section id="layers"><h2>かんばんを残して、額縁を足す</h2>
<div class="fg-steps"><div><h3>付ける面を探す</h3><p>壁の向きと支えを確認。かんばんと旗がある場所にも、額縁を取り付けられるか調べます。</p></div><span aria-hidden="true">→</span><div><h3>枠を重ねる</h3><p>専用の物体 <code>wallframe:frame</code> を壁ぎわに作ります。かんばんのブロックはその場に残ります。</p></div><span aria-hidden="true">→</span><div><h3>中身をかざる</h3><p>枠に一つのアイテムを保存。リソースパックが、その種類と向きに合う姿を画面に映します。</p></div></div>
{spawn}<p><code>-0.525</code> は、取り付ける面の向きと逆に原点をずらす量です。額縁の原点を壁の内側に寄せ、ブロックを置くときに手前のマスとぶつかりにくくしています。</p>
<details><summary>地図を入れたらどうなる？</summary><p>記入済みの地図を持ち、前が空いた額縁をねらうと、標準の額縁ブロックに切り替えてゲーム本来の地図を表示できるようにします。かんばんでふさがったマスには地図用のブロックを置かず、空いている面を案内します。<a href="../source/?file=BP/scripts/main.js#L345">地図の行き先を決める処理</a></p></details>
<details><summary>前から置いてある額縁の向きは？</summary><p>地図や写真の入った額縁は標準のまま残します。移し替える額縁は、空き場所に一時的なコピーを作り、コンパレーターの信号を使って中身の向きを調べます。元のアイテムと向きを受け渡し、一時的な装置を片づけます。<a href="../source/?file=BP/scripts/migration.js#L132">既設の額縁を読み取る処理</a></p></details>
</section>

<section id="turn"><h2>くるっと回すと、何が変わる？</h2>
<div class="fg-demo"><svg viewBox="0 0 120 120" aria-hidden="true"><path fill="#644832" d="M9 9h102v102H9z"/><path fill="#e6bf79" d="M13 13h94v94H13z"/><path fill="#955f40" d="M22 22h76v76H22z"/><g id="fg-stair"><path d="M34 62h20V42h28v39H34z" fill="#ddaa61" stroke="#614529" stroke-width="3"/><path d="M37 71h42m-22-18h21" fill="none" stroke="#ac793e" stroke-width="3"/></g></svg>
<div><p>中に入れた階段は、1回で45度ずつ回ります。ボタンを押して、フックに見える向きを探してみよう。</p>
<button type="button" id="fg-turn" aria-label="図の階段を45度回す">↻　45度回す</button> <output id="fg-angle" aria-live="polite">0度</output></div></div>
{rotate}<p><code>% 8</code> は8で割った余りです。向きの番号が <code>0 → 1 → … → 7 → 0</code> と巡ります。リソースパックはその番号を45倍して描画に使います。<a href="../source/?file=RP/animations/frame.animation.json#L27">角度を姿に反映する式</a></p>
</section>

<section id="cost"><h2>どこで処理を減らしている？</h2>
<dl class="fg-facts"><div><dt>置くとき</dt><dd>同じ場所にある額縁を探す範囲は、指定したマスの中心から1ブロック以内です。その中から、マスと取り付け面の両方が一致する額縁を調べます。<a href="../source/?file=BP/scripts/main.js#L138">検索範囲の指定</a></dd></div>
<div><dt>かざるとき</dt><dd>枠だけで中身を描ける種類は、補助の表示用エンティティを片づけます。手に持った姿で描く種類にだけ、表示役を用意します。<a href="../source/?file=BP/scripts/main.js#L507">表示役の切り替え</a></dd></div>
<div><dt>置いたあと</dt><dd>3つのディメンションの読み込み済みの専用額縁と表示役を、10ティックごとに点検します。地図の準備では毎ティック各プレイヤーの手元も確認します。置く数や遊ぶ人数が増えると、この点検にかかる仕事も増えます。<a href="../source/?file=BP/scripts/main.js#L738">定期点検のコード</a></dd></div></dl>
<details><summary>既設の額縁を探すときの工夫</summary><p>プレイヤーのいるチャンクから周囲2チャンクまでを対象に、高さ32ブロックずつ区切って探します。複数の人の探索範囲が重なる場所は一巡につき一度だけ調べ、走査を終えたチャンクは1200ティックのあいだ再走査を省きます。<a href="../source/?file=BP/scripts/scan_existing_frames.js#L3">範囲と間隔の設定</a></p></details>
<p class="fg-note">ここで確認できるのは、調べる範囲や追加の物体を絞る工夫です。標準の額縁と同じ数を並べたときのフレームレート、メモリ使用量、両版の速度差は未計測です。</p></section>
<footer class="fg-end"><a href="../source/">アドオンのソースコードをすべて見る →</a><a href="../">作例とダウンロードに戻る</a></footer></article>
<script>document.getElementById("fg-turn").addEventListener("click",function(){{const stair=document.getElementById("fg-stair");const next=((Number(stair.dataset.step)||0)+1)%8;stair.dataset.step=next;stair.setAttribute("transform","rotate("+next*45+" 60 60)");document.getElementById("fg-angle").textContent=next*45+"度";}});</script>'''
