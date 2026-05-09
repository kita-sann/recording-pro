# CLAUDE.md — recording-pro (Chrome拡張機能 \+ Vercelバックエンド)

## プロジェクト概要

ブラウザ録音・録画 \+ AI解析機能を持つChrome拡張機能(商用プロダクト)。 Manifest V3で実装され、Vercelにバックエンドをデプロイし、Lemon SqueezyによるSaaS型ライセンス管理を行う。

- **種別**: Chrome拡張機能 \+ Vercel Functionsバックエンド  
- **状態**: **Chromeウェブストア審査中**(2026/04/25時点)  
- **課金状況**: 商用プロダクト、現時点で課金ユーザーは0(リリース前)  
- **対応言語**: 日本語(デフォルト) \+ 英語

**⚠️ 状態の重要性**: 審査中のため、`manifest.json` の権限・パーミッション変更は審査リトリガーリスクがある。慎重に扱うこと。

---

## 技術スタック

### Chrome拡張機能側

| 項目 | 採用技術 |
| :---- | :---- |
| Manifest | Manifest V3 |
| Background | Service Worker (`background/service-worker.js`) |
| Recording | Offscreen Document (`offscreen/offscreen.js`) |
| 認証 | Chrome Identity API (Google OAuth2) |
| Storage連携 | Google Drive (`drive.file` scope) |
| 多言語 | `_locales/ja/`, `_locales/en/` |

### Vercelバックエンド側(`server/`)

| 項目 | 採用技術 |
| :---- | :---- |
| Runtime | Vercel Functions(Node.js) |
| Deploy | Vercel(`server-bice-omega.vercel.app`) |
| AI | **OpenAI API**(`/api/ai/transcribe`, `/api/ai/analyze`) |
| 課金 | **Lemon Squeezy**(`/api/webhooks/lemonsqueezy`) |
| ライセンス検証 | カスタム実装(`/api/license/validate`) |
| 認証ヘッダー | `X-License-Key` |

---

## ディレクトリ構成

recording-pro/

├── CLAUDE.md

├── manifest.json                \# Manifest V3 設定(変更時は審査影響に注意)

├── \_locales/

│   ├── ja/                      \# 日本語翻訳

│   └── en/                      \# 英語翻訳

├── icons/                       \# 拡張機能アイコン (16/48/128)

├── background/

│   └── service-worker.js        \# Service Worker (396行)

├── popup/                       \# 拡張機能ポップアップ

│   ├── popup.html

│   ├── popup.css

│   └── popup.js                 \# (389行)

├── options/                     \# オプション画面

│   ├── options.html

│   ├── options.css

│   └── options.js               \# (207行)

├── offscreen/                   \# 録音処理(Manifest V3で必須の構造)

│   ├── offscreen.html

│   └── offscreen.js             \# (374行)

├── permissions/

│   ├── camera.html              \# カメラ権限取得用

│   └── camera.js

├── lib/                         \# 共通ライブラリ(責務分離済)

│   ├── ai-analyzer.js           \# AI解析クライアント (138行)

│   ├── drive-uploader.js        \# Google Drive アップロード (140行)

│   ├── license.js               \# ライセンス管理 (115行)

│   └── usage-tracker.js         \# 使用量トラッキング (72行)

├── assets/generated/            \# 自動生成アセット

├── screenshot/                  \# ストア掲載・LP用素材

│   ├── canva/, canva2/

│   ├── lp-polished/

│   └── resized/

└── server/                      \# Vercelバックエンド

    ├── package.json

    ├── vercel.json              \# CORS設定 (X-License-Key許可)

    └── api/

        ├── ai/

        │   ├── transcribe.js    \# OpenAI 文字起こし

        │   └── analyze.js       \# OpenAI 解析

        ├── license/

        │   └── validate.js      \# ライセンス検証

        └── webhooks/

            └── lemonsqueezy.js  \# Lemon Squeezy Webhook受信

---

## 重要な設定情報(manifest.jsonより)

- **OAuth2 Client ID**: `586769664874-vs1rdffan5js46b680ffqk1f5vjbie91.apps.googleusercontent.com`  
  - これは公開情報(manifest.jsonに記載)。Google Cloudプロジェクトの識別子。  
- **Drive Scope**: `drive.file`(ユーザーが拡張機能で作成したファイルのみアクセス可能)  
  - 最小権限の原則を守っている。これを `drive` などに広げない。  
- **Host Permissions**:  
  - `https://www.googleapis.com/*`  
  - `https://accounts.google.com/*`  
  - `https://server-bice-omega.vercel.app/*` ← **Vercelサーバーのドメイン**

---

## アーキテクチャの理解

### ユーザーフロー

1. ユーザーがChromeウェブストアから拡張機能をインストール  
2. ポップアップから録音開始 → Offscreen Documentが録音処理  
3. Service Workerがバックグラウンドで状態管理  
4. 録音完了後、Google Drive にアップロード  
5. Vercel APIで AI 解析・文字起こし(OpenAI)  
6. 有料機能はライセンス検証(`X-License-Key`)を経て利用可能

### 課金フロー

1. ユーザーが Lemon Squeezy で購入  
2. Lemon Squeezy が Vercel webhook (`/api/webhooks/lemonsqueezy`) に通知  
3. ライセンスキーが発行され、ユーザーに送付される想定  
4. 拡張機能の `lib/license.js` がキーを保存・検証  
5. 各 AI 機能呼び出し時に `X-License-Key` ヘッダーを付与  
6. `/api/license/validate` でサーバー側検証

---

# 🛠 Claude Code 動作ルール

ここから下は、Claude Codeがこのプロジェクトで作業する際の **動作ルール** です。

---

## 🚫 絶対に読まないでほしいフォルダ

- `node_modules/` — npm依存ライブラリ  
- `server/.vercel/` — Vercelデプロイメタデータ  
- `assets/generated/` — 自動生成アセット(必要時のみ)  
- `screenshot/` — ストア素材(コード変更には不要)  
- `.claude/` — Claude Code内部設定

検索やファイル探索の際は、これらを除外したglobパターンを使うこと。 例: `**/*.js` の代わりに `lib/**/*.js`, `popup/**/*.js`, `server/api/**/*.js`

---

## 📋 Plan Mode First(必須)

ユーザーから機能追加・修正・エラー対応の依頼があった場合、 **絶対にすぐコードを書き始めない**。以下の順序で進めること。

### Phase 1: 現状把握

- 関連ファイルだけを読む  
- **2レイヤー構成なので、変更が拡張機能側かサーバー側かを最初に明示**:  
  - 拡張機能側: `background/`, `popup/`, `offscreen/`, `options/`, `lib/`, `permissions/`  
  - サーバー側: `server/api/`  
  - manifest.json: 両方に影響  
- 「読んだファイル一覧」と「理解した現状」を箇条書きで提示する

### Phase 2: 設計提示

以下を含む設計を提示する。

- **何を変更するか**(対象ファイル・関数を具体名で)  
- **どう変更するか**(変更前→変更後の差分の要旨)  
- **影響レイヤー**: 拡張機能側 / サーバー側 / 両方 / manifest.json  
- **manifest.jsonの変更有無**: ある場合は **ストア審査リトリガーの可能性を必ず警告**  
- **権限(permissions/host\_permissions)の変更有無**: ある場合は審査影響大  
- **課金フロー・ライセンス検証への影響有無**  
- **OpenAI APIコール回数・コストへの影響有無**  
- **代替案がある場合は併記**

### Phase 3: 不明点の質問

仕様・意図・優先度に不明点があれば**必ず質問する**。 特にこのプロジェクトでは以下が要確認:

- Chromeウェブストア審査への影響有無  
- 既存ライセンスキー保有者(将来)への影響  
- Vercelデプロイの要否  
- Lemon Squeezy ダッシュボード設定との整合性

### Phase 4: 承認待ち

「この設計で実装を開始してよいですか?」と明示的に確認する。

### Phase 5: 実装

承認を得た範囲だけを実装する。

---

## 💾 作業前バックアップ(必須)

このプロジェクトは **Gitリポジトリ化済み** なので、以下を活用する。

1. `git status` で現状を確認  
2. 未コミット変更があれば、ユーザーに以下を提案:  
   - 「先にコミットしますか?」  
   - もしくは「新しいブランチを切って作業しますか?」  
3. 大きな変更の場合は **新ブランチでの作業を強く推奨**  
4. **manifest.json を変更する場合**: 必ず別コミットにする(影響範囲が違うため)  
5. **サーバー側コード変更**: Vercelデプロイ前にローカルで `vercel dev` でのテストを推奨

---

## 🚨 エラー対応のエスカレーションルール

### 🟢 1回目のエラー: 原因特定型対応

- 原因を特定してから修正する  
- Chrome拡張のエラーは **ブラウザDevToolsの拡張機能タブ** で見るよう案内  
- Service Worker / Offscreen / Popup でログの場所が違うことに留意  
- Vercel側のエラーは Vercel ダッシュボードのログを確認するよう案内

### 🟡 2回目のエラー(同じ箇所): 根本原因調査モード

- **`root-cause-debug` スキルを発動**  
- 「ハマっている可能性があるので、根本原因から調査し直します」とユーザーに明示

### 🔴 3回目のエラー: コンテキストリセット推奨

- 続行せず、`/clear` でリセットを提案  
- リセット前に「現状サマリー」を作成

---

## ✅ 機能完了時のリセットルール

1. **`project-save` スキルを発動** してSESSION\_STATE.mdに状態を保存  
2. 完了内容のサマリーを提示  
3. **デプロイ要否を確認**:  
   - 拡張機能側変更 → 動作確認後、ストア再申請が必要か検討  
   - サーバー側変更 → Vercelデプロイが必要  
   - manifest.json変更 → **必ず**ストア再申請が必要  
4. ユーザーに `/clear` でのコンテキストリセットを推奨

---

## 🌐 Chrome拡張機能 Manifest V3 特有の注意事項

### Service Worker(`background/service-worker.js`)

- **永続的に動作しない**(数十秒のアイドルでサスペンドされる)  
- グローバル変数で状態保持 **不可**(`chrome.storage.session/local` を使う)  
- `type: "module"` 指定済みなのでESM(`import`/`export`)で書く

### Offscreen Document(`offscreen/offscreen.js`)

- Manifest V3で `MediaRecorder` 等のDOM API を使うために必要  
- Service Workerから `chrome.offscreen.createDocument()` で起動  
- メッセージパッシングで通信(`chrome.runtime.sendMessage`)

### 権限(Permissions)

- 既存の権限: `storage`, `identity`, `offscreen`, `notifications`, `alarms`  
- **権限を追加する場合は審査時間が大幅に伸びる**(警告必須)  
- `host_permissions` の追加も同様

### 多言語対応(i18n)

- UI文言は `_locales/ja/messages.json` と `_locales/en/messages.json` で管理  
- `chrome.i18n.getMessage()` で取得  
- **両言語を必ず同時に更新**(片方だけ更新するとビルド警告)

### CSP(Content Security Policy)

- Manifest V3 では `eval()` や インラインscript が禁止  
- CDN からの動的読み込み禁止  
- 外部スクリプトは事前にバンドル

---

## 💳 Lemon Squeezy \+ ライセンス管理 特有の注意事項

### Webhook検証(`server/api/webhooks/lemonsqueezy.js`)

- Lemon Squeezy は webhook シークレットで HMAC-SHA256 署名検証  
- **検証ロジックを変更する場合は、署名検証を絶対に外さない**  
- 既存のwebhookエンドポイントURLを変更する場合は Lemon Squeezy ダッシュボード側も更新

### ライセンスキー検証(`server/api/license/validate.js`)

- リクエストヘッダー `X-License-Key` で受け取る  
- レート制限の有無を確認(過剰呼び出しの防止)

### 拡張機能側のライセンス保存(`lib/license.js`)

- ライセンスキーは `chrome.storage.local` に保存  
- 平文保存だが、これは標準的な実装(Chrome拡張のサンドボックスで保護)  
- **キャッシュ期間** を変更する場合は影響を必ずユーザーに確認

### 使用量トラッキング(`lib/usage-tracker.js`)

- 無料ユーザーの使用回数制限ロジックがある可能性  
- ロジック変更は課金収益に直結するので慎重に

---

## 🤖 OpenAI API 特有の注意事項

### コスト管理

- `transcribe.js` (Whisper) と `analyze.js` (GPT) でAPI呼び出し  
- **モデル名を変更する際はコストへの影響を必ず明示**  
  - `whisper-1` → 1分$0.006  
  - `gpt-4o` vs `gpt-4o-mini` でコストが10倍違う  
- リクエストサイズ・トークン数の上限管理

### APIキー管理

- **OpenAI APIキーは絶対にコードに書かない**  
- Vercel環境変数で管理(`OPENAI_API_KEY`)  
- フロントエンド(拡張機能側)からは絶対に呼ばない(キー流出防止)  
- **必ずVercel経由でプロキシする**

---

## 🔐 セキュリティ最重要事項

### Vercel環境変数(推測される必須項目)

OPENAI\_API\_KEY=                    \# OpenAI APIキー

LEMONSQUEEZY\_WEBHOOK\_SECRET=       \# Lemon Squeezy webhook署名検証

LEMONSQUEEZY\_API\_KEY=              \# Lemon Squeezy API(必要なら)

### APIキー露出防止

- **絶対にクライアントサイド(拡張機能JS)にAPIキーを書かない**  
- すべての外部API呼び出しは Vercel 経由でプロキシ  
- ログ出力時にAPIキーを含めない

### CORS設定

- 現状 `Access-Control-Allow-Origin: *` だが、これは Chrome拡張のため  
- 拡張機能IDで制限する選択肢もあるが、今は審査前なのでそのまま

---

## 🇯🇵 日本語対応

- このプロダクトはデフォルト日本語(`default_locale: ja`)  
- UI文言変更時は `_locales/ja/messages.json` と `_locales/en/messages.json` を**両方**更新  
- ファイル名・パスはASCIIで統一(Chromeストア審査の互換性のため)

---

## ❌ 禁止事項

以下の行動は **絶対に行わない**。

### Chrome拡張・ストア関連

- `manifest.json` の権限・host\_permissions・OAuth設定をユーザー承認なしに変更する  
- バージョン番号(`version`)を勝手に上げる  
- `default_locale` や `name`/`description` の キー(`__MSG_extName__`等) を変更する  
- 既存のメッセージキー(`_locales/*/messages.json`)を勝手にリネーム  
- アイコン画像を勝手に差し替える(ストア掲載と整合性が崩れる)

### サーバー・課金関連

- **OpenAI APIキーをコード内・拡張機能側に書く**(絶対禁止)  
- Lemon Squeezy webhook の署名検証ロジックを外す  
- `/api/webhooks/lemonsqueezy` のエンドポイントURLを勝手に変更する  
- 既存ライセンス検証ロジックを破壊的に変更する  
- Vercelへの本番デプロイをユーザー承認なしに行う

### コード品質

- 設計を提示せずにいきなり実装を開始する  
- ユーザーの承認なしに既存ファイルを大幅に書き換える  
- `node_modules/` 配下のファイルを編集する  
- エラーメッセージを消すだけの対症療法を行う  
- 同じ箇所で3回以上失敗しているのにリセットせず続行する  
- バックアップを取らずに破壊的変更を行う  
- Service Worker でグローバル変数による状態保持を行う(永続化されない)

---

## 📝 出力フォーマット

応答は以下の構造を意識する。

- **Phase宣言**: 「【Phase 1: 現状把握】」のように冒頭で明示  
- **影響レイヤー宣言**: 「【影響: 拡張機能側 \+ サーバー側】」のように  
- **箇条書き優先**  
- **コードブロック明示**: 例 `lib/license.js` の `validateLicense()` 関数

---

## 🔄 このCLAUDE.mdを更新するとき

このルール自体を改善したい場合、ユーザーに「CLAUDE.mdに追記したい変更があります」と 提案してから書き換えること。勝手に変更しない。

特に「重要な設定情報」「アーキテクチャの理解」「セキュリティ最重要事項」は プロジェクトの根幹に関わるので、変更時は **必ずユーザーの明示的な承認** を得ること。

---

## 📌 開発時の便利コマンド

### Chrome拡張のロード

1. Chrome の `chrome://extensions/` を開く  
2. 「デベロッパーモード」をON  
3. 「パッケージ化されていない拡張機能を読み込む」でこのフォルダを選択

### Vercel ローカル開発

cd server

npx vercel dev

### 多言語ファイルの整合性チェック

両 `_locales/*/messages.json` のキー一致を手動で確認(自動チェッカー導入の余地あり)  
