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

    case '__offscreen_event__':
      // offscreen からの進捗・完了・エラー通知を popup に中継し、
      // popup 不在時は notifyPopup 内で chrome.notifications にフォールバックする
      if (message.event) notifyPopup(message.event);
      return false;

    case 'refresh-token':
      refreshDriveToken(message.oldToken)
        .then(token => sendResponse({ accessToken: token }))
        .catch(err => sendResponse({ error: err.message }));
      return true; // async response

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
  const settings = await chrome.storage.local.get([
    'driveFolderId', 'driveEnabled', 'aiEnabled', 'openaiApiKey'
  ]);
  const targetFolderId = staffFolderId || settings.driveFolderId;

  // Drive 無効: ローカルダウンロードのみ（offscreen 側で実行）
  if (!settings.driveEnabled || !targetFolderId) {
    try {
      await ensureOffscreenDocument();
      chrome.runtime.sendMessage({ type: 'download-recording', filename }).catch(() => {});
      notifyPopup({ type: 'recording-saved', filename, size });
    } catch (error) {
      notifyPopup({ type: 'error', message: `ダウンロードエラー: ${error.message}` });
    } finally {
      setTimeout(() => { caches.delete('recording-pro-temp').catch(() => {}); }, 5000);
    }
    return;
  }

  // OAuth トークン取得（chrome.identity は SW context でのみ動作）
  let accessToken;
  try {
    accessToken = await getDriveAuthToken();
  } catch (e) {
    notifyPopup({ type: 'error', message: `Drive 認証エラー: ${e.message}` });
    return;
  }

  // offscreen に Drive UL + AI 分析を委譲（offscreen は SW の 30s サスペンド対象外）
  try {
    await ensureOffscreenDocument();
    const resp = await chrome.runtime.sendMessage({
      type: 'process-recording',
      params: {
        filename,
        folderId: targetFolderId,
        accessToken,
        openaiApiKey: settings.aiEnabled ? settings.openaiApiKey : null,
        outputOptions: {
          transcription: outputOptions.transcription || false,
          aiAnalysis: outputOptions.aiAnalysis || false,
          modeMinutes: outputOptions.modeMinutes !== false,
          modeFeedback: outputOptions.modeFeedback || false
        }
      }
    });
    if (!resp || !resp.accepted) {
      notifyPopup({ type: 'error', message: `処理開始エラー: ${resp?.reason || '不明'}` });
    }
  } catch (e) {
    notifyPopup({ type: 'error', message: `処理開始エラー: ${e.message}` });
  }
}

function getDriveAuthToken() {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: true }, (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(token);
      }
    });
  });
}

async function refreshDriveToken(oldToken) {
  if (oldToken) {
    await new Promise(resolve => {
      chrome.identity.removeCachedAuthToken({ token: oldToken }, resolve);
    });
  }
  return await new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(token);
      }
    });
  });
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
