// i18n: apply localized text
function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = chrome.i18n.getMessage(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.title = chrome.i18n.getMessage(el.getAttribute('data-i18n-title'));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    el.placeholder = chrome.i18n.getMessage(el.getAttribute('data-i18n-placeholder'));
  });
}
applyI18n();

const msg = (key, ...subs) => chrome.i18n.getMessage(key, subs);

const driveEnabled = document.getElementById('drive-enabled');
const driveFolderId = document.getElementById('drive-folder-id');
const aiEnabled = document.getElementById('ai-enabled');
const videoQuality = document.getElementById('video-quality');
const saveBtn = document.getElementById('save-btn');
const saveStatus = document.getElementById('save-status');

const driveStatusEl = document.getElementById('drive-status');
const aiStatusEl = document.getElementById('ai-status');

const staffListEl = document.getElementById('staff-list');
const staffNameInput = document.getElementById('staff-name-input');
const staffFolderInput = document.getElementById('staff-folder-input');
const staffAddBtn = document.getElementById('staff-add-btn');

const apiKeyInput = document.getElementById('openai-api-key');
const apiKeyToggleBtn = document.getElementById('api-key-toggle');
const apiKeyTestBtn = document.getElementById('api-key-test-btn');
const apiKeyStatusEl = document.getElementById('api-key-status');

let staffList = [];
let savedApiKey = '';

const KEY_FORMAT_RE = /^sk-[A-Za-z0-9_\-]{20,}$/;

function maskKey(key) {
  if (!key) return '';
  const tail = key.slice(-4);
  return `sk-...${tail}`;
}

function setApiKeyStatus(text, kind) {
  apiKeyStatusEl.textContent = text || '';
  apiKeyStatusEl.className = 'api-key-status' + (kind ? ` ${kind}` : '');
}

apiKeyToggleBtn.addEventListener('click', () => {
  apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
});

// マスク表示中にフォーカスされたら、編集できるよう実キーへ展開
apiKeyInput.addEventListener('focus', () => {
  if (savedApiKey && apiKeyInput.value === maskKey(savedApiKey)) {
    apiKeyInput.value = savedApiKey;
  }
});

apiKeyInput.addEventListener('input', () => {
  setApiKeyStatus('', '');
});

apiKeyTestBtn.addEventListener('click', async () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    setApiKeyStatus(msg('apiKeyRequired'), 'invalid');
    return;
  }
  if (!KEY_FORMAT_RE.test(key)) {
    setApiKeyStatus(msg('apiKeyFormatHint'), 'invalid');
    return;
  }

  setApiKeyStatus(msg('apiKeyValidating'), 'warning');
  apiKeyTestBtn.disabled = true;
  try {
    const res = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${key}` }
    });
    if (res.ok) {
      setApiKeyStatus(msg('apiKeyValid'), 'valid');
    } else if (res.status === 401) {
      setApiKeyStatus(msg('apiKeyInvalid'), 'invalid');
    } else {
      setApiKeyStatus(`${msg('apiKeyInvalid')} (${res.status})`, 'warning');
    }
  } catch (err) {
    setApiKeyStatus(`${msg('apiKeyInvalid')} (${err.message})`, 'warning');
  } finally {
    apiKeyTestBtn.disabled = false;
  }
});

function updateToggleStatus(checkbox, statusEl) {
  if (checkbox.checked) {
    statusEl.textContent = msg('on');
    statusEl.className = 'toggle-status on';
  } else {
    statusEl.textContent = msg('off');
    statusEl.className = 'toggle-status off';
  }
}

driveEnabled.addEventListener('change', () => updateToggleStatus(driveEnabled, driveStatusEl));
aiEnabled.addEventListener('change', () => updateToggleStatus(aiEnabled, aiStatusEl));

chrome.storage.local.get([
  'driveEnabled', 'driveFolderId',
  'aiEnabled', 'openaiApiKey',
  'videoQuality', 'staffList'
], (settings) => {
  driveEnabled.checked = settings.driveEnabled || false;
  driveFolderId.value = settings.driveFolderId || '';
  aiEnabled.checked = settings.aiEnabled || false;
  videoQuality.value = settings.videoQuality || '2500000';
  staffList = settings.staffList || [];
  savedApiKey = settings.openaiApiKey || '';
  apiKeyInput.value = savedApiKey ? maskKey(savedApiKey) : '';

  updateToggleStatus(driveEnabled, driveStatusEl);
  updateToggleStatus(aiEnabled, aiStatusEl);
  renderStaffList();
});

function renderStaffList() {
  staffListEl.innerHTML = '';
  staffList.forEach((staff, index) => {
    const item = document.createElement('div');
    item.className = 'staff-item';
    item.innerHTML = `
      <span class="staff-name">${escapeHtml(staff.name)}</span>
      <span class="staff-folder">${escapeHtml(staff.folderId)}</span>
      <button class="btn-remove" data-index="${index}" title="${msg('delete')}">&times;</button>
    `;
    staffListEl.appendChild(item);
  });
  staffListEl.querySelectorAll('.btn-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      staffList.splice(Number(btn.dataset.index), 1);
      renderStaffList();
    });
  });
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

staffAddBtn.addEventListener('click', () => {
  const name = staffNameInput.value.trim();
  const folderId = staffFolderInput.value.trim();
  if (!name || !folderId) return;
  staffList.push({ name, folderId });
  staffNameInput.value = '';
  staffFolderInput.value = '';
  renderStaffList();
});

saveBtn.addEventListener('click', () => {
  const rawKey = apiKeyInput.value.trim();
  let nextKey;

  if (rawKey === '') {
    nextKey = '';
  } else if (rawKey === maskKey(savedApiKey)) {
    nextKey = savedApiKey;
  } else if (KEY_FORMAT_RE.test(rawKey)) {
    nextKey = rawKey;
  } else {
    setApiKeyStatus(msg('apiKeyFormatHint'), 'invalid');
    return;
  }

  chrome.storage.local.set({
    driveEnabled: driveEnabled.checked,
    driveFolderId: driveFolderId.value.trim(),
    aiEnabled: aiEnabled.checked,
    videoQuality: videoQuality.value,
    staffList,
    openaiApiKey: nextKey
  }, () => {
    savedApiKey = nextKey;
    apiKeyInput.value = savedApiKey ? maskKey(savedApiKey) : '';
    saveStatus.textContent = msg('settingsSaved');
    setTimeout(() => {
      saveStatus.textContent = '';
    }, 2000);
  });
});
