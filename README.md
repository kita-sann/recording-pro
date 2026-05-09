# Recording Pro

Chrome 拡張機能（Manifest V3）。画面録画 / インカメラ録画 / 両方録画を Google Drive に自動保存し、ユーザー登録の OpenAI API キーで Whisper 文字起こし + GPT-4o-mini 要約を直接呼び出す。

## セットアップ（開発）

1. このリポジトリを clone する
2. Chrome で `chrome://extensions/` を開く
3. 「デベロッパーモード」を ON
4. 「パッケージ化されていない拡張機能を読み込む」でリポジトリのルートを選択

`.env` の設定は不要（v1.2.0 で `server/` 廃止のため）。AI 機能を使う場合は、ロード後に options ページから OpenAI API キーを登録する。

## 起動方法

ストアからインストールするか、上記の開発手順でロード後、ブラウザツールバーの拡張アイコンをクリック。

## デプロイ

- Chrome Web Store: https://chromewebstore.google.com/detail/pbdhlplocefcgcngpmlnjnhfmapioaop
- 現在: v1.1.0 公開中、v1.2.0 申請中
- パッケージ作成: ルート直下の `manifest.json` / `_locales` / `background` / `icons` / `lib` / `offscreen` / `options` / `permissions` / `popup` を zip 化（例: `recording-pro-v1.2.0.zip`）

## ドキュメント

設計・TODO・マーケ/アナリティクス/リスク管理は Obsidian Vault 側にあります:

`C:\Users\user\Obsidian\SecondBrain\10_Projects\recording-pro\`

開発時の振る舞いルールは `CLAUDE.md` を参照。
