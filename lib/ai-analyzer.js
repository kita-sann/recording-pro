// ========================================
// Recording Pro — AI 分析モジュール (OpenAI 直接呼び出し)
// ========================================
// ユーザーが options 画面で登録した OpenAI API キーで
// Whisper / GPT を直接呼び出す。

const API_BASE = 'https://api.openai.com/v1';
const WHISPER_MAX_SIZE = 24 * 1024 * 1024; // 24MB (Whisper の 25MB 上限に余裕を持たせる)

const TRANSCRIBE_MODEL = 'whisper-1';
const CHAT_MODEL = 'gpt-4o-mini';
const CHAT_TEMPERATURE = 0.3;

const PROMPT_SECTIONS = {
  minutes: `【議事録】以下の形式で、フォーマルな文体（「〜を検討した」「〜を決定した」等）で詳細に整理してください。
口語調や曖昧表現は避け、議事録らしい文体に統一してください。
発言者名は文字起こしから可能な限り推定し、「○○氏:」「○○さん:」の形で明記してください。
数値・固有名詞（人名・社名・製品名・金額・日付・時刻など）は原文の表現をそのまま引用してください。

## 議題
扱われた議題を箇条書きで全て列挙し、各議題に1-2行の概要を添えてください。

## 参加者
発言内容・呼びかけから推定される参加者を列挙してください。
役割・所属が読み取れる場合は併記してください（例: 「田中氏（営業部）」）。

## 議論の経過
議題ごとに章立て（### サブ見出し）し、誰がどのような意見・論点・反論を出したかを時系列で整理してください。
重要な発言は「○○氏:『〜〜』と発言」の形で原文を引用してください。
数値・期日・固有名詞は必ず原文どおりに記載してください。

## 決定事項
合意・確定した事項を箇条書きで全て列挙してください。
各事項について、決定に至った背景・根拠を1-2行添えてください。

## 保留・未決事項
判断が持ち越された事項、追加情報・調査待ちの項目を列挙してください。
保留の理由が読み取れる場合は併記してください。

## アクションアイテム
以下の表形式で全て記載してください。期限が明示されていない場合は「未定」と記載してください。

| 担当者 | タスク | 期限 |
|---|---|---|

## 次回の予定
次回の日時・場所・主要議題が言及されていれば記載してください。
言及がない場合は「言及なし」と記載してください。`,
  feedback: `【フィードバック】以下の観点で分析してください。
## 内容に対するフィードバック
打ち合わせの進め方や議論の質について、主観的な評価とコメントを述べてください。
## 課題点の分析
参加者の発言や対応から見える課題点を具体的に指摘してください。
## 改善提案
上記の課題に対して「こうしたほうがいい」という具体的な提案をしてください。`
};

export async function analyzeRecording(blob, openaiApiKey, { transcription = true, aiAnalysis = true, modeMinutes = true, modeFeedback = false } = {}) {
  if (!transcription && !aiAnalysis) return null;
  if (!openaiApiKey) {
    throw new Error('OpenAI API キーが設定されていません。オプション画面で登録してください。');
  }

  const transcript = await transcribeAudio(openaiApiKey);

  if (!aiAnalysis) {
    return `=== 文字起こし ===\n${transcript}`;
  }

  const modes = [];
  if (modeMinutes) modes.push('minutes');
  if (modeFeedback) modes.push('feedback');
  if (modes.length === 0) modes.push('minutes');

  const analysis = await analyzeTranscript(transcript, openaiApiKey, modes);

  return `=== 文字起こし ===\n${transcript}\n\n=== AI 分析 ===\n${analysis}`;
}

async function transcribeAudio(apiKey) {
  const cache = await caches.open('recording-pro-temp');
  const audioResponse = await cache.match('https://recording-pro.local/audio');
  if (!audioResponse) {
    throw new Error('音声データが見つかりません。音声を含めて録画してください。');
  }
  const audioBlob = await audioResponse.blob();

  if (audioBlob.size <= WHISPER_MAX_SIZE) {
    return await whisperRequest(audioBlob, apiKey);
  }

  // 25MB 超: WHISPER_MAX_SIZE で単純バイナリ分割
  // NOTE: webm の任意バイト境界 slice は将来 MediaRecorder の時間ベース分割に置き換えたい
  const numChunks = Math.ceil(audioBlob.size / WHISPER_MAX_SIZE);
  const chunkSize = Math.ceil(audioBlob.size / numChunks);
  const transcripts = [];
  for (let i = 0; i < numChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, audioBlob.size);
    const chunk = audioBlob.slice(start, end, 'audio/webm');
    const text = await whisperRequest(chunk, apiKey);
    if (text) transcripts.push(text);
  }
  return transcripts.join('\n');
}

async function whisperRequest(blob, apiKey) {
  const formData = new FormData();
  formData.append('file', blob, 'recording.webm');
  formData.append('model', TRANSCRIBE_MODEL);
  formData.append('language', 'ja');

  const response = await fetch(`${API_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}` },
    body: formData
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`文字起こしエラー (${response.status}): ${error}`);
  }

  const result = await response.json();
  return result.text;
}

async function analyzeTranscript(transcript, apiKey, modes) {
  const prompt = buildAnalysisPrompt(transcript, modes);

  const response = await fetch(`${API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: CHAT_MODEL,
      messages: [{ role: 'user', content: prompt }],
      temperature: CHAT_TEMPERATURE
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`AI 分析エラー (${response.status}): ${error}`);
  }

  const result = await response.json();
  return result.choices[0].message.content;
}

function buildAnalysisPrompt(transcript, modes) {
  const sections = modes.map(m => PROMPT_SECTIONS[m]).filter(Boolean).join('\n\n');
  return `以下の会議の文字起こしを分析してください。\n\n${sections}\n\n文字起こし:\n${transcript}`;
}
