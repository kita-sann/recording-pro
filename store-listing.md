# Chrome Web Store 掲載用テキスト

## 日本語

### 短い説明（132文字以内）
画面・カメラ録画をGoogle Driveに自動保存し、自分のOpenAI APIキーでAI議事録・分析を生成するChrome拡張。全機能無料。

### 詳細説明
Recording Proは、画面録画・カメラ録画・両方同時録画に対応したChrome拡張機能です。録画もGoogle Drive連携も完全無料。AI機能はあなた自身のOpenAI APIキーで `api.openai.com` を直接呼び出すBYO（Bring Your Own Key）モデルのため、本拡張機能側からの月額課金はありません。

主な機能:
- 画面録画、カメラ録画、画面+カメラ（PiP）の3モード
- Google Driveへの自動アップロード（drive.file 権限のみ）
- 担当者ごとのフォルダ振り分け
- AI文字起こし（OpenAI Whisper）
- AI分析モード: 議事録 / フィードバック（OpenAI GPT-4o-mini）
- 音声レベルのリアルタイム表示
- 録画自動停止: 120分（10分前に事前通知）
- ローカルダウンロード
- 日本語・英語対応

使い方:
1. 拡張機能のアイコンをクリック
2. 録画モード（画面/カメラ/両方）を選択
3. 録画開始ボタンを押す
4. 録画終了後、保存または破棄を選択

Google Drive連携:
設定画面でDrive連携をONにし、保存先フォルダIDを入力してください。録画完了後に自動でアップロードされます。

AI分析（オプション）:
1. OpenAIプラットフォーム（platform.openai.com）でAPIキーを発行
2. 拡張機能の設定画面に貼り付け、接続テストで疎通確認
3. 録画後、自動で文字起こしと議事録生成が実行されます

OpenAI APIの利用料金はOpenAIからユーザーへ直接請求されます。料金の目安はOpenAIの料金ページをご確認ください。本拡張機能側からは追加料金は発生しません。

---

## English

### Short description (132 chars max)
Record screen & camera, auto-save to Google Drive, and run AI minutes/analysis with your own OpenAI API key. Fully free.

### Detailed description
Recording Pro is a Chrome extension for screen, camera, and combined screen+camera recording. Recording and Google Drive integration are completely free. AI features run directly against `api.openai.com` with your own OpenAI API key (BYO model), so there are no subscription fees from us.

Key features:
- Three recording modes: Screen, Camera, Screen + Camera (PiP)
- Auto-upload to Google Drive (drive.file scope only)
- Per-staff folder organization
- AI transcription (OpenAI Whisper)
- AI analysis modes: Meeting Minutes / Feedback (OpenAI GPT-4o-mini)
- Real-time audio level display
- Auto-stop at 120 minutes (with a 10-minute warning)
- Local download
- English & Japanese support

How to use:
1. Click the extension icon
2. Select recording mode (Screen / Camera / Both)
3. Press the record button
4. After recording, choose to save or discard

Google Drive integration:
Enable Drive integration in settings and enter your destination folder ID. Recordings are automatically uploaded after completion.

AI analysis (optional):
1. Issue an API key on the OpenAI platform (platform.openai.com)
2. Paste it into the extension's settings page and run the connection test
3. Transcription and minutes generation will run automatically after each recording

OpenAI API usage is billed by OpenAI directly to the user. Please refer to OpenAI's pricing page for cost estimates. There are no additional fees from this extension.
