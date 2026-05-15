import { uploadToDrive, DriveAuthError } from '../lib/drive-uploader.js';
import { analyzeRecording } from '../lib/ai-analyzer.js';

let mediaRecorder = null;
let recordedChunks = [];
let activeStreams = [];
let audioRecorder = null;
let audioChunks = [];
let audioLevelInterval = null;
let audioAnalyserCtx = null;
let mixerCtx = null;
let pipCanvas = null;
let pipAnimationId = null;
let processing = false;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'ping':
      sendResponse({ ready: true });
      return false;
    case 'start-recording':
      startRecording(message.mode, message.audio);
      sendResponse({ success: true });
      return false;
    case 'stop-recording':
      stopRecording();
      sendResponse({ success: true });
      return false;
    case 'download-recording':
      downloadFromCache(message.filename);
      return false;
    case 'process-recording':
      if (processing) {
        sendResponse({ accepted: false, reason: 'already-processing' });
        return false;
      }
      processing = true;
      handleProcessRecording(message.params)
        .catch(err => {
          notify({ type: 'error', message: `処理エラー: ${err.message}` });
          notify({ type: 'process-complete', filename: message.params?.filename, success: false });
        })
        .finally(() => {
          processing = false;
        });
      sendResponse({ accepted: true });
      return false;
  }
});

async function downloadFromCache(filename) {
  try {
    const cache = await caches.open('recording-pro-temp');
    const response = await cache.match('https://recording-pro.local/latest');
    if (!response) {
      chrome.runtime.sendMessage({ type: 'download-result', success: false }).catch(() => {});
      return false;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    chrome.runtime.sendMessage({ type: 'download-result', success: true }).catch(() => {});
    return true;
  } catch (_) {
    chrome.runtime.sendMessage({ type: 'download-result', success: false }).catch(() => {});
    return false;
  }
}

async function startRecording(mode, includeAudio) {
  try {
    activeStreams = [];
    const tracks = [];

    // 前回の録画キャッシュをクリア（古い音声データの再利用を防止）
    const prevCache = await caches.open('recording-pro-temp');
    await prevCache.delete(new Request('https://recording-pro.local/audio'));
    await prevCache.delete(new Request('https://recording-pro.local/latest'));

    const audioSources = [];
    let screenStream = null;
    let cameraStream = null;

    if (mode === 'screen' || mode === 'both') {
      screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: includeAudio
      });
      activeStreams.push(screenStream);
      if (screenStream.getAudioTracks().length > 0) {
        audioSources.push(screenStream);
      }

      // マイク音声も取得（ユーザーの声を録音するため）
      if (includeAudio) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          activeStreams.push(micStream);
          audioSources.push(micStream);
        } catch (_) { /* マイク利用不可 */ }
      }
    }

    if (mode === 'camera' || mode === 'both') {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: mode === 'camera' && includeAudio
      });
      activeStreams.push(cameraStream);
      if (cameraStream.getAudioTracks().length > 0) {
        audioSources.push(cameraStream);
      }
    }

    // ビデオトラックの構築
    let videoTrack;
    if (mode === 'both' && screenStream && cameraStream) {
      // Canvas PiP合成：画面全体 + カメラを右下に小さく重ねる
      const screenVideo = document.createElement('video');
      screenVideo.srcObject = screenStream;
      screenVideo.muted = true;
      screenVideo.play();

      const cameraVideo = document.createElement('video');
      cameraVideo.srcObject = cameraStream;
      cameraVideo.muted = true;
      cameraVideo.play();

      // 画面解像度に合わせてCanvasを作成
      const screenTrack = screenStream.getVideoTracks()[0];
      const screenSettings = screenTrack.getSettings();
      const canvasW = screenSettings.width || 1920;
      const canvasH = screenSettings.height || 1080;

      pipCanvas = document.createElement('canvas');
      pipCanvas.width = canvasW;
      pipCanvas.height = canvasH;
      const ctx = pipCanvas.getContext('2d');

      // PiPサイズ（画面の1/5、右下に配置、マージン16px）
      const pipW = Math.round(canvasW / 5);
      const pipH = Math.round(pipW * 3 / 4);
      const pipMargin = 16;
      const pipX = canvasW - pipW - pipMargin;
      const pipY = canvasH - pipH - pipMargin;
      const pipRadius = 12;

      function drawFrame() {
        ctx.drawImage(screenVideo, 0, 0, canvasW, canvasH);

        // PiPの丸角クリッピング
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pipX, pipY, pipW, pipH, pipRadius);
        ctx.clip();
        ctx.drawImage(cameraVideo, pipX, pipY, pipW, pipH);
        ctx.restore();

        // PiPの枠線
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(pipX, pipY, pipW, pipH, pipRadius);
        ctx.stroke();

        pipAnimationId = requestAnimationFrame(drawFrame);
      }
      drawFrame();

      const canvasStream = pipCanvas.captureStream(30);
      videoTrack = canvasStream.getVideoTracks()[0];
    } else if (screenStream) {
      videoTrack = screenStream.getVideoTracks()[0];
    } else if (cameraStream) {
      videoTrack = cameraStream.getVideoTracks()[0];
    }

    // 音声ミックス
    const combinedTracks = videoTrack ? [videoTrack] : [];
    if (audioSources.length > 0) {
      mixerCtx = new AudioContext();
      const destination = mixerCtx.createMediaStreamDestination();
      for (const src of audioSources) {
        const source = mixerCtx.createMediaStreamSource(src);
        source.connect(destination);
      }
      destination.stream.getAudioTracks().forEach(t => combinedTracks.push(t));
    }

    const combinedStream = new MediaStream(combinedTracks);

    recordedChunks = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
    mediaRecorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 2500000
    });

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    };

    mediaRecorder.onstop = async () => {
      // 音声レベル監視を停止
      if (audioLevelInterval) {
        clearInterval(audioLevelInterval);
        audioLevelInterval = null;
      }
      if (audioAnalyserCtx) {
        audioAnalyserCtx.close().catch(() => {});
        audioAnalyserCtx = null;
      }
      if (mixerCtx) {
        mixerCtx.close().catch(() => {});
        mixerCtx = null;
      }
      if (pipAnimationId) {
        cancelAnimationFrame(pipAnimationId);
        pipAnimationId = null;
      }
      pipCanvas = null;

      // 音声レコーダーを停止
      if (audioRecorder && audioRecorder.state === 'recording') {
        await new Promise(resolve => {
          audioRecorder.onstop = resolve;
          audioRecorder.stop();
        });
      }

      const blob = new Blob(recordedChunks, { type: 'video/webm' });

      const cache = await caches.open('recording-pro-temp');
      await cache.put(
        new Request('https://recording-pro.local/latest'),
        new Response(blob)
      );

      // 音声をwebm/opusのままキャッシュに保存（AI文字起こし用）
      // WAV変換は不要 — Whisper APIはwebmを直接受付、かつサイズが大幅に小さい
      if (audioChunks.length > 0) {
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        await cache.put(
          new Request('https://recording-pro.local/audio'),
          new Response(audioBlob)
        );
      }

      chrome.runtime.sendMessage({
        type: 'recording-complete',
        size: blob.size
      }).catch(() => {});

      activeStreams.forEach(s => s.getTracks().forEach(t => t.stop()));
      // クローンした音声トラックも停止
      if (audioRecorder && audioRecorder.stream) {
        audioRecorder.stream.getTracks().forEach(t => t.stop());
      }
      activeStreams = [];
      recordedChunks = [];
      mediaRecorder = null;
      audioRecorder = null;
      audioChunks = [];
    };

    // 音声専用の録音（AI文字起こし用、32kbps — 106分で~25MB、Whisperの25MB上限内に収めて分割不要に）
    const audioTracks = combinedStream.getAudioTracks();
    if (audioTracks.length > 0) {
      // トラックをクローンしてメイン録画と干渉しないようにする
      const clonedTracks = audioTracks.map(t => t.clone());
      const audioStream = new MediaStream(clonedTracks);
      audioChunks = [];
      audioRecorder = new MediaRecorder(audioStream, {
        mimeType: 'audio/webm;codecs=opus',
        audioBitsPerSecond: 32000
      });
      audioRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };
      audioRecorder.start(1000);
    }

    // 音声レベル監視（ポップアップに表示用）
    const audioTracksForLevel = combinedStream.getAudioTracks();
    if (audioTracksForLevel.length > 0) {
      try {
        audioAnalyserCtx = new AudioContext();
        const source = audioAnalyserCtx.createMediaStreamSource(new MediaStream(audioTracksForLevel));
        const analyser = audioAnalyserCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        audioLevelInterval = setInterval(() => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          const level = Math.min(100, Math.round(avg * 100 / 128));
          chrome.runtime.sendMessage({ type: 'audio-level', level }).catch(() => {});
        }, 200);
      } catch (_) { /* AudioContext利用不可 */ }
    }

    mediaRecorder.start(1000);
    chrome.runtime.sendMessage({ type: 'recording-started' }).catch(() => {});
  } catch (error) {
    chrome.runtime.sendMessage({
      type: 'recording-error',
      error: error.message
    }).catch(() => {});
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop(); // onstop内でaudioRecorderも停止される
  }
}

// ========================================
// 録画後処理（Drive アップロード + AI 分析）
// SW のサスペンド対象外である Offscreen で実行することで
// 長時間のアップロードでも中断されない
// ========================================

async function handleProcessRecording(params) {
  const { filename, folderId, accessToken: initialToken, openaiApiKey, outputOptions } = params;
  let accessToken = initialToken;

  // 動画 blob をキャッシュから取得
  const cache = await caches.open('recording-pro-temp');
  const videoResp = await cache.match('https://recording-pro.local/latest');
  if (!videoResp) {
    notify({ type: 'error', message: '録画データが見つかりません' });
    notify({ type: 'process-complete', filename, success: false });
    return;
  }
  const blob = await videoResp.blob();

  // 1. ローカルダウンロードトリガー
  const downloadOk = await downloadFromCache(filename);
  if (!downloadOk) {
    notify({ type: 'error', message: '録画データの取得に失敗しました' });
    await caches.delete('recording-pro-temp');
    notify({ type: 'process-complete', filename, success: false });
    return;
  }
  notify({ type: 'recording-saved', filename, size: blob.size });

  // 2. Drive アップロード
  notify({ type: 'upload-start', filename });
  let lastProgress = -1;
  const onProgress = (percent) => {
    if (percent !== lastProgress) {
      lastProgress = percent;
      notify({ type: 'upload-progress', filename, percent });
    }
  };

  let videoFileId;
  try {
    videoFileId = await uploadWithAuthRetry(
      blob, filename, folderId, accessToken, onProgress,
      (newToken) => { accessToken = newToken; }
    );
  } catch (e) {
    notify({ type: 'error', message: `アップロードエラー: ${e.message}` });
    await caches.delete('recording-pro-temp');
    notify({ type: 'process-complete', filename, success: false });
    return;
  }
  notify({ type: 'upload-complete', filename, fileId: videoFileId });

  // 3. AI 分析
  const wantTranscribe = outputOptions.transcription || outputOptions.aiAnalysis;
  const wantAnalysis = outputOptions.aiAnalysis;

  if (wantTranscribe) {
    if (!openaiApiKey) {
      notify({ type: 'log', message: 'AI解析スキップ: OpenAI APIキー未設定' });
    } else {
      try {
        notify({ type: 'analysis-start', filename });
        const result = await analyzeRecording(blob, openaiApiKey, {
          transcription: wantTranscribe,
          aiAnalysis: wantAnalysis,
          modeMinutes: outputOptions.modeMinutes,
          modeFeedback: outputOptions.modeFeedback
        }, filename);
        if (result) {
          // Drive 側で Google Docs に自動変換させるため、拡張子なし + text/html で送信
          const suffix = wantAnalysis ? '-議事録' : '-文字起こし';
          const resultFilename = `${filename.replace('.webm', '')}${suffix}`;
          const resultBlob = new Blob([result], { type: 'text/html;charset=utf-8' });
          await uploadWithAuthRetry(
            resultBlob, resultFilename, folderId, accessToken, null,
            (newToken) => { accessToken = newToken; },
            { convertToDocs: true }
          );
          notify({ type: 'analysis-complete', filename, analysis: result });
        }
      } catch (aiError) {
        notify({ type: 'error', message: `AI分析エラー: ${aiError.message}` });
        // popup ログを見落としても Drive を見れば気付けるようエラーレポートを残す
        try {
          const report = buildErrorReport(filename, aiError);
          const errFilename = `${filename.replace('.webm', '')}-error.txt`;
          await uploadWithAuthRetry(
            new Blob([report], { type: 'text/plain' }),
            errFilename, folderId, accessToken, null,
            (newToken) => { accessToken = newToken; }
          );
        } catch (_) { /* Drive UL も失敗したら諦める */ }
      }
    }
  }

  await caches.delete('recording-pro-temp');
  notify({ type: 'process-complete', filename, success: true });
}

async function uploadWithAuthRetry(blob, filename, folderId, accessToken, onProgress, onTokenRefreshed, options = {}) {
  try {
    return await uploadToDrive(blob, filename, folderId, accessToken, onProgress, options);
  } catch (e) {
    if (e instanceof DriveAuthError) {
      const newToken = await requestTokenRefresh(accessToken);
      onTokenRefreshed(newToken);
      return await uploadToDrive(blob, filename, folderId, newToken, onProgress, options);
    }
    throw e;
  }
}

async function requestTokenRefresh(oldToken) {
  const resp = await chrome.runtime.sendMessage({ type: 'refresh-token', oldToken });
  if (!resp || !resp.accessToken) {
    throw new Error('トークン再取得に失敗しました');
  }
  return resp.accessToken;
}

function buildErrorReport(filename, error) {
  return [
    `Recording Pro: AI 分析エラーレポート`,
    `動画: ${filename}`,
    `発生時刻: ${new Date().toISOString()}`,
    ``,
    `エラー詳細:`,
    `${error.name || 'Error'}: ${error.message}`,
    ``,
    `スタック:`,
    error.stack || '(unavailable)'
  ].join('\n');
}

function notify(message) {
  // popup の二重受信を避けるため、SW 専用イベントで包む。
  // SW がアンラップして popup へ転送し、必要に応じて chrome.notifications にフォールバックする。
  chrome.runtime.sendMessage({ type: '__offscreen_event__', event: message }).catch(() => {});
}

