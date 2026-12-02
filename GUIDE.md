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
| version | バージョン。更新したら上げよう |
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

1. ファイルを差し替える
2. `manifest.json` の `header.version` と `addon.json` の `version` を上げる（例：`[1, 0, 0]` → `[1, 1, 0]`）
3. push

⚠ **UUID は変えない！** 変えると別のアドオン扱いになっちゃう

## 🆕 他のアドオンをコピーして作るとき

UUID がかぶるとマイクラで読み込めない！
かぶってたら自動チェックでエラーが出るので、新しい UUID に差し替えてね

```bash
python3 scripts/new_uuid.py 4
```

---

## 💻 手元で確認する

```bash
python3 scripts/build.py
python3 -m http.server -d _site 8000
```

ブラウザで http://localhost:8000 を開くとサイトが見られるよ

## ❌ Actions が赤くなったら

Actions タブ → 失敗したやつ → 「.mcaddon とサイトを作る」を開くと、日本語で何がダメか書いてあるよ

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
