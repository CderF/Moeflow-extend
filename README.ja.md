# <img src="img/cotton.png" width="32" height="32" valign="middle" alt="cotton"> 種植園 Moetran ヘルパー (种植园尨译助手)

[简体中文](README.md) | [English](README.en.md) | **日本語**

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4.svg?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/dmhiaoiooempjolchnmieedagkjcbbkk)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue.svg)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform: Chrome](https://img.shields.io/badge/Platform-Chrome%20%2F%20Edge-orange.svg)](https://www.google.com/chrome/)
[![Privacy Policy](https://img.shields.io/badge/Privacy-Policy-purple.svg)](docs/Privacy%20Policy.md)

**種植園 Moetran ヘルパー** は、翻訳プラットフォーム [Moetran (尨译)](https://moetran.com) のメンバー、とりわけ翻訳グループ「種植園」(种植园汉化组) のメンバーに向けた、デザイン性と自動化を重視したブラウザ拡張機能 (Chrome Manifest V3) です。

ログイン状態を自動で検知し、翻訳と校正の進捗を正確に取得します。さらに、**内蔵の日本語辞書 (MOJi + Weblio)**、**日本語記号のクイック入力パネル**、**ちらつきのないテーマ切り替え (Anti-FOUC)**、**Dynamic Island 風フローティングウィジェット**、**ワンクリックでの作業レポート生成** を備えています。

---

## ✦ 主な機能 (Features)

- ❖ **作業データの総合統計**
  - **全プロジェクトの集計**：API の全ページを自動で取得し、これまでに参加した全プロジェクト数と種植園のプロジェクト数を正確に集計します。
  - **直近 20 件の詳細モニタリング**：文数 (翻訳 / 校正)、完了率、ステータスの内訳は、直近 20 件のプロジェクトに基づいて表示します。
  - **現在のプロジェクトをリアルタイムに把握**：サイト上で個別のプロジェクトを開いていると、ウィジェットがその進捗を自動で読み取り、プロジェクト専用のレポートも生成できます。
  - **ダブル 100% ルール**：翻訳と校正の進捗が**どちらも 100% に達した**場合にのみ、完了 (Finished) と判定します。

- ❖ **日本語辞書・ネットミーム事典・記号ツールを内蔵**
  - **MOJi 辞書 (日中 / 中日)**：単語を検索すると、仮名、発音、アクセント、詳しい中国語の語釈、厳選された対訳例文を自動で取得します。
  - **Weblio 国語 (日日)**：Weblio の項目を直接解析し、信頼できる国語辞典の語釈と元ページへのリンクを表示します。
  - **ネットミーム事典 (萌娘百科 / ピクシブ百科事典)**：**萌娘百科 (Moegirl Wiki)** と **ピクシブ百科事典 (Pixiv Dic)** の 2 つを内蔵しています。項目の導入文・概要とメイン画像を自動で抽出し、選択したテキストをワンクリックで検索できます。
  - **日本語記号パネル (`mt-action-jsym`)**：括弧 (`「」` `『』` `【】`)、約物 (`・` `…` `〜`)、特殊記号をあらかじめ用意しています。クリックすると、選択範囲とフォーカスを保ったまま、入力欄のカーソル位置に記号を挿入します (React / Vue のデータバインディングに対応)。
  - **ドラッグできる独立ウィンドウ**：辞書、ネットミーム事典、記号パネルはいずれもドラッグで移動でき、位置は自動で保存されます (`mt-jdict-pos` / `mt-mwiki-pos` / `mt-jsym-pos`)。

- ❖ **ちらつきのないテーマとミニマルな UI**
  - **3 段階のテーマ設定**：**システムに従う (System)**、**常にダーク (Dark)**、**常にライト (Light)** から選べます。
  - **Anti-FOUC プリロード**：`document_start` の段階で `<html>` に `data-mt-theme` 属性を設定し、読み込み時のちらつきをなくします。
  - **Dynamic Island 風フローティングウィジェット**：`moetran.com` のページに埋め込まれ、Pointer Events によるドラッグと端への吸着、画面端でのはみ出し防止、滑らかなサブメニューを備えています。

- ❖ **レポート作成の効率化とネットワークの最適化**
  - **ワンクリック作業レポート**：チームの書式に沿った Markdown レポート (全体統計 / 現在のプロジェクトの統計) を自動で生成し、クリップボードにコピーします。
  - **アバター画像の直リンク制限への対応**：MV3 の `declarativeNetRequest` でヘッダーを自動的に書き換え、`m-t.pics` の画像で発生するクロスオリジンの 403 エラーを解消します。

- ❖ **Feishu 多次元表との同期 (Feishu Bitable Sync)**
  - **進捗のクイック更新**：直近に参加した 10 作品の進捗を、ワンクリックで Feishu の Bitable に同期します。「作品名 → 最新話数 / 進行中の話数 / ステータス / 原稿提供 / 参加メンバー」を自動で判別します。
  - **初回の一括インポート**：種植園の全プロジェクトを一度に取り込み、足りないフィールドも自動で作成します。
  - **プロジェクト単位の同期**：サイト上で個別のプロジェクトを閲覧しているとき、その作品の最新の進捗をリアルタイムに Feishu へ同期できます。
  - **話数選択エンジン**：プラットフォーム上のステータス (進行中 / 完結 / 削除予定) と話数の表記 (繁体字の数字や全角文字の正規化、接尾辞付きの表記、番外編のような文字のみの話名など) から、「最新話 / 進行中の話」を自動で判別します。
  - **パフォーマンスの最適化**：メンバー情報の並列取得、Feishu の全レコードとトークンの短期キャッシュ、Bitable の `batch_update` / `batch_create` による一括書き込みにより、「進捗を更新」(更新进度) の所要時間を数分から **10 秒以内** に短縮しました。

---

## ✦ スクリーンショット (Screenshots)

<details open>
<summary><b>▸ 拡張機能のポップアップと Dynamic Island 風フローティングカプセル</b></summary>
<br>

| ポップアップのダッシュボード | Dynamic Island 風フローティングウィジェット |
| :---: | :---: |
| <img src="img/screenshots/popup.png" width="380" alt="ポップアップ画面"> | ![フローティングウィジェット画面](img/screenshots/widget.gif) |
| *全体統計、直近 20 件のプロジェクト一覧、ステップごとの診断* | *カプセルの操作と滑らかなサブメニュー* |

</details>

<details open>
<summary><b>▸ 内蔵の日本語辞書 (MOJi + Weblio)</b></summary>
<br>

| 日本語辞書ウィンドウ (MOJi 日中 / Weblio 日日) |
| :---: |
| ![日本語辞書画面](img/screenshots/dictionary.png) |
| *仮名、発音、例文と、信頼できる国語辞典の語釈* |

</details>

<details open>
<summary><b>▸ 内蔵のネットミーム事典 (萌娘百科 + ピクシブ百科事典)</b></summary>
<br>

| ネットミーム事典ウィンドウ (萌娘百科 / ピクシブ百科事典) |
| :---: |
| ![ネットミーム事典画面](img/screenshots/mwiki.png) |
| *ネットミームや ACG 用語の導入文、画像付きの概要、外部リンクを表示。選択したテキストのワンクリック検索にも対応* |

</details>

<details open>
<summary><b>▸ 日本語記号のクイック入力パネル</b></summary>
<br>

| 記号パネルからのクイック挿入 (Japanese Symbols Panel) | ショートカットのカスタマイズ |
| :---: | :---: |
| ![日本語記号のクイック入力](img/screenshots/Symbol.gif) | ![記号ショートカットのカスタマイズ](img/screenshots/symbol_shortcut.gif) |
| *記号をクリックすると、選択範囲とフォーカスを保ったまま、入力欄のカーソル位置に挿入* | *⚙ をクリックすると、5 つのショートカットの記号とキーを変更できます。保存後はキー操作だけで記号を挿入できます* |

</details>

<details open>
<summary><b>▸ 現在のプロジェクトのリアルタイム統計モーダル (プロジェクトを開いていないとき / 開いているとき)</b></summary>
<br>

| プロジェクトを開いていないとき (既定の案内) | プロジェクトを開いているとき (文数 / 進捗 / レポート) |
| :---: | :---: |
| <img src="img/screenshots/project_stats1.png" width="360" alt="プロジェクトを開いていない状態"> | <img src="img/screenshots/project_stats2.png" width="360" alt="プロジェクトを開いている状態"> |
| *プロジェクト一覧への移動を案内* | *文数と完了率をリアルタイムに計算し、専用レポートを生成* |

</details>

<details open>
<summary><b>▸ Feishu 同期の進捗表示</b></summary>
<br>

| 手動同期の進捗と結果 |
| :---: |
| ![Feishu 同期の進捗](img/screenshots/feishu_sync.gif) |
| *「進捗を更新」(更新进度) をクリックすると、現在の処理、件数、進捗バーがボタンに表示されます。結果はポップアップをクリックするまで残ります* |

</details>

<details open>
<summary><b>▸ 翻訳ページの原画像を暗く表示 (ダークモード)</b></summary>
<br>

| 適用前 | 適用後 |
| :---: | :---: |
| ![適用前](img/screenshots/image_dim_before.png) | ![適用後](img/screenshots/image_dim_after.png) |

*ダークモードでは原画像の明るさを 80% に下げ、周囲の背景も暗くします。マーカーと訳文には影響しません*

</details>

<details>
<summary><b>▸ テーマの比較 (ダーク / ライト)</b></summary>
<br>

| 常にダーク (Dark) | 常にライト (Light) |
| :---: | :---: |
| ![ダークモード](img/screenshots/theme_dark.png) | ![ライトモード](img/screenshots/theme_light.png) |

</details>

---

## ✦ クイックスタート (Quick Start)

**推奨**：[Chrome ウェブストア](https://chromewebstore.google.com/detail/dmhiaoiooempjolchnmieedagkjcbbkk) からインストールし、手順 3 に進んでください。ソースコードからインストールする場合は、以下の手順に従ってください：

1. **ソースコードをダウンロード**：
   ```bash
   git clone https://github.com/CderF/Moeflow-extend.git
   ```
2. **拡張機能を読み込む**：
   - Chrome / Edge で `chrome://extensions/` を開きます
   - 右上の **デベロッパー モード (Developer mode)** をオンにします
   - 左上の **パッケージ化されていない拡張機能を読み込む (Load unpacked)** をクリックし、`Moeflow-extend` フォルダを選択します
3. **使い始める**：
   - ブラウザで [moetran.com](https://moetran.com) を開いてログインし、拡張機能のアイコンまたはページ右下のフローティングウィジェットをクリックしてください。

---

## ✦ ディレクトリ構成

```text
Moeflow-extend/
├── manifest.json             # Chrome Extension Manifest V3 の設定ファイル
├── background.js             # Service Worker (統計の更新、API 中継、辞書/ネットミーム事典のプロキシ、Feishu 同期の制御)
├── content.js                # Content Script (フローティングウィジェット、辞書、ネットミーム事典、記号パネル、プロジェクト単位の統計)
├── content.css               # ウィジェット、辞書/ネットミーム事典、記号パネル、モーダルのスタイル (iOS Dynamic Island 風)
├── popup.html                # ポップアップの HTML
├── popup.js                  # ポップアップのロジック (データ描画と診断テスト)
├── popup.css                 # ポップアップのスタイル (Apple SF 風のデザイントークン)
├── theme-preloader.js        # Web ページ用のちらつき防止テーマプリロードスクリプト (document_start)
├── popup-theme-preloader.js  # ポップアップ用のちらつき防止テーマプリロードスクリプト
├── moetran-theme.css         # Moetran サイト用のカスタムテーマスタイルシート
├── rules.json                # アバター画像の Referer を書き換える declarativeNetRequest ルール
├── docs/
│   ├── Privacy Policy.md     # 拡張機能のプライバシーポリシー
│   ├── proposals/            # 提案書と仕様書 (proposal-quick-key / proposal-image-dim / spec)
│   └── agents/               # エージェント連携用ドキュメント (issue-tracker / domain)
├── utils/
│   ├── moetranApi.js         # REST API モジュール (トークン抽出、ページネーション、統計計算、Feishu 行構築エンジン)
│   └── feishuSync.js         # Feishu Bitable 同期モジュール (トークン/レコードのキャッシュ、一括書き込み、フィールド自動作成)
├── img/
│   ├── cotton.png            # 拡張機能のメインアイコン (綿花)
│   ├── icon.png              # 既定のライト用アイコン
│   ├── icon-white.png        # 既定のダーク用アイコン
│   └── screenshots/          # 機能紹介用のスクリーンショットと GIF
├── tests/
│   ├── theme.spec.mjs        # テーマとウィジェットの Playwright E2E テスト
│   ├── mwiki.spec.mjs        # ネットミーム事典ウィンドウの Playwright E2E テスト
│   └── feishu-rows-check.mjs # Feishu 行構築ロジックの単体テスト (14 項目)
├── AGENTS.md                 # AI エージェント向け開発ガイドとアーキテクチャ規約
├── README.md                 # プロジェクトの説明 (簡体字中国語)
├── README.en.md              # プロジェクトの説明 (英語)
└── README.ja.md              # プロジェクトの説明 (日本語)
```

---

## ✦ 技術仕様と API (Technical Specifications)

- **Manifest**: Chrome Extension Manifest V3 (`"type": "module"`)
- **使用する API (Moetran)**:
  - `GET /v1/user/info`: ユーザー情報とチーム内の役割
  - `GET /v1/user/projects?page=1&limit=100`: 全プロジェクトの一覧、ページネーション対応 (`X-PAGINATION-COUNT`)
  - `GET /v1/user/projects?page=1&limit=20`: クイック同期用の軽量な 1 ページ目
  - `GET /v1/teams/{teamId}/projects`: 種植園の全プロジェクト一覧 (30 秒間のメモリキャッシュ)
  - `GET /v1/projects/{id}/users`: プロジェクトのメンバー一覧 (原稿提供 / 参加メンバー)、並列で一括取得
  - `MOJi 辞書 API`: `https://api.mojidict.com/app/mojidict/api/v2/search/all` & `v1/word/detailInfo`
  - `Weblio API`: `https://www.weblio.jp/content/` (Service Worker 経由で取得し、不要な要素を除去)
  - `萌娘百科 (Moegirl Wiki)`: `https://zh.moegirl.org.cn/index.php?search=` (Service Worker が導入文 / 概要 / メイン画像を抽出)
  - `ピクシブ百科事典 (Pixiv Dic)`: `https://dic.pixiv.net/a/` & `https://dic.pixiv.net/search` (語釈と OGP 画像を直接解析)
- **Feishu Bitable API**:
  - `POST /open-apis/auth/v3/tenant_access_token/internal`: アプリの認証情報を取得し、有効期限の 60 秒前まで自動でキャッシュ
  - `GET /open-apis/bitable/v1/apps/{token}/tables/{id}/fields`: フィールドのスキーマを検証し、不足分を自動で補完
  - `GET .../records?page_size=500`: 全レコードのスナップショット (60 秒間のメモリキャッシュ、認証情報の変更時に自動で無効化)
  - `POST .../records/batch_update`: 既存の行を一括更新 (最大 1 リクエストで全作品を処理)
  - `POST .../records/batch_create`: 新しい行を一括作成 (最大 1 リクエスト)
- **ネットワークルール (declarativeNetRequest)**:
  - `rules.json` で `*m-t.pics*` と `*moetran.com/avatars*` へのリクエストに Referer と Origin ヘッダーを付与し、クロスオリジンの 403 エラーを解消します。
- **自動テスト**:
  - `node tests/feishu-rows-check.mjs`: Feishu 行構築ロジックの単体テスト (14 項目。話数の選択、ステータス判定、フィールドの一括適合を含む)
  - `npx playwright test tests/theme.spec.mjs tests/mwiki.spec.mjs`: テーマ、ウィジェット、ネットミーム事典の E2E テスト

---

## ✦ プライバシーとライセンス (Privacy & License)

- **プライバシーポリシー**：詳しくは [Privacy Policy.md](docs/Privacy%20Policy.md) をご覧ください。本拡張機能は独自のサーバーを持ちません。ローカルに保存されるデータ (Feishu の App Secret は平文)、データの送信先サービス、削除方法を説明しています。
- **ライセンス**：本プロジェクトは [MIT License](LICENSE) のもとで公開されています。
