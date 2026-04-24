// ========================================
// Recording Pro — 月間利用量トラッカー
// chrome.storage.local で文字起こし時間・分析回数を追跡
// ========================================

const USAGE_KEY = 'monthlyUsage';

/**
 * 現在の年月キー (例: "2026-04")
 */
function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * 利用量データを取得（月が変わっていたらリセット）
 */
export async function getUsage() {
  const data = await chrome.storage.local.get(USAGE_KEY);
  const usage = data[USAGE_KEY] || {};
  const month = currentMonth();

  if (usage.month !== month) {
    const fresh = { month, transcribeMinutes: 0, analysisCount: 0 };
    await chrome.storage.local.set({ [USAGE_KEY]: fresh });
    return fresh;
  }

  return usage;
}

/**
 * 文字起こし利用時間を加算（分単位）
 */
export async function addTranscribeMinutes(minutes) {
  const usage = await getUsage();
  usage.transcribeMinutes = (usage.transcribeMinutes || 0) + minutes;
  await chrome.storage.local.set({ [USAGE_KEY]: usage });
  return usage;
}

/**
 * 分析回数を1回加算
 */
export async function addAnalysisCount() {
  const usage = await getUsage();
  usage.analysisCount = (usage.analysisCount || 0) + 1;
  await chrome.storage.local.set({ [USAGE_KEY]: usage });
  return usage;
}

/**
 * プラン上限に対する残量チェック
 * @param {object} features - PLAN_FEATURES のオブジェクト
 * @returns {{ canTranscribe: boolean, canAnalyze: boolean, transcribeRemaining: number, analysisRemaining: number }}
 */
export async function checkLimits(features) {
  const usage = await getUsage();
  const maxMinutes = (features.maxTranscribeHours || 0) * 60;
  const maxAnalysis = features.maxAnalysis || 0;

  const transcribeUsed = usage.transcribeMinutes || 0;
  const analysisUsed = usage.analysisCount || 0;

  return {
    canTranscribe: maxMinutes === 0 ? false : transcribeUsed < maxMinutes,
    canAnalyze: maxAnalysis === 0 ? false : analysisUsed < maxAnalysis,
    transcribeRemaining: Math.max(0, maxMinutes - transcribeUsed),
    analysisRemaining: Math.max(0, maxAnalysis - analysisUsed),
    transcribeUsed,
    analysisUsed,
    transcribeMax: maxMinutes,
    analysisMax: maxAnalysis
  };
}
