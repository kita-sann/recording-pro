import { uploadToDrive } from '../lib/drive-uploader.js';
import { analyzeRecording } from '../lib/ai-analyzer.js';

const MAX_RECORDING_MINUTES = 120;
const WARNING_BEFORE_AUTO_STOP_MINUTES = 10;

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!isRecording) return;
  if (alarm.name === 'recording-warning') {
    const msg = `残り${WARNING_BEFORE_AUTO_STOP_MINUTES}分で録画が自動停止します`;
    notifyPopup({ type: 'error', message: msg });
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Recording Pro',
      message: msg
    });
  } else if (alarm.name === 'recording-auto-stop') {
    autoStopTriggered = true;
    const msg = `${MAX_RECORDING_MINUTES}分経過のため録画を自動停止しました`;
    handleStopCapture();
    notifyPopup({ type: 'error', message: msg });
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Recording Pro',
      message: msg
    });
  }
});

let isRecording = false;
let recordingStartTime = null;
let pendingRecording = null;
let downloadResolve = null;
let currentStaffFolderId = null;
let autoStopTriggered = false;

// service worker再起動時にsession storageから状態を復元
chrome.storage.session.get(
  ['pendingRecording', 'isRecording', 'recordingStartTime', 'currentStaffFolderId'],
  (data) => {
    if (data.pendingRecording) pendingRecording = data.pendingRecording;
    if (data.isRecording) {
      isRecording = data.isRecording;
      recordingStartTime = data.recordingStartTime || null;
      updateIcon(true);
    }
    if (data.currentStaffFolderId) currentStaffFolderId = data.currentStaffFolderId;
  }
);

function persistSession(updates) {
  const sets = {};
  const removes = [];
  for (const [key, value] of Object.entries(updates)) {
    if (value != null && value !== false) {
      sets[key] = value;
    } else {
      removes.push(key);
    }
  }
  if (Object.keys(sets).length) chrome.storage.session.set(sets);
  if (removes.length) chrome.storage.session.remove(removes);
}

function persistPendingRecording(value) {
  pendingRecording = value;
  persistSession({ pendingRecording: value });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'offscreen-ready':
    case 'recording-started':
      isRecording = true;
      recordingStartTime = Date.now();
      persistSession({ isRecording: true, recordingStartTime });
      updateIcon(true);
      return false;

    case 'recording-complete':
      handleRecordingComplete(message.size);
      return false;

    case 'recording-error':
      isRecording = false;
      recordingStartTime = null;
      persistSession({ isRecording: false, recordingStartTime: null });
      updateIcon(false);
      notifyPopup({ type: 'error', message: message.error });
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: 'Recording Pro - 録画エラー',
        message: message.error || '不明なエラー'
      });
      return false;

    case 'download-result':
      if (downloadResolve) {
        downloadResolve(message.success);
        downloadResolve = null;
      }
      return false;

    case 'get-status':
      sendResponse({
        isRecording,
        startTime: recordingStartTime,
        pending: pendingRecording
          ? { filename: pendingRecording.filename, size: pendingRecording.size }
          : null
      });
      return false;

    case 'start-capture':
      handleStartCapture(message.mode, message.audio, message.staffFolderId);
      sendResponse({ success: true });
      return false;

    case 'stop-capture':
      handleStopCapture();
      sendResponse({ success: true });
      return false;

    case 'confirm-save':
      if (pendingRecording) {
        processRecording(pendingRecording.filename, pendingRecording.size, pendingRecording.staffFolderId, {
          transcription: message.transcription || false,
          aiAnalysis: message.aiAnalysis || false,
          modeMinutes: message.modeMinutes !== false,
          modeFeedback: message.modeFeedback || false
        });
        persistPendingRecording(null);
      }
      sendResponse({ success: true });
      return false;

    case 'discard-recording':
      persistPendingRecording(null);
      caches.delete('recording-pro-temp');
      sendResponse({ success: true });
      return false;

    default:
      return false;
  }
});

async function ensureOffscreenDocument() {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT']
  });
  if (existingContexts.length > 0) return;

  await chrome.offscreen.createDocument({
    url: 'offscreen/offscreen.html',
    reasons: ['USER_MEDIA', 'DISPLAY_MEDIA'],
    justification: 'Recording screen and camera'
  });

  for (let i = 0; i < 20; i++) {
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'ping' });
      if (resp?.ready) return;
    } catch (_) { /* not ready yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
}

async function handleStartCapture(mode, audio, staffFolderId) {
  try {
    currentStaffFolderId = staffFolderId || null;
    persistSession({ currentStaffFolderId });

    await ensureOffscreenDocument();
    chrome.runtime.sendMessage({
      type: 'start-recording',
      mode,
      audio
    });

    const warnMin = Math.max(MAX_RECORDING_MINUTES - WARNING_BEFORE_AUTO_STOP_MINUTES, 1);
    chrome.alarms.clear('recording-warning');
    chrome.alarms.clear('recording-auto-stop');
    chrome.alarms.create('recording-warning', { delayInMinutes: warnMin });
    chrome.alarms.create('recording-auto-stop', { delayInMinutes: MAX_RECORDING_MINUTES });
  } catch (error) {
    notifyPopup({ type: 'error', message: error.message });
  }
}

function handleStopCapture() {
  chrome.runtime.sendMessage({ type: 'stop-recording' });
  isRecording = false;
  recordingStartTime = null;
  persistSession({ isRecording: false, recordingStartTime: null });
  updateIcon(false);
  chrome.alarms.clear('recording-warning');
  chrome.alarms.clear('recording-auto-stop');
}

async function handleRecordingComplete(size) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `recording-${timestamp}.webm`;
  const staffFolderId = currentStaffFolderId;
  currentStaffFolderId = null;
  persistSession({ currentStaffFolderId: null });

  if (autoStopTriggered) {
    autoStopTriggered = false;
    processRecording(filename, size, staffFolderId, {
      transcription: false,
      aiAnalysis: false,
      modeMinutes: false,
      modeFeedback: false
    });
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Recording Pro',
      message: '自動停止した録画をDriveに保存しています'
    });
    return;
  }

  persistPendingRecording({ filename, size, staffFolderId });

  notifyPopup({
    type: 'recording-pending',
    filename,
    size
  });
}

async function processRecording(filename, size, staffFolderId, outputOptions = {}) {
  // ローカルダウンロード（offscreenドキュメント経由でBlob URL使用）
  try {
    await ensureOffscreenDocument();
    const downloadOk = await new Promise((resolve) => {
      downloadResolve = resolve;
      chrome.runtime.sendMessage({ type: 'download-recording', filename }).catch(() => {});
      setTimeout(() => { if (downloadResolve) { downloadResolve(false); downloadResolve = null; } }, 10000);
    });
    if (!downloadOk) {
      notifyPopup({ type: 'error', message: '録画データの取得に失敗しました' });
      return;
    }
    notifyPopup({ type: 'recording-saved', filename, size });
  } catch (error) {
    notifyPopup({ type: 'error', message: `ダウンロードエラー: ${error.message}` });
    return;
  }

  const settings = await chrome.storage.local.get([
    'driveFolderId', 'driveEnabled', 'aiEnabled', 'openaiApiKey'
  ]);

  const targetFolderId = staffFolderId || settings.driveFolderId;

  if (settings.driveEnabled && targetFolderId) {
    try {
      const cache = await caches.open('recording-pro-temp');
      const response = await cache.match('https://recording-pro.local/latest');
      if (!response) {
        notifyPopup({ type: 'error', message: 'Drive: キャッシュからデータを取得できませんでした' });
        return;
      }
      const blob = await response.blob();

      notifyPopup({ type: 'upload-start', filename });

      // Keep-alive: prevent SW termination during upload
      const keepAliveInterval = setInterval(() => {
        chrome.runtime.getPlatformInfo(() => {});
      }, 20000);

      let lastProgress = -1;
      const onProgress = (percent) => {
        if (percent !== lastProgress) {
          lastProgress = percent;
          notifyPopup({ type: 'upload-progress', filename, percent });
        }
      };

      let fileId;
      try {
        fileId = await uploadToDrive(blob, filename, targetFolderId, onProgress);
      } finally {
        clearInterval(keepAliveInterval);
      }
      notifyPopup({ type: 'upload-complete', filename, fileId });

      const wantTranscribe = outputOptions.transcription || outputOptions.aiAnalysis;
      const wantAnalysis = outputOptions.aiAnalysis;

      if (settings.aiEnabled && wantTranscribe) {
        if (!settings.openaiApiKey) {
          notifyPopup({ type: 'log', message: 'AI解析スキップ: OpenAI APIキー未設定' });
        } else {
          // Keep-alive: prevent SW termination during AI analysis
          const aiKeepAliveInterval = setInterval(() => {
            chrome.runtime.getPlatformInfo(() => {});
          }, 20000);
          try {
            notifyPopup({ type: 'analysis-start', filename });
            const result = await analyzeRecording(blob, settings.openaiApiKey, {
              transcription: wantTranscribe,
              aiAnalysis: wantAnalysis,
              modeMinutes: outputOptions.modeMinutes,
              modeFeedback: outputOptions.modeFeedback
            });
            if (result) {
              const suffix = wantAnalysis ? '-analysis.txt' : '-transcript.txt';
              const resultFilename = `${filename.replace('.webm', '')}${suffix}`;
              const resultBlob = new Blob([result], { type: 'text/plain' });
              await uploadToDrive(resultBlob, resultFilename, targetFolderId);
              notifyPopup({ type: 'analysis-complete', filename, analysis: result });
            }
          } catch (aiError) {
            notifyPopup({ type: 'error', message: `AI分析エラー: ${aiError.message}` });
          } finally {
            clearInterval(aiKeepAliveInterval);
          }
        }
      }

      await caches.delete('recording-pro-temp');
    } catch (error) {
      notifyPopup({ type: 'error', message: `アップロードエラー: ${error.message}` });
    }
  } else {
    await caches.delete('recording-pro-temp');
  }
}

function updateIcon(recording) {
  chrome.action.setBadgeText({ text: recording ? 'REC' : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#DC2626' });
}

function notifyPopup(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    if (message.type === 'error' || message.type === 'upload-complete' || message.type === 'recording-saved') {
      const text = message.type === 'error'
        ? `エラー: ${message.message}`
        : message.type === 'upload-complete'
          ? `Drive アップロード完了: ${message.filename}`
          : `保存完了: ${message.filename}`;
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: 'Recording Pro',
        message: text
      });
    }
  });
}
