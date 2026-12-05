# 作者用ガイド 🛠

## 🌱 最初のセットアップ（1回だけ）

1. GitHub で **Public** リポジトリを作る（名前のおすすめ：`nabe-minecraft-addons`）
2. このフォルダの中身を全部アップロード
   - ⚠ `.github` フォルダは隠しフォルダ！Mac の Finder なら `Cmd + Shift + .` で表示してから一緒にドラッグしてね
3. リポジトリの **Settings → Pages → Source** を **GitHub Actions** にする
4. **Actions** タブで「アドオンを公開」が緑✅になったら完成！
   → `https://自分のGitHub名.github.io/nabe-minecraft-addons/` でサイトが見られる

### Google 検索に出やすくする

- リポジトリのトップ右の ⚙（About）で
  - Description：`なべのマイクラアドオン｜マイクラ統合版の無料アドオン配布`
  - Website：サイトのURL
  - Topics：`minecraft` `minecraft-bedrock` `minecraft-addon` `mcaddon` `bedrock-addon`
- [Google Search Console](https://search.google.com/search-console) にサイトを登録
  - 「URLプレフィックス」でサイトURLを入れる
  - 確認方法「HTMLタグ」の `content="..."` の中身を `site.config.json` の `google_site_verification` に貼って push
  - 登録できたら「サイトマップ」に `sitemap.xml` を送信
- 検索に出るまでは数日〜数週間かかるよ。Xやブログでリンクを貼ると早くなりやすい

### 配布サイトのアクセス数を見る

[Cloudflare Web Analytics の管理画面](https://dash.cloudflare.com/?to=/:account/web-analytics) にログインし、`nabe-mc0706.github.io` を選びます。管理画面はCloudflareアカウントの閲覧権限を持つ人だけが開けます。

- 期間を選ぶと、訪問数（Visits）とページを開いた回数（Page views）の推移を確認できます。訪問数は外部サイトや直接のリンクから入った回数です。同じ人が別の機会に来た場合も数に入ります。
- 「Path」でページ別に絞れます。たとえば `/nabe-minecraft-addons/install/` は漢字版の入れ方、`/nabe-minecraft-addons/kids/install/` はひらがな版の入れ方です。
- 履歴は計測開始後のものです。計測をブロックしたブラウザーの閲覧は集計に含まれません。アドオンのダウンロード数や、個々の読者の行動履歴は集計していません。

**初回の設定**　管理画面で「Add a site」を選び、ホスト名に `nabe-mc0706.github.io` を入力します。「Manage site」の設置コードにある `token` の値（32桁の16進数）を `site.config.json` の `cloudflare_site_token` に保存し、通常どおり公開します。ここに使うのはサイトに埋め込む公開用の値です。管理画面のパスワードやAPIキーを入力しないでください。

公開後は配布ページを一度開き、数分後に管理画面でそのページの閲覧が届くことを確認します。手元のプレビューと、ブラウザーでGPCまたはDo Not Trackを有効にした場合は計測をスキップします。計測を停止するときは値を空文字列に戻して再公開します。詳しくは[公式の設置手順](https://developers.cloudflare.com/web-analytics/get-started/)をご覧ください。

GitHubでコードやREADMEを見た回数は、リポジトリの [Insights → Traffic](https://github.com/nabe-mc0706/nabe-minecraft-addons/graphs/traffic) で確認できます。こちらには直近14日分の履歴がUTCで表示されます。

---

## ➕ アドオンを追加する

### やり方A：作ったアドオンをそのまま入れる（いちばんかんたん）

```
addons/
└── super-sword/          ← 好きなフォルダ名（半角小文字・数字・ハイフン）
    ├── BP/               ← ビヘイビアパック（manifest.json が入ってるフォルダ）
    ├── RP/               ← リソースパック
    ├── addon.json        ← サイトに出す説明（なくても動く）
    └── images/           ← スクショ（なくてもOK）
```

1. `addons/` に新しいフォルダを作って、BP / RP フォルダをそのまま入れる
   - フォルダ名は `BP` `RP` じゃなくても OK（中に `manifest.json` があれば自動で見つける）
   - `.mcaddon` / `.mcpack` しか手元にない場合は、拡張子を `.zip` にして解凍してから入れてね
   - GitHub の画面なら「Add file → Upload files」にフォルダごとドラッグでOK
2. `addon.json` を書く（下の見本をコピペ）
3. push（アップロード）するだけ！数分でサイトとダウンロードファイルができる

### やり方B：ひな形から作る

```bash
python3 scripts/new_addon.py super-sword "すごい剣"
```

UUID も全部新しく作ってくれるよ

---

## 📝 addon.json の見本

```json
{
  "name": "すごい剣",
  "description": "めちゃくちゃ強い剣が追加されるアドオン！",
  "version": "1.0.0",
  "minecraft": "1.21 以上",
  "tags": ["武器", "アイテム"],
  "experimental": false,
  "usage": [
    "ワールド設定でパックを有効にする",
    "/give @s nabe:super_sword でゲット"
  ],
  "notes": [
    "マルチプレイでも使えるよ"
  ]
}
```

| 項目 | 意味 |
|---|---|
| name | サイトに出る名前 |
| description | 1〜2行の説明（Google の検索結果にも出る） |
| version | サイトに表示する版です。省略するとビヘイビアパックの版を使います。 |
| listed | 配布サイトに載せるか。省略または `true` で掲載。`false` の作品は詳細ページやダウンロードも作りません。 |
| minecraft | 対応バージョン |
| tags | ジャンル |
| experimental | 「実験的機能」が必要なら `true` |
| usage | 遊び方（順番に表示） |
| notes | 注意点 |
| icon | アイコン画像のパス（省略すると BP の `pack_icon.png` を使う） |
| download_name | サイトから保存するときのファイル名。たとえば `防犯カメラ.mcaddon` |
| release | 完成済みのパックから配布するときは `release.mcaddon` を指定します。ビヘイビアパックとリソースパックを含む原本を置くと、その内容から配布・閲覧ページを作ります。 |

💡 `pack_icon.png` が無いパックには、なべアイコンが自動で入るよ

---

## 🔄 アドオンを更新する

1. `addons/<作品名>/BP/` と `RP/` の対応するファイルを更新します。額縁のスキャン、表示するアイテムの種類や色、防犯カメラの保存形式は、各作品の `src/` にある TypeScript を編集します。同じ名前の配布用 JavaScript はビルドで生成されます。
2. 両パックの `manifest.json` で `header.version`、各モジュールの `version`、対になるパックを参照する依存関係の版をそろえます。UUID は既存ワールドが同じパックを認識するために引き継ぎます。
3. 下のコマンドでビルドし、生成した `addons/<作品名>/release.mcaddon` とソースを一緒にコミットします。サイトでは日本語の同じファイル名で最新版を配布します。

## 🆕 他のアドオンをコピーして作るとき

UUID がかぶるとマイクラで読み込めない！
かぶってたら自動チェックでエラーが出るので、新しい UUID に差し替えてね

```bash
python3 scripts/new_uuid.py 4
```

---

## 💻 手元で確認する

Node.js 22.14 以降、npm、Python 3 を使用します。初回と依存関係の更新後は、ロックファイルに記録された版をインストールしてください。

```bash
npm ci
npm run build
python3 -m http.server -d _site 8000
```

ブラウザで `http://localhost:8000` を開きます。ビルドはそれぞれのマニフェストに対応する Minecraft API の型で JavaScript と TypeScript を検査し、配布ファイルと解説に掲載する原文を照合します。スクリプトの名前は `scan-existing-frames.js` のように、単語をハイフンでつなぎます。

| コマンド | 確認できること |
|---|---|
| `npm run typecheck` | 各パックの型とモジュールのつながりを検査します。 |
| `npm run check:packs` | コミットする配布物の中身がソースと一致するか確認します。 |
| `npm run build:dev` | 開発用パックを `.build/dev/` に作ります。防犯カメラの固定座標を使うデモはこちらに含まれます。 |
| `npm test` | 旧ワールドに保存されたカメラ、受信機の選択、写真の引き継ぎを検査します。 |

## ❌ Actions が赤くなったら

Actions タブ → 失敗したやつ → 「型を検査し、配布パックとサイトを作る」を開くと、日本語で何がダメか書いてあるよ

## 📁 フォルダ構成

```
.
├── addons/              ← ここにアドオンを入れていく
├── site/                ← サイトの見た目（style.css で色を変えられる）
├── scripts/
│   ├── build.py         ← .mcaddon とサイトを作る（自動で動く）
│   ├── new_addon.py     ← ひな形を作る
│   └── new_uuid.py      ← UUID を作る
├── site.config.json     ← サイト名・説明・検索キーワード
└── .github/workflows/   ← 自動公開の設定
```

## 額縁の表示を追加する

アイテムの表示番号とモデル、テクスチャの対応は `tools/frame-display-catalog.json` にまとめています。保存済みの額縁が使う番号を保つため、既存の番号を変更せず、追加する表の末尾に新しい番号を書いてください。通常のスプライトと立体スプライトは一つの番号列を共有します。

`npm run build:packs` でビヘイビアパックとリソースパックを一緒に更新します。`npm run check:packs` で生成物の差異を、`npm run lint` と `npm test` でコードと回帰テストを確認できます。
