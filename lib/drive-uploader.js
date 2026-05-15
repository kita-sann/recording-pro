const CHUNK_SIZE = 5 * 1024 * 1024; // 5MB per chunk
const MAX_RETRIES = 5;

export class DriveAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DriveAuthError';
    this.code = 401;
  }
}

export async function uploadToDrive(blob, filename, folderId, accessToken, onProgress, options = {}) {
  if (!accessToken) {
    throw new Error('uploadToDrive: accessToken is required');
  }
  const cleanFolderId = folderId.trim().replace(/[.\s]+$/, '');

  const metadata = {
    name: filename,
    parents: [cleanFolderId]
  };
  // Drive API は metadata.mimeType に target type、X-Upload-Content-Type に source type を指定すると自動変換する
  if (options.convertToDocs) {
    metadata.mimeType = 'application/vnd.google-apps.document';
  }

  // Step 1: Initiate resumable upload session
  const initResponse = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': blob.type || 'video/webm',
        'X-Upload-Content-Length': blob.size
      },
      body: JSON.stringify(metadata)
    }
  );

  if (initResponse.status === 401) {
    throw new DriveAuthError('Drive API: 認証エラー (401)');
  }
  if (!initResponse.ok) {
    const error = await initResponse.text();
    throw new Error(`Drive API セッション開始エラー (${initResponse.status}): ${error}`);
  }

  const uploadUrl = initResponse.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Drive API: アップロードURLが取得できませんでした');
  }

  // Step 2: Upload in chunks
  const totalSize = blob.size;

  // Small files: upload in one request
  if (totalSize <= CHUNK_SIZE) {
    const response = await fetchWithRetry(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Length': totalSize,
        'Content-Range': `bytes 0-${totalSize - 1}/${totalSize}`
      },
      body: blob
    });
    if (response.status === 401) {
      throw new DriveAuthError('Drive API: 認証エラー (401)');
    }
    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Drive API アップロードエラー (${response.status}): ${error}`);
    }
    if (onProgress) onProgress(100);
    const result = await response.json();
    return result.id;
  }

  // Large files: chunked upload
  let offset = 0;
  while (offset < totalSize) {
    const end = Math.min(offset + CHUNK_SIZE, totalSize);
    const chunk = blob.slice(offset, end);
    const isLast = end === totalSize;

    const response = await fetchWithRetry(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Length': end - offset,
        'Content-Range': `bytes ${offset}-${end - 1}/${totalSize}`
      },
      body: chunk
    });

    if (response.status === 401) {
      throw new DriveAuthError('Drive API: 認証エラー (401)');
    }

    if (isLast) {
      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Drive API アップロードエラー (${response.status}): ${error}`);
      }
      if (onProgress) onProgress(100);
      const result = await response.json();
      return result.id;
    }

    // Intermediate chunk: expect 308 Resume Incomplete
    if (response.status !== 308) {
      if (response.ok) {
        // Upload completed earlier than expected
        if (onProgress) onProgress(100);
        const result = await response.json();
        return result.id;
      }
      const error = await response.text();
      throw new Error(`Drive API チャンクエラー (${response.status}): ${error}`);
    }

    offset = end;
    if (onProgress) {
      onProgress(Math.round((offset / totalSize) * 100));
    }
  }
}

async function fetchWithRetry(url, options) {
  let lastError;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, options);
      // 5xx errors are retryable
      if (response.status >= 500 && attempt < MAX_RETRIES - 1) {
        await delay(Math.pow(2, attempt) * 1000);
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES - 1) {
        await delay(Math.pow(2, attempt) * 1000);
      }
    }
  }
  throw lastError;
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
