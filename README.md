# 垢抜けロードマップ診断（公開するサイト一式）

このフォルダの中身を、そのまま GitHub Pages に置くと動きます。ビルドも外部ライブラリも要りません。

| ファイル | 役割 |
|---|---|
| `index.html` / `style.css` / `script.js` | 画面 |
| `config.js` | **運営者が書きかえる設定**（送信先URL・Instagram・連絡先・保存期間） |
| `data.js` | 設問・選択肢・条件分岐・10の領域 |
| `tasks.js` | 行動タスク・買うものと推定額・期間のテーマ |
| `engine.js` | 日付計算・優先度スコア・予算配分・ロードマップ生成 |
| `sync.js` | 回答データの送信と送り直し |
| `privacy.html` | プライバシー案内（送らない設定・削除もここ） |
| `char.webp` / `char-face.webp` | キャラクター画像 |
| `drops.svg` | 背景の水滴 |
| `fonts.css` / `fonts/` | 太字用のフォント（Noto Sans JP、SIL Open Font License。外部からは読み込みません） |

`config.js` の `endpointUrl` が空の間は、回答はどこにも送られません。診断だけが動きます。
